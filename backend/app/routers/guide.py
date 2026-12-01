"""Guide portal: own batches and rosters (RLS limits medical data to own trekkers)."""
from fastapi import APIRouter, HTTPException

from ..db import tx
from ..security import Guide

router = APIRouter(prefix="/api/guide", tags=["guide"])


@router.get("/batches")
def my_batches(user: Guide):
    with tx(user.id, user.role) as conn:
        return conn.execute(
            """SELECT tb.batch_id, tb.start_time, tb.end_time, tb.status, tb.capacity, tb.seats_booked,
                      t.name AS trek_name, t.slug, t.difficulty, t.max_altitude_m,
                      (SELECT COUNT(*) FROM incidents i JOIN bookings b ON b.booking_id = i.booking_id
                        WHERE b.batch_id = tb.batch_id AND i.status NOT IN ('resolved','false_alarm'))::int
                          AS open_incidents
               FROM trek_batches tb JOIN treks t ON t.trek_id = tb.trek_id
               WHERE tb.guide_id = %s
               ORDER BY CASE tb.status WHEN 'ongoing' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
                        CASE WHEN tb.status = 'completed' THEN NULL ELSE tb.start_time END,
                        tb.start_time DESC""", (user.id,)).fetchall()


@router.get("/batches/{batch_id}")
def batch_roster(batch_id: int, user: Guide):
    with tx(user.id, user.role) as conn:
        batch = conn.execute(
            """SELECT tb.*, t.name AS trek_name, t.slug, t.trek_id FROM trek_batches tb
               JOIN treks t ON t.trek_id = tb.trek_id WHERE tb.batch_id = %s AND tb.guide_id = %s""",
            (batch_id, user.id)).fetchone()
        if not batch:
            raise HTTPException(404, "Batch not found")
        roster = conn.execute(
            """SELECT b.booking_id, b.status, u.user_id, u.full_name, u.phone, tp.blood_group, tp.experience_level,
                      date_part('year', age(tp.date_of_birth))::int AS age,
                      mi.conditions, mi.allergies, mi.medications, mi.has_asthma, mi.has_heart_condition,
                      ec.name AS contact_name, ec.relation AS contact_relation, ec.phone AS contact_phone,
                      ts.risk_score, ts.risk_band, ts.risk_reasons, ts.last_spo2, ts.last_heart_rate,
                      ts.last_altitude_m, ts.last_ping_at, ts.last_lat, ts.last_lng,
                      cp.name AS current_checkpoint, COALESCE(cp.seq_no, 0) AS current_seq,
                      (SELECT array_agg(c.checkpoint_id) FROM checkins c WHERE c.booking_id = b.booking_id)
                          AS checked_checkpoints
               FROM bookings b
               JOIN users u ON u.user_id = b.trekker_id
               JOIN trekker_profiles tp ON tp.user_id = b.trekker_id
               LEFT JOIN medical_info mi ON mi.user_id = b.trekker_id
               LEFT JOIN emergency_contacts ec ON ec.user_id = b.trekker_id AND ec.is_primary
               LEFT JOIN trekker_status ts ON ts.booking_id = b.booking_id
               LEFT JOIN checkpoints cp ON cp.checkpoint_id = ts.current_checkpoint_id
               WHERE b.batch_id = %s AND b.status <> 'cancelled'
               ORDER BY ts.risk_score DESC NULLS LAST, u.full_name""", (batch_id,)).fetchall()
        checkpoints = conn.execute("SELECT * FROM v_checkpoint_schedule WHERE trek_id = %s ORDER BY seq_no",
                                   (batch["trek_id"],)).fetchall()
    return {"batch": batch, "roster": roster, "checkpoints": checkpoints}
