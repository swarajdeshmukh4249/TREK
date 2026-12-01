"""Control room: live map data, alerts, rescue teams, weather danger zones."""
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, field_validator

from ..db import mongo, tx
from ..security import Admin, Staff, User
from ..services import geo

router = APIRouter(prefix="/api", tags=["control room"])


@router.get("/control/live")
def live(user: Staff):
    with tx(user.id, user.role) as conn:
        trekkers = conn.execute("SELECT * FROM v_active_trekkers ORDER BY risk_score DESC, full_name").fetchall()
        teams = conn.execute(
            """SELECT rt.team_id, rt.name, rt.base_name, rt.base_lat, rt.base_lng, rt.is_available,
                      rt.members_count, rt.specialization, r.name AS region
               FROM rescue_teams rt JOIN regions r ON r.region_id = rt.region_id ORDER BY rt.name""").fetchall()
        open_incidents = conn.execute(
            """SELECT incident_id, booking_id, type, status, severity, lat, lng, trekker_name, trek_name,
                      opened_at, age_minutes, assigned_teams
               FROM v_incident_board WHERE status NOT IN ('resolved', 'false_alarm')
               ORDER BY severity DESC, opened_at""").fetchall()
        treks = conn.execute(
            """SELECT t.trek_id, t.name, json_agg(json_build_object('lat', c.lat, 'lng', c.lng, 'name', c.name,
                      'seq', c.seq_no) ORDER BY c.seq_no) AS route
               FROM treks t JOIN checkpoints c ON c.trek_id = t.trek_id
               WHERE t.trek_id IN (SELECT trek_id FROM trek_batches WHERE status = 'ongoing')
               GROUP BY t.trek_id""").fetchall()
    summary = {band: sum(1 for t in trekkers if t["risk_band"] == band) for band in ("green", "amber", "red")}
    return {"trekkers": trekkers, "teams": teams, "incidents": open_incidents, "routes": treks,
            "zones": geo.active_zones(), "summary": summary,
            "server_time": datetime.now(timezone.utc)}


@router.get("/control/alerts")
def alerts(user: Staff, unacked: bool = False, limit: int = Query(50, le=200)):
    with tx(user.id, user.role) as conn:
        return conn.execute(
            f"""SELECT a.*, u.full_name AS acknowledged_by_name FROM alerts a
                LEFT JOIN users u ON u.user_id = a.acknowledged_by
                {"WHERE a.acknowledged_at IS NULL" if unacked else ""}
                ORDER BY a.created_at DESC LIMIT %s""", (limit,)).fetchall()


@router.post("/control/alerts/{alert_id}/ack")
def ack_alert(alert_id: int, user: Staff):
    with tx(user.id, user.role) as conn:
        row = conn.execute(
            """UPDATE alerts SET acknowledged_by = %s, acknowledged_at = now()
               WHERE alert_id = %s AND acknowledged_at IS NULL RETURNING alert_id""",
            (user.id, alert_id)).fetchone()
    if not row:
        raise HTTPException(404, "Alert not found or already acknowledged")
    return {"ok": True}


@router.post("/control/alerts/ack-all")
def ack_all(user: Staff):
    with tx(user.id, user.role) as conn:
        n = conn.execute("UPDATE alerts SET acknowledged_by = %s, acknowledged_at = now() "
                         "WHERE acknowledged_at IS NULL AND severity = 'info'", (user.id,)).rowcount
    return {"acknowledged": n}


@router.get("/teams")
def teams(user: Staff, lat: float | None = None, lng: float | None = None):
    with tx(user.id, user.role) as conn:
        if lat is not None and lng is not None:
            return geo.nearest_teams(conn, lat, lng, limit=20, only_available=False)
        return conn.execute(
            """SELECT rt.*, r.name AS region,
                      (SELECT i.incident_id FROM incident_assignments ia JOIN incidents i USING (incident_id)
                        WHERE ia.team_id = rt.team_id AND i.status NOT IN ('resolved','false_alarm')
                        ORDER BY ia.assigned_at DESC LIMIT 1) AS current_incident_id
               FROM rescue_teams rt JOIN regions r ON r.region_id = rt.region_id ORDER BY rt.name""").fetchall()


# ---------------------------------------------------------------------------
# Weather danger zones: stored in PostgreSQL, mirrored to MongoDB for $geoWithin
# ---------------------------------------------------------------------------
class ZoneIn(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    hazard: Literal["storm", "heavy_rain", "snowfall", "landslide", "avalanche", "heatwave"]
    severity: Literal["info", "warning", "critical"] = "warning"
    hours: float = Field(6, gt=0, le=72)
    coordinates: list[list[float]] = Field(min_length=3, max_length=100,
                                           description="Polygon ring as [[lng, lat], ...]")

    @field_validator("coordinates")
    @classmethod
    def closed_ring(cls, ring: list[list[float]]) -> list[list[float]]:
        for p in ring:
            if len(p) != 2 or not (-180 <= p[0] <= 180 and -90 <= p[1] <= 90):
                raise ValueError("each point must be [lng, lat]")
        if ring[0] != ring[-1]:
            ring = ring + [ring[0]]
        if len(ring) < 4:
            raise ValueError("a polygon needs at least 3 distinct points")
        return ring


@router.get("/weather-zones")
def zones(_: User):
    return geo.active_zones()


@router.post("/weather-zones", status_code=201)
def create_zone(body: ZoneIn, user: Admin):
    polygon = {"type": "Polygon", "coordinates": [body.coordinates]}
    now = datetime.now(timezone.utc)
    valid_to = now + timedelta(hours=body.hours)
    with tx(user.id, user.role) as conn:
        zone_id = conn.execute(
            """INSERT INTO weather_zones (name, hazard, severity, polygon, valid_from, valid_to, created_by)
               VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING zone_id""",
            (body.name, body.hazard, body.severity, Jsonb(polygon), now, valid_to, user.id)).fetchone()["zone_id"]
        mongo().weather_zones.insert_one({"zone_id": zone_id, "name": body.name, "hazard": body.hazard,
                                          "severity": body.severity, "area": polygon,
                                          "valid_from": now, "valid_to": valid_to})
        affected = geo.latest_positions_in_zone(polygon)
        people = conn.execute(
            "SELECT booking_id, full_name, trek_name FROM v_active_trekkers WHERE booking_id = ANY(%s)",
            (affected,)).fetchall() if affected else []
    return {"zone_id": zone_id, "affected_trekkers": people}


@router.post("/weather-zones/{zone_id}/end")
def end_zone(zone_id: int, user: Admin):
    now = datetime.now(timezone.utc)
    with tx(user.id, user.role) as conn:
        row = conn.execute(
            "UPDATE weather_zones SET valid_to = GREATEST(valid_from + interval '1 second', now()) "
            "WHERE zone_id = %s AND valid_to > now() RETURNING zone_id", (zone_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Active zone not found")
    mongo().weather_zones.update_one({"zone_id": zone_id}, {"$set": {"valid_to": now}})
    return {"ok": True}
