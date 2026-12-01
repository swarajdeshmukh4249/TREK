-- =====================================================================
-- TrailGuard | 04 — Views and materialized views
-- =====================================================================
-- Views that read row-level-secured tables use security_invoker = true
-- (PostgreSQL 15+) so the caller's RLS policies still apply. Without it a
-- view runs with its owner's rights and would leak every row.
-- =====================================================================

-- Expected arrival time of every checkpoint, relative to the batch start.
-- Window functions: running SUM for cumulative minutes, LAG for climb.
CREATE VIEW v_checkpoint_schedule AS
SELECT c.trek_id,
       c.checkpoint_id,
       c.seq_no,
       c.name,
       c.lat,
       c.lng,
       c.altitude_m,
       c.is_summit,
       SUM(c.expected_minutes_from_prev)
           OVER (PARTITION BY c.trek_id ORDER BY c.seq_no
                 ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)::int  AS cumulative_minutes,
       c.altitude_m - LAG(c.altitude_m) OVER (PARTITION BY c.trek_id ORDER BY c.seq_no)
                                                                         AS altitude_gain_m,
       COUNT(*) OVER (PARTITION BY c.trek_id)::int                       AS total_checkpoints
FROM checkpoints c;

-- Per-trek safety record: used for the "safety grade" badge on trek cards.
CREATE MATERIALIZED VIEW mv_trek_safety AS
WITH trekkers AS (
    SELECT tb.trek_id, COUNT(*) AS trekkers
    FROM trek_batches tb
    JOIN bookings b ON b.batch_id = tb.batch_id
    WHERE b.status IN ('confirmed', 'completed')
    GROUP BY tb.trek_id
), first_response AS (
    SELECT incident_id, MIN(assigned_at) AS first_assigned_at
    FROM incident_assignments
    GROUP BY incident_id
), incident_stats AS (
    SELECT tb.trek_id,
           COUNT(*)                                          AS incidents,
           COUNT(*) FILTER (WHERE i.severity = 'critical')   AS critical_incidents,
           ROUND(AVG(EXTRACT(EPOCH FROM fr.first_assigned_at - i.opened_at) / 60)::numeric, 1)
                                                             AS avg_response_min
    FROM incidents i
    JOIN bookings b      ON b.booking_id = i.booking_id
    JOIN trek_batches tb ON tb.batch_id  = b.batch_id
    LEFT JOIN first_response fr ON fr.incident_id = i.incident_id
    WHERE i.status <> 'false_alarm'
    GROUP BY tb.trek_id
)
SELECT t.trek_id,
       t.name,
       COALESCE(tr.trekkers, 0)                                         AS trekkers,
       COALESCE(s.incidents, 0)                                         AS incidents,
       COALESCE(s.critical_incidents, 0)                                AS critical_incidents,
       ROUND(100.0 * COALESCE(s.incidents, 0) / NULLIF(tr.trekkers, 0), 1) AS incidents_per_100,
       s.avg_response_min,
       CASE
           WHEN COALESCE(tr.trekkers, 0) < 10 THEN 'N/A'
           WHEN 100.0 * COALESCE(s.incidents, 0) / tr.trekkers < 2  THEN 'A'
           WHEN 100.0 * COALESCE(s.incidents, 0) / tr.trekkers < 5  THEN 'B'
           WHEN 100.0 * COALESCE(s.incidents, 0) / tr.trekkers < 10 THEN 'C'
           ELSE 'D'
       END                                                              AS safety_grade,
       now()                                                            AS refreshed_at
FROM treks t
LEFT JOIN trekkers tr      ON tr.trek_id = t.trek_id
LEFT JOIN incident_stats s ON s.trek_id  = t.trek_id;

-- A unique index is required for REFRESH MATERIALIZED VIEW CONCURRENTLY.
CREATE UNIQUE INDEX uq_mv_trek_safety ON mv_trek_safety (trek_id);

-- One-row headline numbers for the landing page.
CREATE MATERIALIZED VIEW mv_platform_stats AS
SELECT 1                                                                AS id,
       (SELECT COUNT(*) FROM trekker_profiles)                          AS registered_trekkers,
       (SELECT COUNT(*) FROM treks WHERE is_active)                     AS active_treks,
       (SELECT COUNT(*) FROM bookings WHERE status = 'completed')       AS completed_trips,
       (SELECT COUNT(*) FROM incidents WHERE status = 'resolved')       AS incidents_resolved,
       (SELECT COUNT(*) FROM rescue_teams)                              AS rescue_teams,
       (SELECT ROUND(AVG(EXTRACT(EPOCH FROM ia.assigned_at - i.opened_at) / 60)::numeric, 1)
          FROM incidents i
          JOIN LATERAL (SELECT MIN(assigned_at) AS assigned_at
                          FROM incident_assignments a
                         WHERE a.incident_id = i.incident_id) ia ON ia.assigned_at IS NOT NULL)
                                                                        AS avg_dispatch_minutes,
       now()                                                            AS refreshed_at;

CREATE UNIQUE INDEX uq_mv_platform_stats ON mv_platform_stats (id);

-- Trek catalogue: LATERAL join picks the next open batch for each trek.
CREATE VIEW v_trek_catalog AS
SELECT t.trek_id,
       t.name,
       t.slug,
       r.name                                  AS region,
       r.state,
       t.difficulty,
       t.max_altitude_m,
       t.distance_km,
       t.duration_days,
       t.best_season,
       t.description,
       t.image_url,
       (SELECT COUNT(*) FROM checkpoints c WHERE c.trek_id = t.trek_id)::int AS checkpoint_count,
       nb.batch_id                             AS next_batch_id,
       nb.start_time                           AS next_start_time,
       nb.capacity - nb.seats_booked           AS next_seats_left,
       nb.price_inr                            AS next_price_inr,
       COALESCE(ms.safety_grade, 'N/A')        AS safety_grade,
       ms.incidents_per_100,
       ms.trekkers                             AS total_trekkers
FROM treks t
JOIN regions r ON r.region_id = t.region_id
LEFT JOIN LATERAL (
    SELECT tb.batch_id, tb.start_time, tb.capacity, tb.seats_booked, tb.price_inr
    FROM trek_batches tb
    WHERE tb.trek_id = t.trek_id
      AND tb.status = 'scheduled'
      AND tb.start_time > now()
      AND tb.seats_booked < tb.capacity
    ORDER BY tb.start_time
    LIMIT 1
) nb ON true
LEFT JOIN mv_trek_safety ms ON ms.trek_id = t.trek_id
WHERE t.is_active;

-- Everyone on the trail right now (control room live map).
CREATE VIEW v_active_trekkers WITH (security_invoker = true) AS
SELECT b.booking_id,
       b.trekker_id,
       u.full_name,
       u.phone,
       tp.blood_group,
       tb.batch_id,
       t.trek_id,
       t.name                         AS trek_name,
       t.slug                         AS trek_slug,
       tb.guide_id,
       g.full_name                    AS guide_name,
       tb.start_time,
       tb.end_time,
       ts.risk_score,
       ts.risk_band,
       ts.risk_reasons,
       ts.last_lat,
       ts.last_lng,
       ts.last_altitude_m,
       ts.last_spo2,
       ts.last_heart_rate,
       ts.last_ping_at,
       ts.last_checkin_at,
       cp.checkpoint_id               AS current_checkpoint_id,
       cp.name                        AS current_checkpoint,
       COALESCE(cp.seq_no, 0)         AS current_seq,
       (SELECT COUNT(*) FROM checkpoints c WHERE c.trek_id = t.trek_id)::int AS total_checkpoints,
       (mi.has_asthma OR mi.has_heart_condition OR cardinality(mi.conditions) > 0) AS has_medical_flags
FROM bookings b
JOIN trek_batches tb        ON tb.batch_id = b.batch_id
JOIN treks t                ON t.trek_id   = tb.trek_id
JOIN users u                ON u.user_id   = b.trekker_id
JOIN trekker_profiles tp    ON tp.user_id  = b.trekker_id
JOIN users g                ON g.user_id   = tb.guide_id
LEFT JOIN trekker_status ts ON ts.booking_id    = b.booking_id
LEFT JOIN checkpoints cp    ON cp.checkpoint_id = ts.current_checkpoint_id
LEFT JOIN medical_info mi   ON mi.user_id       = b.trekker_id
WHERE tb.status = 'ongoing'
  AND b.status  = 'confirmed';

-- Incident board with the trekker, trek and assigned teams.
CREATE VIEW v_incident_board WITH (security_invoker = true) AS
SELECT i.incident_id,
       i.booking_id,
       i.type,
       i.status,
       i.severity,
       i.risk_score_at_open,
       i.lat,
       i.lng,
       i.description,
       i.opened_by,
       i.opened_at,
       i.resolved_at,
       ROUND(EXTRACT(EPOCH FROM COALESCE(i.resolved_at, now()) - i.opened_at) / 60)::int AS age_minutes,
       b.trekker_id,
       u.full_name                AS trekker_name,
       u.phone                    AS trekker_phone,
       t.trek_id,
       t.name                     AS trek_name,
       tb.batch_id,
       (SELECT string_agg(rt.name, ', ' ORDER BY ia.assigned_at)
          FROM incident_assignments ia
          JOIN rescue_teams rt ON rt.team_id = ia.team_id
         WHERE ia.incident_id = i.incident_id)             AS assigned_teams,
       (SELECT MIN(ia.assigned_at)
          FROM incident_assignments ia
         WHERE ia.incident_id = i.incident_id)             AS first_assigned_at
FROM incidents i
JOIN bookings b      ON b.booking_id = i.booking_id
JOIN trek_batches tb ON tb.batch_id  = b.batch_id
JOIN treks t         ON t.trek_id    = tb.trek_id
JOIN users u         ON u.user_id    = b.trekker_id;
