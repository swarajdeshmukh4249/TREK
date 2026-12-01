-- =====================================================================
-- TrailGuard | 05 — Functions and stored procedures
-- =====================================================================
-- Error codes raised to the API (custom SQLSTATEs, class "TG"):
--   TG001 batch not found          TG002 batch not open for booking
--   TG003 batch full               TG004 already booked
--   TG005 safety profile missing   TG006 booking not found / not yours
--   TG020 checkpoint not on trek   TG021 already checked in here
--   TG022 trek not on the trail
--   TG030 team not found           TG031 team unavailable
--   TG032 incident closed          TG033 invalid status change
--   TG040 weak password            TG041 role not allowed
-- =====================================================================

-- ---------------------------------------------------------------------
-- Session context used by row-level security (set per request by the API)
-- ---------------------------------------------------------------------
CREATE FUNCTION app_user_id() RETURNS bigint
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.user_id', true), '')::bigint
$$;

CREATE FUNCTION app_role() RETURNS text
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('app.role', true), ''), 'anonymous')
$$;

-- ---------------------------------------------------------------------
-- Accounts (SECURITY DEFINER: the app role can never read password_hash)
-- ---------------------------------------------------------------------
CREATE FUNCTION register_user(
    p_full_name text, p_email text, p_phone text, p_password text,
    p_role user_role DEFAULT 'trekker'
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_id bigint;
BEGIN
    IF length(p_password) < 8 THEN
        RAISE EXCEPTION 'Password must be at least 8 characters' USING ERRCODE = 'TG040';
    END IF;
    -- Only admins (or seed/system jobs) may create non-trekker accounts.
    IF p_role <> 'trekker' AND app_role() NOT IN ('admin', 'system') THEN
        RAISE EXCEPTION 'Only an admin can create % accounts', p_role USING ERRCODE = 'TG041';
    END IF;

    INSERT INTO users (full_name, email, phone, password_hash, role)
    VALUES (trim(p_full_name), lower(trim(p_email)), p_phone,
            crypt(p_password, gen_salt('bf', 10)), p_role)
    RETURNING user_id INTO v_id;
    RETURN v_id;
END $$;

CREATE FUNCTION authenticate_user(p_email text, p_password text)
RETURNS TABLE (user_id bigint, full_name varchar, email varchar, role user_role)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    u users%ROWTYPE;
BEGIN
    -- Look the user up by e-mail FIRST (unique expression index), then run the
    -- deliberately slow bcrypt check exactly once. Written as one WHERE clause,
    -- the planner may run crypt() on every row before filtering by e-mail,
    -- which turned a login into a ~8 s full scan.
    SELECT * INTO u FROM users WHERE lower(users.email) = lower(trim(p_email)) AND is_active;
    IF FOUND AND u.password_hash = crypt(p_password, u.password_hash) THEN
        RETURN QUERY SELECT u.user_id, u.full_name, u.email::varchar, u.role;
    END IF;
END $$;

CREATE FUNCTION change_password(p_user_id bigint, p_old text, p_new text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF length(p_new) < 8 THEN
        RAISE EXCEPTION 'Password must be at least 8 characters' USING ERRCODE = 'TG040';
    END IF;
    UPDATE users
       SET password_hash = crypt(p_new, gen_salt('bf', 10)), updated_at = now()
     WHERE user_id = p_user_id
       AND password_hash = crypt(p_old, password_hash);
    RETURN FOUND;
END $$;

-- ---------------------------------------------------------------------
-- Booking: one transaction, row lock on the batch prevents overselling
-- ---------------------------------------------------------------------
CREATE FUNCTION book_trek(p_batch_id bigint, p_trekker_id bigint)
RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
    v_batch    trek_batches%ROWTYPE;
    v_existing bookings%ROWTYPE;
    v_id       bigint;
BEGIN
    -- FOR UPDATE: two people booking the last seat are serialized here.
    SELECT * INTO v_batch FROM trek_batches WHERE batch_id = p_batch_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch % not found', p_batch_id USING ERRCODE = 'TG001';
    END IF;
    IF v_batch.status <> 'scheduled' OR v_batch.start_time <= now() THEN
        RAISE EXCEPTION 'This batch is no longer open for booking' USING ERRCODE = 'TG002';
    END IF;

    -- Safety rule: no booking without medical info and a primary emergency contact.
    IF NOT EXISTS (SELECT 1 FROM medical_info WHERE user_id = p_trekker_id)
       OR NOT EXISTS (SELECT 1 FROM emergency_contacts WHERE user_id = p_trekker_id AND is_primary) THEN
        RAISE EXCEPTION 'Add your medical details and a primary emergency contact before booking'
              USING ERRCODE = 'TG005';
    END IF;

    SELECT * INTO v_existing FROM bookings
     WHERE batch_id = p_batch_id AND trekker_id = p_trekker_id;
    IF FOUND AND v_existing.status <> 'cancelled' THEN
        RAISE EXCEPTION 'You are already booked on this batch' USING ERRCODE = 'TG004';
    END IF;

    IF v_batch.seats_booked >= v_batch.capacity THEN
        RAISE EXCEPTION 'This batch is full' USING ERRCODE = 'TG003';
    END IF;

    IF FOUND THEN  -- re-activate a previously cancelled booking
        UPDATE bookings SET status = 'confirmed', cancelled_at = NULL, booked_at = now()
         WHERE booking_id = v_existing.booking_id
        RETURNING booking_id INTO v_id;
    ELSE
        INSERT INTO bookings (batch_id, trekker_id) VALUES (p_batch_id, p_trekker_id)
        RETURNING booking_id INTO v_id;
    END IF;

    UPDATE trek_batches SET seats_booked = seats_booked + 1 WHERE batch_id = p_batch_id;
    RETURN v_id;
END $$;

CREATE FUNCTION cancel_booking(p_booking_id bigint)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    v_booking bookings%ROWTYPE;
BEGIN
    -- RLS decides whether the caller can see (and therefore cancel) this booking.
    SELECT * INTO v_booking FROM bookings WHERE booking_id = p_booking_id;
    IF NOT FOUND OR v_booking.status <> 'confirmed' THEN
        RAISE EXCEPTION 'Booking not found or not cancellable' USING ERRCODE = 'TG006';
    END IF;

    -- lock order: batch first, then booking (same order as book_trek -> no deadlock)
    PERFORM 1 FROM trek_batches WHERE batch_id = v_booking.batch_id AND status = 'scheduled' FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Trek already started; contact your guide' USING ERRCODE = 'TG002';
    END IF;

    UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE booking_id = p_booking_id;
    UPDATE trek_batches SET seats_booked = seats_booked - 1 WHERE batch_id = v_booking.batch_id;
END $$;

-- ---------------------------------------------------------------------
-- Check-in at a checkpoint
-- ---------------------------------------------------------------------
CREATE FUNCTION record_checkin(
    p_booking_id bigint, p_checkpoint_id bigint,
    p_method checkin_method DEFAULT 'self',
    p_lat numeric DEFAULT NULL, p_lng numeric DEFAULT NULL
) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
    v_trek_id   bigint;
    v_status    batch_status;
    v_id        bigint;
BEGIN
    SELECT tb.trek_id, tb.status INTO v_trek_id, v_status
      FROM bookings b JOIN trek_batches tb ON tb.batch_id = b.batch_id
     WHERE b.booking_id = p_booking_id AND b.status = 'confirmed';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'TG006';
    END IF;
    IF v_status <> 'ongoing' THEN
        RAISE EXCEPTION 'Check-ins open once the trek has started' USING ERRCODE = 'TG022';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM checkpoints WHERE checkpoint_id = p_checkpoint_id AND trek_id = v_trek_id) THEN
        RAISE EXCEPTION 'Checkpoint is not on this trek' USING ERRCODE = 'TG020';
    END IF;
    IF EXISTS (SELECT 1 FROM checkins WHERE booking_id = p_booking_id AND checkpoint_id = p_checkpoint_id) THEN
        RAISE EXCEPTION 'Already checked in at this checkpoint' USING ERRCODE = 'TG021';
    END IF;

    INSERT INTO checkins (booking_id, checkpoint_id, method, lat, lng)
    VALUES (p_booking_id, p_checkpoint_id, p_method, p_lat, p_lng)
    RETURNING checkin_id INTO v_id;
    RETURN v_id;
END $$;

-- ---------------------------------------------------------------------
-- Batch lifecycle (called by the scheduler every minute)
-- ---------------------------------------------------------------------
CREATE FUNCTION update_batch_statuses()
RETURNS TABLE (started integer, finished integer)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE trek_batches SET status = 'ongoing'
     WHERE status = 'scheduled' AND start_time <= now() AND end_time > now();
    GET DIAGNOSTICS started = ROW_COUNT;

    WITH done AS (
        UPDATE trek_batches SET status = 'completed'
         WHERE status IN ('scheduled', 'ongoing') AND end_time <= now()
        RETURNING batch_id
    )
    UPDATE bookings b SET status = 'completed'
      FROM done WHERE b.batch_id = done.batch_id AND b.status = 'confirmed';

    SELECT COUNT(*) INTO finished FROM trek_batches
     WHERE status = 'completed' AND end_time > now() - interval '1 minute';
    RETURN NEXT;
END $$;

-- ---------------------------------------------------------------------
-- Incidents
-- ---------------------------------------------------------------------
-- Opens an incident, or returns the already-open one of the same type
-- (the partial unique index uq_one_open_incident_per_type prevents duplicates).
CREATE FUNCTION open_incident(
    p_booking_id bigint, p_type incident_type, p_severity severity_level,
    p_description text, p_risk_score smallint DEFAULT NULL,
    p_lat numeric DEFAULT NULL, p_lng numeric DEFAULT NULL,
    p_opened_by bigint DEFAULT NULL
) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
    v_id bigint;
BEGIN
    INSERT INTO incidents (booking_id, type, severity, description, risk_score_at_open, lat, lng, opened_by)
    VALUES (p_booking_id, p_type, p_severity, p_description, p_risk_score, p_lat, p_lng, p_opened_by)
    ON CONFLICT (booking_id, type) WHERE status NOT IN ('resolved', 'false_alarm') DO NOTHING
    RETURNING incident_id INTO v_id;

    IF v_id IS NULL THEN
        SELECT incident_id INTO v_id FROM incidents
         WHERE booking_id = p_booking_id AND type = p_type
           AND status NOT IN ('resolved', 'false_alarm');
    END IF;
    RETURN v_id;
END $$;

-- Finds trekkers who have not reached their next checkpoint on time and
-- opens an "overdue" incident for each. Returns how many were opened.
CREATE FUNCTION detect_overdue_trekkers(p_buffer interval DEFAULT interval '30 minutes')
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
    v_count integer;
BEGIN
    WITH active AS (
        SELECT b.booking_id, tb.trek_id, tb.start_time
        FROM bookings b
        JOIN trek_batches tb ON tb.batch_id = b.batch_id
        WHERE tb.status = 'ongoing' AND b.status = 'confirmed'
    ), progress AS (
        SELECT a.booking_id, COALESCE(MAX(cp.seq_no), 0) AS last_seq
        FROM active a
        LEFT JOIN checkins c     ON c.booking_id     = a.booking_id
        LEFT JOIN checkpoints cp ON cp.checkpoint_id = c.checkpoint_id
        GROUP BY a.booking_id
    ), next_stop AS (
        SELECT a.booking_id, s.name, s.lat, s.lng,
               a.start_time + make_interval(mins => s.cumulative_minutes) AS expected_at
        FROM active a
        JOIN progress p              ON p.booking_id = a.booking_id
        JOIN v_checkpoint_schedule s ON s.trek_id = a.trek_id AND s.seq_no = p.last_seq + 1
    )
    INSERT INTO incidents (booking_id, type, severity, description, risk_score_at_open, lat, lng)
    SELECT n.booking_id, 'overdue', 'warning',
           format('Expected at %s by %s, no check-in yet', n.name, to_char(n.expected_at, 'HH24:MI')),
           ts.risk_score,
           COALESCE(ts.last_lat, n.lat), COALESCE(ts.last_lng, n.lng)
    FROM next_stop n
    LEFT JOIN trekker_status ts ON ts.booking_id = n.booking_id
    WHERE n.expected_at + p_buffer < now()
    ON CONFLICT (booking_id, type) WHERE status NOT IN ('resolved', 'false_alarm') DO NOTHING;

    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END $$;

-- SQL-side nearest team search (earthdistance). MongoDB $geoNear is the
-- primary implementation; this one cross-checks it and works without Mongo.
CREATE FUNCTION nearest_rescue_teams(
    p_lat double precision, p_lng double precision,
    p_limit integer DEFAULT 3, p_only_available boolean DEFAULT true
) RETURNS TABLE (team_id bigint, name varchar, base_name varchar, distance_km numeric)
LANGUAGE sql STABLE AS $$
    SELECT rt.team_id, rt.name, rt.base_name,
           ROUND((earth_distance(ll_to_earth(p_lat, p_lng),
                                 ll_to_earth(rt.base_lat, rt.base_lng)) / 1000)::numeric, 2)
    FROM rescue_teams rt
    WHERE rt.is_available OR NOT p_only_available
    ORDER BY earth_distance(ll_to_earth(p_lat, p_lng), ll_to_earth(rt.base_lat, rt.base_lng))
    LIMIT p_limit
$$;

-- Dispatch: lock the team, then the incident (fixed order -> no deadlocks).
CREATE FUNCTION dispatch_team(
    p_incident_id bigint, p_team_id bigint, p_assigned_by bigint,
    p_distance_km numeric DEFAULT NULL, p_eta_minutes integer DEFAULT NULL
) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
    v_available boolean;
    v_status    incident_status;
    v_id        bigint;
BEGIN
    SELECT is_available INTO v_available FROM rescue_teams WHERE team_id = p_team_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Rescue team % not found', p_team_id USING ERRCODE = 'TG030';
    END IF;
    IF NOT v_available THEN
        RAISE EXCEPTION 'Rescue team is already on another mission' USING ERRCODE = 'TG031';
    END IF;

    SELECT status INTO v_status FROM incidents WHERE incident_id = p_incident_id FOR UPDATE;
    IF NOT FOUND OR v_status IN ('resolved', 'false_alarm') THEN
        RAISE EXCEPTION 'Incident is closed' USING ERRCODE = 'TG032';
    END IF;

    INSERT INTO incident_assignments (incident_id, team_id, assigned_by, distance_km, eta_minutes)
    VALUES (p_incident_id, p_team_id, p_assigned_by, p_distance_km, p_eta_minutes)
    RETURNING assignment_id INTO v_id;

    UPDATE rescue_teams SET is_available = false WHERE team_id = p_team_id;
    UPDATE incidents SET status = 'dispatched'
     WHERE incident_id = p_incident_id AND status = 'open';
    RETURN v_id;
END $$;

-- Moves an incident forward. Closing it frees its teams.
CREATE FUNCTION set_incident_status(p_incident_id bigint, p_status incident_status)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    v_current incident_status;
BEGIN
    SELECT status INTO v_current FROM incidents WHERE incident_id = p_incident_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Incident % not found', p_incident_id USING ERRCODE = 'TG032';
    END IF;
    IF v_current IN ('resolved', 'false_alarm') THEN
        RAISE EXCEPTION 'Incident is already closed' USING ERRCODE = 'TG033';
    END IF;
    -- forward-only: open -> dispatched -> en_route -> on_scene -> resolved
    IF p_status NOT IN ('resolved', 'false_alarm')
       AND array_position(enum_range(NULL::incident_status), p_status)
           <= array_position(enum_range(NULL::incident_status), v_current) THEN
        RAISE EXCEPTION 'Cannot move incident from % back to %', v_current, p_status USING ERRCODE = 'TG033';
    END IF;

    UPDATE incidents
       SET status = p_status,
           resolved_at = CASE WHEN p_status IN ('resolved', 'false_alarm') THEN now() END
     WHERE incident_id = p_incident_id;

    IF p_status IN ('resolved', 'false_alarm') THEN
        -- free each team that has no other open mission
        UPDATE rescue_teams rt SET is_available = true
         WHERE rt.team_id IN (SELECT team_id FROM incident_assignments WHERE incident_id = p_incident_id)
           AND NOT EXISTS (
               SELECT 1 FROM incident_assignments ia
               JOIN incidents i ON i.incident_id = ia.incident_id
               WHERE ia.team_id = rt.team_id
                 AND i.status NOT IN ('resolved', 'false_alarm'));
    END IF;
END $$;

-- ---------------------------------------------------------------------
-- Materialized view refresh (owner rights needed -> SECURITY DEFINER)
-- ---------------------------------------------------------------------
CREATE FUNCTION refresh_stats() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_trek_safety;
    REFRESH MATERIALIZED VIEW CONCURRENTLY mv_platform_stats;
END $$;
