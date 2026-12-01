"""Analytics for the admin dashboard: SQL aggregates + MongoDB pipelines."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter

from ..db import mongo, tx
from ..security import Admin

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/overview")
def overview(user: Admin):
    with tx(user.id, user.role) as conn:
        by_type = conn.execute(
            "SELECT type, COUNT(*)::int AS count FROM incidents GROUP BY type ORDER BY count DESC").fetchall()
        by_month = conn.execute(
            """SELECT to_char(date_trunc('month', opened_at), 'YYYY-MM') AS month,
                      COUNT(*)::int AS incidents,
                      COUNT(*) FILTER (WHERE severity = 'critical')::int AS critical,
                      ROUND(AVG(EXTRACT(EPOCH FROM fa.first_at - i.opened_at) / 60)::numeric, 1) AS avg_dispatch_min
               FROM incidents i
               LEFT JOIN LATERAL (SELECT MIN(assigned_at) AS first_at FROM incident_assignments a
                                  WHERE a.incident_id = i.incident_id) fa ON true
               GROUP BY 1 ORDER BY 1""").fetchall()
        by_hour = conn.execute(
            """SELECT EXTRACT(HOUR FROM opened_at AT TIME ZONE 'Asia/Kolkata')::int AS hour, COUNT(*)::int AS count
               FROM incidents GROUP BY 1 ORDER BY 1""").fetchall()
        treks = conn.execute("SELECT * FROM mv_trek_safety ORDER BY incidents_per_100 DESC NULLS LAST").fetchall()
        trips_by_month = conn.execute(
            """SELECT to_char(date_trunc('month', tb.start_time), 'YYYY-MM') AS month, COUNT(*)::int AS trekkers
               FROM bookings b JOIN trek_batches tb ON tb.batch_id = b.batch_id
               WHERE b.status IN ('completed', 'confirmed') GROUP BY 1 ORDER BY 1""").fetchall()
        # Average delay vs. the planned schedule at each checkpoint (window-function view)
        slow_checkpoints = conn.execute(
            """SELECT t.name AS trek, s.name AS checkpoint, s.altitude_m,
                      ROUND(AVG(EXTRACT(EPOCH FROM c.checked_in_at
                            - (tb.start_time + make_interval(mins => s.cumulative_minutes))) / 60)::numeric, 1)
                          AS avg_delay_min,
                      COUNT(*)::int AS checkins
               FROM checkins c
               JOIN bookings b ON b.booking_id = c.booking_id
               JOIN trek_batches tb ON tb.batch_id = b.batch_id
               JOIN v_checkpoint_schedule s ON s.checkpoint_id = c.checkpoint_id
               JOIN treks t ON t.trek_id = s.trek_id
               WHERE s.seq_no > 1
               GROUP BY t.name, s.name, s.altitude_m
               HAVING COUNT(*) >= 20
               ORDER BY avg_delay_min DESC LIMIT 8""").fetchall()
        teams = conn.execute(
            """SELECT rt.name, COUNT(ia.*)::int AS missions, ROUND(AVG(ia.distance_km), 1) AS avg_distance_km,
                      ROUND(AVG(ia.eta_minutes)) AS avg_eta_min
               FROM rescue_teams rt LEFT JOIN incident_assignments ia ON ia.team_id = rt.team_id
               GROUP BY rt.name ORDER BY missions DESC""").fetchall()
    db = mongo()
    spo2_by_altitude = [
        {"band": f"{int(d['_id'])}–{int(d['_id']) + 500} m", "avg_spo2": round(d["avg_spo2"], 1),
         "min_spo2": d["min_spo2"], "readings": d["n"]}
        for d in db.vitals.aggregate([
            {"$match": {"spo2": {"$ne": None}, "altitude_m": {"$ne": None}}},
            {"$bucket": {"groupBy": "$altitude_m", "boundaries": list(range(0, 5001, 500)), "default": 5000,
                         "output": {"avg_spo2": {"$avg": "$spo2"}, "min_spo2": {"$min": "$spo2"},
                                    "n": {"$sum": 1}}}}])]
    report_conditions = list(db.trail_reports.aggregate([
        {"$group": {"_id": "$condition", "count": {"$sum": 1}}},
        {"$project": {"_id": 0, "condition": "$_id", "count": 1}}, {"$sort": {"count": -1}}]))
    top_tags = list(db.trail_reports.aggregate([
        {"$unwind": "$tags"}, {"$group": {"_id": "$tags", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}}, {"$limit": 8}, {"$project": {"_id": 0, "tag": "$_id", "count": 1}}]))
    since = datetime.now(timezone.utc) - timedelta(hours=24)
    pings_24h = db.location_pings.count_documents({"ts": {"$gte": since}})
    return {"incidents_by_type": by_type, "incidents_by_month": by_month, "incidents_by_hour": by_hour,
            "trek_safety": treks, "trekkers_by_month": trips_by_month, "slow_checkpoints": slow_checkpoints,
            "team_workload": teams, "spo2_by_altitude": spo2_by_altitude,
            "report_conditions": report_conditions, "top_report_tags": top_tags, "pings_last_24h": pings_24h}
