"""Incidents: board, detail, manual creation, dispatch, status updates, notes,
and the rescuer's mission list."""
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ..db import mongo, tx
from ..security import Admin, Staff
from ..services import geo
from ..services.timeline import add_event, get_timeline, user_actor

router = APIRouter(prefix="/api", tags=["incidents"])

CLOSED = ("resolved", "false_alarm")


class IncidentIn(BaseModel):
    booking_id: int
    type: Literal["sos", "overdue", "off_route", "medical", "weather", "signal_lost"]
    severity: Literal["info", "warning", "critical"] = "warning"
    description: str = Field(min_length=3, max_length=500)


class DispatchIn(BaseModel):
    team_id: int


class StatusIn(BaseModel):
    status: Literal["en_route", "on_scene", "resolved", "false_alarm"]
    note: str = Field("", max_length=500)


class NoteIn(BaseModel):
    note: str = Field(min_length=1, max_length=1000)


def _rescuer_team(conn, user) -> int | None:
    if user.role != "rescuer":
        return None
    row = conn.execute("SELECT team_id FROM rescuers WHERE user_id = %s", (user.id,)).fetchone()
    return row["team_id"] if row else -1


def _assert_can_update(conn, user, incident_id: int) -> None:
    team = _rescuer_team(conn, user)
    if team is not None and not conn.execute(
            "SELECT 1 FROM incident_assignments WHERE incident_id = %s AND team_id = %s",
            (incident_id, team)).fetchone():
        raise HTTPException(403, "Only the assigned team can update this incident")


@router.get("/incidents")
def board(user: Staff, status: Literal["open", "closed", "all"] = "open", limit: int = Query(100, le=500)):
    where = {"open": f"WHERE status NOT IN {CLOSED}", "closed": f"WHERE status IN {CLOSED}", "all": ""}[status]
    with tx(user.id, user.role) as conn:
        return conn.execute(
            f"""SELECT * FROM v_incident_board {where}
                ORDER BY (status IN {CLOSED}), severity DESC, opened_at DESC LIMIT %s""", (limit,)).fetchall()


@router.post("/incidents", status_code=201)
def create(body: IncidentIn, user: Admin):
    with tx(user.id, user.role) as conn:
        st = conn.execute("SELECT last_lat, last_lng, risk_score FROM trekker_status WHERE booking_id = %s",
                          (body.booking_id,)).fetchone()
        if not st:
            raise HTTPException(404, "Booking not found")
        incident_id = conn.execute(
            "SELECT open_incident(%s, %s, %s, %s, %s::smallint, %s, %s, %s) AS id",
            (body.booking_id, body.type, body.severity, body.description, st["risk_score"],
             st["last_lat"], st["last_lng"], user.id)).fetchone()["id"]
    add_event(incident_id, "opened", body.description, user_actor(user))
    return {"incident_id": incident_id}


@router.get("/incidents/{incident_id}")
def detail(incident_id: int, user: Staff):
    with tx(user.id, user.role) as conn:
        inc = conn.execute("SELECT * FROM v_incident_board WHERE incident_id = %s", (incident_id,)).fetchone()
        if not inc:
            raise HTTPException(404, "Incident not found")
        trekker = conn.execute(
            """SELECT tp.blood_group, tp.experience_level, date_part('year', age(tp.date_of_birth))::int AS age,
                      mi.conditions, mi.allergies, mi.medications, mi.has_asthma, mi.has_heart_condition,
                      mi.resting_spo2, mi.notes AS medical_notes,
                      ts.risk_score, ts.risk_band, ts.risk_reasons, ts.last_lat, ts.last_lng, ts.last_altitude_m,
                      ts.last_spo2, ts.last_heart_rate, ts.last_ping_at, g.full_name AS guide_name,
                      g.phone AS guide_phone
               FROM bookings b
               JOIN trekker_profiles tp ON tp.user_id = b.trekker_id
               JOIN trek_batches tb ON tb.batch_id = b.batch_id
               JOIN users g ON g.user_id = tb.guide_id
               LEFT JOIN medical_info mi ON mi.user_id = b.trekker_id
               LEFT JOIN trekker_status ts ON ts.booking_id = b.booking_id
               WHERE b.booking_id = %s""", (inc["booking_id"],)).fetchone()
        contacts = conn.execute(
            "SELECT name, relation, phone, is_primary FROM emergency_contacts WHERE user_id = %s "
            "ORDER BY is_primary DESC", (inc["trekker_id"],)).fetchall()
        assignments = conn.execute(
            """SELECT ia.*, rt.name AS team_name, rt.contact_phone, rt.base_name
               FROM incident_assignments ia JOIN rescue_teams rt ON rt.team_id = ia.team_id
               WHERE ia.incident_id = %s ORDER BY ia.assigned_at""", (incident_id,)).fetchall()
        lat = inc["lat"] if inc["lat"] is not None else (trekker or {}).get("last_lat")
        lng = inc["lng"] if inc["lng"] is not None else (trekker or {}).get("last_lng")
        nearest = geo.nearest_teams(conn, float(lat), float(lng), limit=4) if lat is not None else []
        sql_check = conn.execute("SELECT * FROM nearest_rescue_teams(%s, %s, 1)", (lat, lng)).fetchone() \
            if lat is not None else None
    since = inc["opened_at"] - timedelta(hours=2)
    track = [{"ts": p["ts"], "lat": p["loc"]["coordinates"][1], "lng": p["loc"]["coordinates"][0],
              "altitude_m": p.get("altitude_m")}
             for p in mongo().location_pings.find({"meta.booking_id": inc["booking_id"], "ts": {"$gte": since}},
                                                  {"_id": 0, "ts": 1, "loc": 1, "altitude_m": 1})
             .sort("ts", 1).limit(500)]
    vitals = list(mongo().vitals.find({"meta.booking_id": inc["booking_id"], "ts": {"$gte": since}},
                                      {"_id": 0, "ts": 1, "spo2": 1, "heart_rate": 1, "altitude_m": 1})
                  .sort("ts", 1).limit(500))
    return {"incident": inc, "trekker": trekker, "contacts": contacts, "assignments": assignments,
            "nearest_teams": nearest, "sql_nearest_check": sql_check, "timeline": get_timeline(incident_id),
            "track": track, "vitals": vitals}


@router.post("/incidents/{incident_id}/dispatch", status_code=201)
def dispatch(incident_id: int, body: DispatchIn, user: Admin):
    with tx(user.id, user.role) as conn:
        inc = conn.execute("SELECT lat, lng FROM incidents WHERE incident_id = %s", (incident_id,)).fetchone()
        if not inc:
            raise HTTPException(404, "Incident not found")
        team = next((t for t in geo.nearest_teams(conn, float(inc["lat"]), float(inc["lng"]), 50, False)
                     if t["team_id"] == body.team_id), None)
        if not team:
            raise HTTPException(404, "Rescue team not found")
        assignment_id = conn.execute("SELECT dispatch_team(%s, %s, %s, %s::numeric, %s::int) AS id",
                                     (incident_id, body.team_id, user.id, team["distance_km"],
                                      team["eta_minutes"])).fetchone()["id"]
        geo.sync_team_status(conn)
    add_event(incident_id, "dispatched", f"{team['name']} dispatched ({team['distance_km']} km, "
              f"ETA {team['eta_minutes']} min)", user_actor(user),
              {"team_id": body.team_id, "distance_km": team["distance_km"], "eta_minutes": team["eta_minutes"]})
    return {"assignment_id": assignment_id, "team": team}


@router.post("/incidents/{incident_id}/status")
def update_status(incident_id: int, body: StatusIn, user: Staff):
    with tx(user.id, user.role) as conn:
        _assert_can_update(conn, user, incident_id)
        conn.execute("SELECT set_incident_status(%s, %s)", (incident_id, body.status))
        geo.sync_team_status(conn)
    labels = {"en_route": "Team en route", "on_scene": "Team reached the trekker",
              "resolved": "Incident resolved", "false_alarm": "Marked as false alarm"}
    add_event(incident_id, body.status, body.note or labels[body.status], user_actor(user))
    return {"ok": True}


@router.post("/incidents/{incident_id}/notes", status_code=201)
def add_note(incident_id: int, body: NoteIn, user: Staff):
    with tx(user.id, user.role) as conn:
        if not conn.execute("SELECT 1 FROM incidents WHERE incident_id = %s", (incident_id,)).fetchone():
            raise HTTPException(404, "Incident not found")
        _assert_can_update(conn, user, incident_id)
    add_event(incident_id, "note", body.note, user_actor(user))
    return {"ok": True}


@router.get("/rescue/missions")
def my_missions(user: Staff):
    with tx(user.id, user.role) as conn:
        team_id = _rescuer_team(conn, user)
        if team_id is None:
            raise HTTPException(403, "Only rescuers have missions")
        team = conn.execute("SELECT * FROM rescue_teams WHERE team_id = %s", (team_id,)).fetchone()
        missions = conn.execute(
            """SELECT v.*, ia.assigned_at, ia.distance_km, ia.eta_minutes
               FROM v_incident_board v JOIN incident_assignments ia ON ia.incident_id = v.incident_id
               WHERE ia.team_id = %s
               ORDER BY (v.status IN ('resolved','false_alarm')), ia.assigned_at DESC LIMIT 30""",
            (team_id,)).fetchall()
    return {"team": team, "missions": missions, "server_time": datetime.now(timezone.utc)}
