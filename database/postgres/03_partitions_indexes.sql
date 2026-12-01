-- =====================================================================
-- TrailGuard | 03 — Partitions and indexes
-- =====================================================================

-- Creates one monthly partition of `checkins` per month in [from, to).
CREATE OR REPLACE FUNCTION create_checkin_partitions(p_from date, p_to date)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
    m      date := date_trunc('month', p_from)::date;
    pname  text;
    made   integer := 0;
BEGIN
    WHILE m < p_to LOOP
        pname := format('checkins_%s', to_char(m, 'YYYY_MM'));
        IF to_regclass(pname) IS NULL THEN
            EXECUTE format(
                'CREATE TABLE %I PARTITION OF checkins FOR VALUES FROM (%L) TO (%L)',
                pname, m, (m + interval '1 month')::date);
            made := made + 1;
        END IF;
        m := (m + interval '1 month')::date;
    END LOOP;
    RETURN made;
END $$;

DO $$ BEGIN PERFORM create_checkin_partitions(DATE '2026-01-01', DATE '2027-07-01'); END $$;
-- Anything outside the created months still has somewhere to go.
CREATE TABLE checkins_default PARTITION OF checkins DEFAULT;

-- ---------------------------------------------------------------------
-- Indexes chosen from the queries the app actually runs
-- (Postgres indexes PKs/UNIQUEs automatically, but NOT foreign keys)
-- ---------------------------------------------------------------------
-- FK lookups / joins
CREATE INDEX idx_treks_region           ON treks (region_id);
CREATE INDEX idx_checkpoints_trek       ON checkpoints (trek_id, seq_no);
CREATE INDEX idx_batches_trek_start     ON trek_batches (trek_id, start_time);
CREATE INDEX idx_bookings_trekker       ON bookings (trekker_id);
CREATE INDEX idx_contacts_user          ON emergency_contacts (user_id);
CREATE INDEX idx_rescuers_team          ON rescuers (team_id);
CREATE INDEX idx_assignments_team       ON incident_assignments (team_id);

-- Check-ins: "latest check-in of this booking" (index is created on every partition)
CREATE INDEX idx_checkins_booking_time  ON checkins (booking_id, checked_in_at DESC);

-- Partial index: the control room only ever looks at batches that are on the trail
CREATE INDEX idx_batches_ongoing        ON trek_batches (start_time) WHERE status = 'ongoing';

-- Partial index: open incidents board
CREATE INDEX idx_incidents_open         ON incidents (opened_at DESC)
    WHERE status NOT IN ('resolved', 'false_alarm');
CREATE INDEX idx_incidents_booking      ON incidents (booking_id);

-- Unacknowledged alerts feed
CREATE INDEX idx_alerts_unacked         ON alerts (created_at DESC) WHERE acknowledged_at IS NULL;

-- Risk board sorted by score
CREATE INDEX idx_status_risk            ON trekker_status (risk_score DESC);

-- Expression index for earthdistance nearest-team fallback
CREATE INDEX idx_rescue_teams_earth     ON rescue_teams USING gist (ll_to_earth(base_lat, base_lng));

-- GIN index: search medical conditions array ("who has asthma or diabetes?")
CREATE INDEX idx_medical_conditions     ON medical_info USING gin (conditions);

-- Active weather zones by validity window
CREATE INDEX idx_weather_zones_valid    ON weather_zones USING gist (tstzrange(valid_from, valid_to));

-- Audit lookups
CREATE INDEX idx_audit_table_time       ON audit_log (table_name, changed_at DESC);
