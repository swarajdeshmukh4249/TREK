"""Opening incidents from the API, the simulator and the risk engine."""
from psycopg import Connection

from .timeline import add_event


def open_if_new(conn: Connection, booking_id: int, itype: str, severity: str, description: str,
                risk_score: int | None, lat, lng, opened_by: int | None = None,
                actor: dict | None = None) -> tuple[int, bool]:
    """Returns (incident_id, created). Relies on the partial unique index, so it
    is safe even if two workers race to open the same incident."""
    existing = conn.execute(
        "SELECT incident_id FROM incidents WHERE booking_id = %s AND type = %s "
        "AND status NOT IN ('resolved', 'false_alarm')", (booking_id, itype)).fetchone()
    if existing:
        return existing["incident_id"], False
    incident_id = conn.execute(
        "SELECT open_incident(%s, %s, %s, %s, %s::smallint, %s, %s, %s) AS id",
        (booking_id, itype, severity, description, risk_score, lat, lng, opened_by)).fetchone()["id"]
    add_event(incident_id, "opened", description, actor or {"type": "system", "name": "Risk engine"},
              {"lat": lat, "lng": lng, "risk_score": risk_score})
    return incident_id, True


def open_sos(conn: Connection, booking_id: int, message: str, opened_by: int | None,
             actor: dict | None, lat=None, lng=None) -> int:
    """conn must run as 'system' (it updates trekker_status)."""
    st = conn.execute("SELECT last_lat, last_lng, risk_score FROM trekker_status WHERE booking_id = %s",
                      (booking_id,)).fetchone()
    lat = lat if lat is not None else st["last_lat"]
    lng = lng if lng is not None else st["last_lng"]
    incident_id, _ = open_if_new(conn, booking_id, "sos", "critical", message, max(st["risk_score"], 90),
                                 lat, lng, opened_by, actor)
    conn.execute("UPDATE trekker_status SET risk_score = GREATEST(risk_score, 90), "
                 "risk_reasons = array_prepend('SOS pressed', array_remove(risk_reasons, 'SOS pressed')) "
                 "WHERE booking_id = %s", (booking_id,))
    return incident_id
