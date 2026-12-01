"""DB Lab catalogue: the project's showcase queries, runnable from the website.

SQL runs as the read-only `trailguard_readonly` role (no medical data, 5 s
timeout, read-only transactions). Each entry lists the DBMS concepts it shows.
"""

SQL_QUERIES = [
    {
        "id": "recursive-route",
        "title": "Walk a trek route with a recursive CTE",
        "concepts": ["Recursive CTE", "Self-referencing FK"],
        "description": "Checkpoints form a linked list through prev_checkpoint_id. The recursive CTE starts at the first checkpoint and follows the chain, building the path and the total climb.",
        "sql": """WITH RECURSIVE route AS (
    SELECT c.checkpoint_id, c.name, c.altitude_m, 1 AS step,
           c.name::text AS path, 0 AS total_climb_m
    FROM checkpoints c JOIN treks t USING (trek_id)
    WHERE t.slug = 'kedarkantha' AND c.prev_checkpoint_id IS NULL
  UNION ALL
    SELECT n.checkpoint_id, n.name, n.altitude_m, r.step + 1,
           r.path || ' → ' || n.name,
           r.total_climb_m + GREATEST(n.altitude_m - r.altitude_m, 0)
    FROM checkpoints n JOIN route r ON n.prev_checkpoint_id = r.checkpoint_id
)
SELECT step, name, altitude_m, total_climb_m, path FROM route ORDER BY step""",
    },
    {
        "id": "window-schedule",
        "title": "Planned schedule with running totals",
        "concepts": ["Window functions", "SUM OVER", "LAG", "View"],
        "description": "The v_checkpoint_schedule view uses a running SUM to get each checkpoint's expected time from the start, and LAG to get the climb from the previous checkpoint. The overdue detector is built on it.",
        "sql": """SELECT t.name AS trek, s.seq_no, s.name AS checkpoint, s.altitude_m,
       s.altitude_gain_m, s.cumulative_minutes,
       to_char(make_interval(mins => s.cumulative_minutes), 'DD"d" HH24"h" MI"m"') AS expected_after
FROM v_checkpoint_schedule s JOIN treks t USING (trek_id)
WHERE t.slug IN ('kalsubai', 'hampta-pass')
ORDER BY t.name, s.seq_no""",
    },
    {
        "id": "window-rank",
        "title": "Fastest summiteers per trek (RANK)",
        "concepts": ["Window functions", "RANK", "PARTITION BY", "CTE"],
        "description": "Time from batch start to the summit check-in, ranked within each trek. Partitioned check-ins are joined with bookings, batches and checkpoints.",
        "sql": """WITH summit AS (
    SELECT t.name AS trek, u.full_name,
           c.checked_in_at - tb.start_time AS time_to_summit
    FROM checkins c
    JOIN checkpoints cp  ON cp.checkpoint_id = c.checkpoint_id AND cp.is_summit
    JOIN bookings b      ON b.booking_id = c.booking_id
    JOIN trek_batches tb ON tb.batch_id = b.batch_id
    JOIN treks t         ON t.trek_id = tb.trek_id
    JOIN users u         ON u.user_id = b.trekker_id
)
SELECT * FROM (
    SELECT trek, full_name, date_trunc('minute', time_to_summit) AS time_to_summit,
           RANK() OVER (PARTITION BY trek ORDER BY time_to_summit) AS rank
    FROM summit
) ranked
WHERE rank <= 3
ORDER BY trek, rank""",
    },
    {
        "id": "lag-pace",
        "title": "Slowest legs between checkpoints (LAG)",
        "concepts": ["LAG", "Window functions", "Aggregation"],
        "description": "LAG pairs every check-in with the same trekker's previous one, giving actual time per leg. Averaged per leg and compared with the plan.",
        "sql": """WITH legs AS (
    SELECT cp.trek_id, cp.name AS to_checkpoint, cp.expected_minutes_from_prev AS planned_min,
           EXTRACT(EPOCH FROM c.checked_in_at
               - LAG(c.checked_in_at) OVER (PARTITION BY c.booking_id ORDER BY c.checked_in_at)) / 60 AS actual_min
    FROM checkins c JOIN checkpoints cp USING (checkpoint_id)
)
SELECT t.name AS trek, to_checkpoint, planned_min,
       ROUND(AVG(actual_min)::numeric, 1) AS avg_actual_min,
       ROUND((AVG(actual_min) - planned_min)::numeric, 1) AS avg_delay_min,
       COUNT(*) AS samples
FROM legs JOIN treks t USING (trek_id)
WHERE actual_min IS NOT NULL
GROUP BY t.name, to_checkpoint, planned_min
ORDER BY avg_delay_min DESC
LIMIT 10""",
    },
    {
        "id": "lateral-next-batch",
        "title": "Next open batch per trek (LATERAL join)",
        "concepts": ["LATERAL join", "Top-N per group"],
        "description": "For each trek, the LATERAL subquery picks only the earliest future batch that still has seats. This is the query behind the trek catalogue.",
        "sql": """SELECT t.name, nb.start_time::date AS next_date, nb.seats_left, nb.price_inr
FROM treks t
LEFT JOIN LATERAL (
    SELECT tb.start_time, tb.capacity - tb.seats_booked AS seats_left, tb.price_inr
    FROM trek_batches tb
    WHERE tb.trek_id = t.trek_id AND tb.status = 'scheduled'
      AND tb.start_time > now() AND tb.seats_booked < tb.capacity
    ORDER BY tb.start_time
    LIMIT 1
) nb ON true
ORDER BY nb.start_time""",
    },
    {
        "id": "rollup",
        "title": "Incidents by trek and type with subtotals (ROLLUP)",
        "concepts": ["GROUP BY ROLLUP", "FILTER", "Aggregation"],
        "description": "ROLLUP adds a subtotal row per trek and a grand total in one pass. FILTER counts critical incidents inside the same aggregate.",
        "sql": """SELECT COALESCE(t.name, '— ALL TREKS —') AS trek,
       COALESCE(i.type::text, '(subtotal)') AS type,
       COUNT(*) AS incidents,
       COUNT(*) FILTER (WHERE i.severity = 'critical') AS critical,
       ROUND(AVG(EXTRACT(EPOCH FROM i.resolved_at - i.opened_at) / 60)::numeric) AS avg_minutes_to_close
FROM incidents i
JOIN bookings b ON b.booking_id = i.booking_id
JOIN trek_batches tb ON tb.batch_id = b.batch_id
JOIN treks t ON t.trek_id = tb.trek_id
GROUP BY ROLLUP (t.name, i.type)
ORDER BY t.name NULLS LAST, i.type NULLS LAST""",
    },
    {
        "id": "set-ops",
        "title": "Trekkers who did both Sahyadri and Himalaya (INTERSECT)",
        "concepts": ["Set operations", "INTERSECT", "Subquery"],
        "description": "INTERSECT keeps only trekkers present in both sets: those who completed a trek in Maharashtra and one in the Himalayan states.",
        "sql": """SELECT u.full_name, COUNT(*) AS completed_trips
FROM users u JOIN bookings b ON b.trekker_id = u.user_id AND b.status = 'completed'
WHERE u.user_id IN (
    SELECT b.trekker_id FROM bookings b
    JOIN trek_batches tb USING (batch_id) JOIN treks t USING (trek_id) JOIN regions r USING (region_id)
    WHERE b.status = 'completed' AND r.state = 'Maharashtra'
  INTERSECT
    SELECT b.trekker_id FROM bookings b
    JOIN trek_batches tb USING (batch_id) JOIN treks t USING (trek_id) JOIN regions r USING (region_id)
    WHERE b.status = 'completed' AND r.state IN ('Uttarakhand', 'Himachal Pradesh')
)
GROUP BY u.full_name
ORDER BY completed_trips DESC
LIMIT 15""",
    },
    {
        "id": "partition-pruning",
        "title": "Partition pruning on check-ins",
        "concepts": ["Range partitioning", "Partition pruning", "EXPLAIN"],
        "description": "check-ins are partitioned by month. Filtering on checked_in_at lets the planner scan only one partition. Open the plan: only checkins_2026_10 appears.",
        "sql": """SELECT tableoid::regclass AS partition, COUNT(*) AS checkins,
       MIN(checked_in_at)::date AS first_day, MAX(checked_in_at)::date AS last_day
FROM checkins
WHERE checked_in_at >= '2026-10-01' AND checked_in_at < '2026-11-01'
GROUP BY 1""",
        "explain": True,
    },
    {
        "id": "partial-index",
        "title": "Partial index for the open-incident board",
        "concepts": ["Partial index", "Index scan", "EXPLAIN"],
        "description": "idx_incidents_open only holds incidents that are still open, so it stays tiny however much history piles up. With only ~80 incidents a full scan is actually cheaper, and PostgreSQL's cost-based optimizer rightly picks it. For this demo we set enable_seqscan = off (for this transaction only) to show the index plan the optimizer switches to as the table grows.",
        "sql": """SELECT incident_id, type, severity, status, opened_at
FROM incidents
WHERE status NOT IN ('resolved', 'false_alarm')
ORDER BY opened_at DESC""",
        "explain": True,
        "settings": {"enable_seqscan": "off"},
    },
    {
        "id": "exclusion",
        "title": "No guide is ever double-booked (EXCLUDE constraint)",
        "concepts": ["EXCLUDE constraint", "GiST", "Range types", "Self-join"],
        "description": "The constraint definition, then a self-join with the && (overlaps) operator to prove there are zero overlapping batches for any guide.",
        "sql": """SELECT 'constraint' AS check, pg_get_constraintdef(oid) AS result
FROM pg_constraint WHERE conname = 'no_guide_double_booking'
UNION ALL
SELECT 'overlapping batches found', COUNT(*)::text
FROM trek_batches a JOIN trek_batches b
  ON a.guide_id = b.guide_id AND a.batch_id < b.batch_id
 AND tstzrange(a.start_time, a.end_time) && tstzrange(b.start_time, b.end_time)
WHERE a.status <> 'cancelled' AND b.status <> 'cancelled'""",
    },
    {
        "id": "earthdistance",
        "title": "Nearest rescue teams in SQL (earthdistance)",
        "concepts": ["Extensions", "GiST expression index", "Stored function"],
        "description": "The SQL cross-check for MongoDB's $geoNear: great-circle distance from Kalsubai summit to every available team.",
        "sql": """SELECT * FROM nearest_rescue_teams(19.6011, 73.7097, 5)""",
    },
    {
        "id": "generated-column",
        "title": "Live risk bands (generated column)",
        "concepts": ["Generated column", "Enum", "Aggregation"],
        "description": "risk_band is GENERATED ALWAYS from risk_score, so it can never disagree with the score.",
        "sql": """SELECT ts.risk_band, COUNT(*) AS trekkers, MIN(ts.risk_score) AS min_score, MAX(ts.risk_score) AS max_score
FROM trekker_status ts
JOIN bookings b ON b.booking_id = ts.booking_id
JOIN trek_batches tb ON tb.batch_id = b.batch_id AND tb.status = 'ongoing'
GROUP BY ts.risk_band ORDER BY ts.risk_band""",
    },
    {
        "id": "materialized",
        "title": "Trek safety grades (materialized view)",
        "concepts": ["Materialized view", "CONCURRENTLY refresh", "CASE"],
        "description": "Pre-computed once every 5 minutes instead of on every page view. A unique index allows REFRESH ... CONCURRENTLY without blocking readers.",
        "sql": """SELECT name, trekkers, incidents, critical_incidents, incidents_per_100,
       avg_response_min, safety_grade, refreshed_at
FROM mv_trek_safety ORDER BY incidents_per_100 DESC NULLS LAST""",
    },
    {
        "id": "jsonb",
        "title": "Weather zone polygons (JSONB)",
        "concepts": ["JSONB operators", "Range types"],
        "description": "Zone geometry is stored as GeoJSON in a JSONB column with a CHECK on its type. The JSON operators read it, and tstzrange shows whether it is active.",
        "sql": """SELECT name, hazard, severity,
       polygon->>'type' AS geometry,
       jsonb_array_length(polygon->'coordinates'->0) AS ring_points,
       tstzrange(valid_from, valid_to) @> now() AS active_now,
       valid_to - valid_from AS lasts
FROM weather_zones ORDER BY valid_from DESC""",
    },
    {
        "id": "rls-policies",
        "title": "Row-level security policies",
        "concepts": ["Row-level security", "Catalog views"],
        "description": "The policies the database enforces for every query. app_role()/app_user_id() come from settings the API sets per request.",
        "sql": """SELECT tablename, policyname, cmd, roles, qual AS using_expression
FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname""",
    },
    {
        "id": "permission-denied",
        "title": "Try to read medical data (this one fails on purpose)",
        "concepts": ["GRANT/REVOKE", "Least privilege"],
        "description": "The DB Lab runs as trailguard_readonly, which was never granted medical_info. The database refuses, so the security holds even if the website is compromised.",
        "sql": "SELECT user_id, conditions, medications FROM medical_info LIMIT 5",
    },
]

MONGO_QUERIES = [
    {
        "id": "mongo-geonear",
        "title": "$geoNear: nearest rescue teams",
        "concepts": ["2dsphere index", "$geoNear", "Aggregation"],
        "description": "Distance-sorted rescue teams from a trekker's location, using the 2dsphere index on rescue_team_locations.",
        "collection": "rescue_team_locations",
        "pipeline": [
            {"$geoNear": {"near": {"type": "Point", "coordinates": [78.1747, 31.0228]},
                          "distanceField": "meters", "spherical": True}},
            {"$limit": 5},
            {"$project": {"_id": 0, "team_id": 1, "name": 1, "status": 1,
                          "km": {"$round": [{"$divide": ["$meters", 1000]}, 1]}}},
        ],
    },
    {
        "id": "mongo-geowithin",
        "title": "$geoWithin: latest positions inside storm zones",
        "concepts": ["Time-series", "$geoWithin", "$group/$first"],
        "description": "Each trekker's most recent ping from the last 15 minutes, then only those inside the active snowfall polygon.",
        "collection": "location_pings",
        "pipeline": "GEO_WITHIN",
    },
    {
        "id": "mongo-bucket",
        "title": "$bucket: SpO2 by altitude band",
        "concepts": ["Time-series collection", "$bucket"],
        "description": "Health readings grouped into 500 m altitude bands. Oxygen falls as altitude rises, which is the basis of the medical risk rule.",
        "collection": "vitals",
        "pipeline": [
            {"$match": {"spo2": {"$ne": None}}},
            {"$bucket": {"groupBy": "$altitude_m", "boundaries": [0, 1000, 2000, 2500, 3000, 3500, 4000, 4500],
                         "default": "4500+",
                         "output": {"avg_spo2": {"$avg": "$spo2"}, "min_spo2": {"$min": "$spo2"}, "readings": {"$sum": 1}}}},
            {"$project": {"altitude_from_m": "$_id", "_id": 0, "readings": 1, "min_spo2": 1,
                          "avg_spo2": {"$round": ["$avg_spo2", 1]}}},
        ],
    },
    {
        "id": "mongo-text",
        "title": "Full-text search in trail reports",
        "concepts": ["Text index", "Weights", "textScore"],
        "description": "Weighted text index (title 5, tags 3, body 1), sorted by relevance.",
        "collection": "trail_reports",
        "pipeline": [
            {"$match": {"$text": {"$search": "snow slippery"}}},
            {"$addFields": {"score": {"$meta": "textScore"}}},
            {"$sort": {"score": -1}}, {"$limit": 8},
            {"$project": {"_id": 0, "trek_id": 1, "condition": 1, "title": 1, "tags": 1,
                          "score": {"$round": ["$score", 2]}}},
        ],
    },
    {
        "id": "mongo-timeline",
        "title": "Incident response times from the timeline",
        "concepts": ["$group", "$min/$max", "Date arithmetic"],
        "description": "For every incident, time from 'opened' to 'dispatched' and to 'resolved', computed from the event log.",
        "collection": "incident_timeline",
        "pipeline": [
            {"$group": {"_id": "$incident_id",
                        "opened": {"$min": {"$cond": [{"$eq": ["$event", "opened"]}, "$ts", None]}},
                        "dispatched": {"$min": {"$cond": [{"$eq": ["$event", "dispatched"]}, "$ts", None]}},
                        "closed": {"$max": {"$cond": [{"$in": ["$event", ["resolved", "false_alarm"]]}, "$ts", None]}},
                        "events": {"$sum": 1}}},
            {"$match": {"dispatched": {"$ne": None}}},
            {"$project": {"_id": 0, "incident_id": "$_id", "events": 1,
                          "minutes_to_dispatch": {"$round": [{"$divide": [{"$subtract": ["$dispatched", "$opened"]}, 60000]}, 1]},
                          "minutes_to_close": {"$round": [{"$divide": [{"$subtract": ["$closed", "$opened"]}, 60000]}, 1]}}},
            {"$sort": {"minutes_to_dispatch": -1}}, {"$limit": 10},
        ],
    },
    {
        "id": "mongo-tags",
        "title": "Most common trail hazards ($unwind)",
        "concepts": ["$unwind", "$group", "$sort"],
        "description": "Unwinds the tags array of every report and counts tags per condition.",
        "collection": "trail_reports",
        "pipeline": [
            {"$unwind": "$tags"},
            {"$group": {"_id": {"tag": "$tags", "condition": "$condition"}, "reports": {"$sum": 1}}},
            {"$sort": {"reports": -1}}, {"$limit": 12},
            {"$project": {"_id": 0, "tag": "$_id.tag", "condition": "$_id.condition", "reports": 1}},
        ],
    },
    {
        "id": "mongo-validator",
        "title": "Schema validation rejects a bad document",
        "concepts": ["$jsonSchema", "Validation"],
        "description": "Tries to insert a trail report with no author, condition or body. The $jsonSchema validator refuses it, so MongoDB is not 'schemaless chaos'.",
        "collection": "trail_reports",
        "pipeline": "VALIDATOR",
    },
]
