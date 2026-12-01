"""Public endpoints: landing-page stats, trek catalogue, trek details."""
from fastapi import APIRouter, HTTPException, Query

from ..db import mongo, system_tx, tx
from ..services.mongo_utils import clean

router = APIRouter(prefix="/api", tags=["public"])


@router.get("/stats")
def stats():
    with system_tx() as conn:
        base = conn.execute("SELECT * FROM mv_platform_stats").fetchone() or {}
        live = conn.execute(
            """SELECT (SELECT COUNT(*) FROM v_active_trekkers)                            AS on_trail_now,
                      (SELECT COUNT(*) FROM trek_batches WHERE status = 'ongoing')        AS batches_now,
                      (SELECT COUNT(*) FROM incidents
                        WHERE status NOT IN ('resolved', 'false_alarm'))                  AS open_incidents,
                      (SELECT COUNT(*) FROM rescue_teams WHERE is_available)              AS teams_available
            """).fetchone()
    return {**base, **live}


@router.get("/regions")
def regions():
    with tx() as conn:
        return conn.execute("SELECT region_id, name, state FROM regions ORDER BY state, name").fetchall()


@router.get("/treks")
def list_treks(difficulty: str | None = None, region_id: int | None = None,
               q: str | None = Query(None, max_length=60), max_altitude: int | None = None):
    sql = ["SELECT c.* FROM v_trek_catalog c JOIN treks t USING (trek_id) WHERE true"]
    args: list = []
    if difficulty:
        sql.append("AND c.difficulty = %s::difficulty_level"); args.append(difficulty)
    if region_id:
        sql.append("AND t.region_id = %s"); args.append(region_id)
    if q:
        sql.append("AND (c.name ILIKE %s OR c.region ILIKE %s)"); args += [f"%{q}%", f"%{q}%"]
    if max_altitude:
        sql.append("AND c.max_altitude_m <= %s"); args.append(max_altitude)
    sql.append("ORDER BY c.max_altitude_m")
    with tx() as conn:
        return conn.execute(" ".join(sql), args).fetchall()


@router.get("/treks/{slug}")
def trek_detail(slug: str):
    with tx() as conn:
        trek = conn.execute("SELECT * FROM v_trek_catalog WHERE slug = %s", (slug,)).fetchone()
        if not trek:
            raise HTTPException(404, "Trek not found")
        checkpoints = conn.execute(
            "SELECT * FROM v_checkpoint_schedule WHERE trek_id = %s ORDER BY seq_no", (trek["trek_id"],)).fetchall()
        batches = conn.execute(
            """SELECT tb.batch_id, tb.start_time, tb.end_time, tb.capacity, tb.seats_booked,
                      tb.capacity - tb.seats_booked AS seats_left, tb.price_inr,
                      u.full_name AS guide_name, g.years_experience, g.rating
               FROM trek_batches tb
               JOIN guides g ON g.user_id = tb.guide_id
               JOIN users u  ON u.user_id = tb.guide_id
               WHERE tb.trek_id = %s AND tb.status = 'scheduled' AND tb.start_time > now()
               ORDER BY tb.start_time LIMIT 8""", (trek["trek_id"],)).fetchall()
        safety = conn.execute("SELECT * FROM mv_trek_safety WHERE trek_id = %s", (trek["trek_id"],)).fetchone()
    reports = [clean(r) for r in mongo().trail_reports.find({"trek_id": trek["trek_id"]})
               .sort("created_at", -1).limit(6)]
    return {"trek": trek, "checkpoints": checkpoints, "batches": batches, "safety": safety,
            "reports": reports}
