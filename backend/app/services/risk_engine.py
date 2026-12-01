"""Risk engine: gathers signals from PostgreSQL and MongoDB, scores every
trekker on the trail with risk_rules.evaluate, stores the result and opens
incidents. Runs every few seconds in a background thread."""
import logging
from datetime import datetime, timedelta, timezone

from ..config import get_settings
from ..db import mongo, system_tx
from . import geo
from .geometry import distance_to_route_m
from .incident_ops import open_if_new
from .risk_rules import Signals, Thresholds, evaluate
from .timeline import add_event

log = logging.getLogger("trailguard.risk")

ACTIVE_SQL = """
SELECT a.booking_id, a.trekker_id, a.batch_id, a.trek_id, a.full_name, a.last_lat, a.last_lng,
       a.last_altitude_m, a.last_spo2, a.last_ping_at, a.risk_score, a.has_medical_flags, a.current_seq,
       nxt.name AS next_checkpoint,
       a.start_time + make_interval(mins => nxt.cumulative_minutes) AS next_expected_at,
       EXISTS (SELECT 1 FROM incidents i WHERE i.booking_id = a.booking_id AND i.type = 'sos'
               AND i.status NOT IN ('resolved', 'false_alarm')) AS sos_open
FROM v_active_trekkers a
LEFT JOIN v_checkpoint_schedule nxt ON nxt.trek_id = a.trek_id AND nxt.seq_no = a.current_seq + 1
-- Fixed lock order: the simulator updates trekker_status in the same booking_id order,
-- so the two workers can never deadlock on each other's rows.
ORDER BY a.booking_id
"""


class RiskEngine:
    def __init__(self):
        s = get_settings()
        self.thresholds = Thresholds(signal_lost_min=s.signal_lost_min, off_route_warn_m=s.off_route_warn_m,
                                     off_route_alert_m=s.off_route_alert_m)
        self.overdue_buffer = timedelta(minutes=s.overdue_buffer_min)
        self._last_history: dict[int, tuple[int, datetime]] = {}

    def run_once(self) -> dict:
        now = datetime.now(timezone.utc)
        opened = 0
        with system_tx() as conn:
            # 1. SQL-side overdue detection (set-based, one statement)
            opened += conn.execute("SELECT detect_overdue_trekkers(%s) AS n",
                                   (self.overdue_buffer,)).fetchone()["n"]
            rows = conn.execute(ACTIVE_SQL).fetchall()
            if not rows:
                return {"evaluated": 0, "opened": opened}

            routes = self._routes(conn, {r["trek_id"] for r in rows})
            ascent = self._ascent_24h([r["booking_id"] for r in rows], now)
            zone_of = self._zones()

            for r in rows:
                sig = Signals(next_checkpoint=r["next_checkpoint"], spo2=r["last_spo2"],
                              vulnerable=bool(r["has_medical_flags"]), altitude_m=r["last_altitude_m"],
                              sos_open=r["sos_open"], zone=zone_of.get(r["booking_id"]))
                if r["next_expected_at"]:
                    late = (now - (r["next_expected_at"] + self.overdue_buffer)).total_seconds() / 60
                    sig.overdue_min = late if late > 0 else None
                if r["last_lat"] is not None:
                    sig.off_route_m = distance_to_route_m(float(r["last_lat"]), float(r["last_lng"]),
                                                          routes[r["trek_id"]])
                if r["last_ping_at"]:
                    sig.minutes_since_ping = (now - r["last_ping_at"]).total_seconds() / 60
                if r["last_altitude_m"] is not None and r["booking_id"] in ascent:
                    sig.ascent_24h_m = r["last_altitude_m"] - ascent[r["booking_id"]]

                result = evaluate(sig, self.thresholds)
                conn.execute("UPDATE trekker_status SET risk_score = %s, risk_reasons = %s WHERE booking_id = %s",
                             (result.score, result.reasons, r["booking_id"]))
                for itype, severity, desc in result.incidents:
                    _, created = open_if_new(conn, r["booking_id"], itype, severity, desc, result.score,
                                             r["last_lat"], r["last_lng"])
                    opened += created
                self._record_history(r, result, now)
            self._ensure_overdue_timelines(conn)
        return {"evaluated": len(rows), "opened": opened}

    # -- signal helpers -----------------------------------------------------
    @staticmethod
    def _routes(conn, trek_ids) -> dict[int, list[tuple[float, float]]]:
        routes: dict[int, list] = {}
        for c in conn.execute("SELECT trek_id, lat, lng FROM checkpoints WHERE trek_id = ANY(%s) "
                              "ORDER BY trek_id, seq_no", (list(trek_ids),)).fetchall():
            routes.setdefault(c["trek_id"], []).append((float(c["lat"]), float(c["lng"])))
        return routes

    @staticmethod
    def _ascent_24h(booking_ids: list[int], now: datetime) -> dict[int, float]:
        """Lowest altitude in the last 24 h per booking (MongoDB aggregation)."""
        rows = mongo().location_pings.aggregate([
            {"$match": {"meta.booking_id": {"$in": booking_ids}, "ts": {"$gte": now - timedelta(hours=24)},
                        "altitude_m": {"$ne": None}}},
            {"$group": {"_id": "$meta.booking_id", "min_alt": {"$min": "$altitude_m"}}}])
        return {r["_id"]: r["min_alt"] for r in rows}

    @staticmethod
    def _zones() -> dict[int, tuple[str, str]]:
        """booking_id -> (zone name, severity) for trekkers whose latest ping is inside an active zone."""
        out: dict[int, tuple[str, str]] = {}
        for z in sorted(geo.active_zones(), key=lambda z: z["severity"] != "critical"):
            for booking_id in geo.latest_positions_in_zone(z["area"]):
                out.setdefault(booking_id, (z["name"], z["severity"]))
        return out

    def _record_history(self, row, result, now: datetime) -> None:
        """Write to Mongo risk_history when the score changes, or once a minute."""
        last = self._last_history.get(row["booking_id"])
        if last and last[0] == result.score and now - last[1] < timedelta(seconds=60):
            return
        mongo().risk_history.insert_one({
            "ts": now, "meta": {"booking_id": row["booking_id"], "trekker_id": row["trekker_id"],
                                "trek_id": row["trek_id"]},
            "score": result.score, "band": result.band, "reasons": result.reasons})
        self._last_history[row["booking_id"]] = (result.score, now)

    @staticmethod
    def _ensure_overdue_timelines(conn) -> None:
        """Overdue incidents are opened by SQL; give each one its 'opened' timeline event."""
        rows = conn.execute("""SELECT incident_id, description, lat, lng FROM incidents
                               WHERE type = 'overdue' AND opened_by IS NULL
                                 AND status NOT IN ('resolved', 'false_alarm')""").fetchall()
        if not rows:
            return
        have = set(mongo().incident_timeline.distinct(
            "incident_id", {"incident_id": {"$in": [r["incident_id"] for r in rows]}, "event": "opened"}))
        for r in rows:
            if r["incident_id"] not in have:
                add_event(r["incident_id"], "opened", r["description"],
                          {"type": "system", "name": "Overdue detector (SQL)"}, {"lat": r["lat"], "lng": r["lng"]})


def maintenance() -> dict:
    """Batch lifecycle (scheduled -> ongoing -> completed)."""
    with system_tx() as conn:
        row = conn.execute("SELECT * FROM update_batch_statuses()").fetchone()
    return row


def refresh_stats() -> None:
    with system_tx() as conn:
        conn.execute("SELECT refresh_stats()")
