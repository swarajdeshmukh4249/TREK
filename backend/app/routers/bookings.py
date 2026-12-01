"""Booking, cancelling, check-ins, SOS and telemetry for a booking.
Row-level security decides who may act on a booking: the trekker who owns
it or the guide leading that batch. Others simply don't see the row (404)."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..db import system_tx, tx
from ..security import Trekker, User
from ..services import telemetry
from ..services.timeline import add_event, user_actor

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


class BookIn(BaseModel):
    batch_id: int


class CheckinIn(BaseModel):
    checkpoint_id: int
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)


class SosIn(BaseModel):
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)
    message: str = Field("SOS pressed", max_length=300)


class TelemetryIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    altitude_m: int | None = Field(None, ge=-500, le=9000)
    spo2: int | None = Field(None, ge=50, le=100)
    heart_rate: int | None = Field(None, ge=30, le=230)
    battery: int | None = Field(None, ge=0, le=100)


def _visible_booking(conn, booking_id: int) -> dict:
    row = conn.execute(
        """SELECT b.booking_id, b.trekker_id, b.batch_id, b.status, tb.trek_id, tb.status AS batch_status,
                  tb.guide_id
           FROM bookings b JOIN trek_batches tb ON tb.batch_id = b.batch_id
           WHERE b.booking_id = %s""", (booking_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Booking not found")
    return row


@router.post("", status_code=201)
def book(body: BookIn, user: Trekker):
    with tx(user.id, user.role) as conn:
        booking_id = conn.execute("SELECT book_trek(%s, %s) AS id", (body.batch_id, user.id)).fetchone()["id"]
    return {"booking_id": booking_id}


@router.post("/{booking_id}/cancel")
def cancel(booking_id: int, user: Trekker):
    with tx(user.id, user.role) as conn:
        conn.execute("SELECT cancel_booking(%s)", (booking_id,))
    return {"ok": True}


@router.post("/{booking_id}/checkins", status_code=201)
def checkin(booking_id: int, body: CheckinIn, user: User):
    if user.role not in ("trekker", "guide"):
        raise HTTPException(403, "Only the trekker or their guide can check in")
    method = "guide" if user.role == "guide" else "self"
    with tx(user.id, user.role) as conn:
        _visible_booking(conn, booking_id)
        checkin_id = conn.execute("SELECT record_checkin(%s, %s, %s, %s, %s) AS id",
                                  (booking_id, body.checkpoint_id, method, body.lat, body.lng)).fetchone()["id"]
    return {"checkin_id": checkin_id}


@router.post("/{booking_id}/sos", status_code=201)
def sos(booking_id: int, body: SosIn, user: User):
    with tx(user.id, user.role) as conn:
        b = _visible_booking(conn, booking_id)
        if user.role not in ("trekker", "guide") or b["batch_status"] != "ongoing":
            raise HTTPException(409, "SOS is available while the trek is in progress")
    # live status is system-owned; read it with the system role
    with system_tx() as conn:
        st = conn.execute("SELECT last_lat, last_lng, risk_score FROM trekker_status WHERE booking_id = %s",
                          (booking_id,)).fetchone()
        lat = body.lat if body.lat is not None else st["last_lat"]
        lng = body.lng if body.lng is not None else st["last_lng"]
        incident_id = conn.execute(
            "SELECT open_incident(%s, 'sos', 'critical', %s, %s::smallint, %s, %s, %s) AS id",
            (booking_id, body.message, max(st["risk_score"], 90), lat, lng, user.id)).fetchone()["id"]
        conn.execute("UPDATE trekker_status SET risk_score = GREATEST(risk_score, 90), "
                     "risk_reasons = array_append(risk_reasons, 'SOS pressed') WHERE booking_id = %s", (booking_id,))
    add_event(incident_id, "opened", body.message, user_actor(user), {"lat": lat, "lng": lng})
    return {"incident_id": incident_id}


@router.post("/{booking_id}/telemetry", status_code=202)
def push_telemetry(booking_id: int, body: TelemetryIn, user: Trekker):
    with tx(user.id, user.role) as conn:
        b = _visible_booking(conn, booking_id)
        if b["trekker_id"] != user.id or b["batch_status"] != "ongoing":
            raise HTTPException(409, "Tracking is active only during your trek")
    with system_tx() as conn:
        telemetry.ingest(conn, b, body.lat, body.lng, body.altitude_m, body.spo2, body.heart_rate, body.battery)
    return {"ok": True}
