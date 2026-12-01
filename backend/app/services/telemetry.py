"""Ingest a GPS + vitals reading: raw data goes to MongoDB time-series
collections, the latest values go to PostgreSQL `trekker_status`."""
from datetime import datetime, timezone

from psycopg import Connection

from ..db import mongo


def ingest(conn: Connection, booking: dict, lat: float, lng: float, altitude_m: int | None = None,
           spo2: int | None = None, heart_rate: int | None = None, battery: int | None = None,
           accuracy_m: int | None = None, ts: datetime | None = None) -> None:
    """`booking` must contain booking_id, trekker_id, batch_id, trek_id.
    `conn` must run with app.role = 'system' (trekker_status is system-written)."""
    ts = ts or datetime.now(timezone.utc)
    meta = {k: booking[k] for k in ("booking_id", "trekker_id", "batch_id", "trek_id")}
    db = mongo()
    db.location_pings.insert_one({
        "ts": ts, "meta": meta, "loc": {"type": "Point", "coordinates": [float(lng), float(lat)]},
        "altitude_m": altitude_m, "accuracy_m": accuracy_m, "battery": battery})
    if spo2 is not None or heart_rate is not None:
        db.vitals.insert_one({"ts": ts, "meta": meta, "altitude_m": altitude_m,
                              "spo2": spo2, "heart_rate": heart_rate})
    conn.execute(
        """UPDATE trekker_status
              SET last_lat = %s, last_lng = %s,
                  last_altitude_m = COALESCE(%s, last_altitude_m),
                  last_spo2 = COALESCE(%s, last_spo2),
                  last_heart_rate = COALESCE(%s, last_heart_rate),
                  last_ping_at = %s
            WHERE booking_id = %s""",
        (round(lat, 6), round(lng, 6), altitude_m, spo2, heart_rate, ts, booking["booking_id"]))
