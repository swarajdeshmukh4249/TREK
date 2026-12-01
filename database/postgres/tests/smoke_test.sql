-- =====================================================================
-- TrailGuard | SQL smoke test
-- Runs inside one transaction and ROLLS BACK, so it never leaves data.
--   psql -d trailguard -v ON_ERROR_STOP=1 -f database/postgres/tests/smoke_test.sql
-- Every check uses ASSERT; the first failure aborts with a message.
-- =====================================================================
\set QUIET on
BEGIN;
DO $$ BEGIN PERFORM set_config('app.role', 'system', true); END $$;

-- ---------- fixtures --------------------------------------------------
DO $$
DECLARE
    v_region smallint; v_trek bigint; v_cp1 bigint; v_cp2 bigint;
    v_guide bigint; v_t1 bigint; v_t2 bigint; v_t3 bigint;
    v_future bigint; v_live bigint; v_team bigint;
BEGIN
    INSERT INTO regions (name, state) VALUES ('Test Range', 'Test State') RETURNING region_id INTO v_region;
    INSERT INTO treks (name, slug, region_id, difficulty, max_altitude_m, distance_km, duration_days, description)
    VALUES ('Test Peak', 'test-peak', v_region, 'easy', 1500, 8, 1, 'fixture') RETURNING trek_id INTO v_trek;
    INSERT INTO checkpoints (trek_id, seq_no, name, lat, lng, altitude_m, expected_minutes_from_prev)
    VALUES (v_trek, 1, 'Base', 19.60, 73.70, 600, 0) RETURNING checkpoint_id INTO v_cp1;
    INSERT INTO checkpoints (trek_id, prev_checkpoint_id, seq_no, name, lat, lng, altitude_m, expected_minutes_from_prev, is_summit)
    VALUES (v_trek, v_cp1, 2, 'Summit', 19.61, 73.71, 1500, 180, true) RETURNING checkpoint_id INTO v_cp2;

    v_guide := register_user('Test Guide', 'guide@test.dev', '9000000001', 'password123', 'guide');
    INSERT INTO guides (user_id, license_no, years_experience) VALUES (v_guide, 'LIC-TEST-1', 5);
    v_t1 := register_user('Trekker One', 'one@test.dev', '9000000002', 'password123');
    v_t2 := register_user('Trekker Two', 'two@test.dev', '9000000003', 'password123');
    v_t3 := register_user('Trekker Three', 'three@test.dev', '9000000004', 'password123');
    INSERT INTO trekker_profiles (user_id, date_of_birth, blood_group)
    VALUES (v_t1, '2000-01-01', 'O+'), (v_t2, '2001-01-01', 'A+'), (v_t3, '2002-01-01', 'B+');

    INSERT INTO trek_batches (trek_id, guide_id, start_time, end_time, capacity)
    VALUES (v_trek, v_guide, now() + interval '10 days', now() + interval '11 days', 1)
    RETURNING batch_id INTO v_future;
    INSERT INTO trek_batches (trek_id, guide_id, start_time, end_time, capacity, status)
    VALUES (v_trek, v_guide, now() - interval '2 hours', now() + interval '6 hours', 10, 'ongoing')
    RETURNING batch_id INTO v_live;

    INSERT INTO rescue_teams (name, region_id, base_name, base_lat, base_lng, contact_phone, members_count)
    VALUES ('Test Rescue', v_region, 'Base Camp', 19.62, 73.72, '9000000009', 6) RETURNING team_id INTO v_team;

    PERFORM set_config('t.trek', v_trek::text, true);   PERFORM set_config('t.cp1', v_cp1::text, true);
    PERFORM set_config('t.guide', v_guide::text, true); PERFORM set_config('t.t1', v_t1::text, true);
    PERFORM set_config('t.t2', v_t2::text, true);       PERFORM set_config('t.t3', v_t3::text, true);
    PERFORM set_config('t.future', v_future::text, true); PERFORM set_config('t.live', v_live::text, true);
    PERFORM set_config('t.team', v_team::text, true);
END $$;

-- ---------- accounts & passwords -------------------------------------
DO $$
BEGIN
    ASSERT (SELECT count(*) FROM authenticate_user('ONE@test.dev', 'password123')) = 1, 'login should be case-insensitive';
    ASSERT (SELECT count(*) FROM authenticate_user('one@test.dev', 'wrong-pass')) = 0, 'wrong password must fail';
    ASSERT (SELECT password_hash LIKE '$2a$%' FROM users WHERE email = 'one@test.dev'), 'password must be bcrypt';
    BEGIN
        PERFORM register_user('Dup', 'One@Test.dev', '9000000010', 'password123');
        ASSERT false, 'duplicate e-mail (any case) must fail';
    EXCEPTION WHEN unique_violation THEN NULL; END;
    BEGIN
        PERFORM register_user('Weak', 'weak@test.dev', '9000000011', 'short');
        ASSERT false, 'weak password must fail';
    EXCEPTION WHEN SQLSTATE 'TG040' THEN NULL; END;
    RAISE NOTICE 'PASS accounts and passwords';
END $$;

-- ---------- booking rules ---------------------------------------------
DO $$
DECLARE
    t1 bigint := current_setting('t.t1')::bigint;
    t2 bigint := current_setting('t.t2')::bigint;
    fb bigint := current_setting('t.future')::bigint;
    bk bigint;
BEGIN
    BEGIN
        PERFORM book_trek(fb, t1);
        ASSERT false, 'booking without a safety profile must fail';
    EXCEPTION WHEN SQLSTATE 'TG005' THEN NULL; END;

    INSERT INTO medical_info (user_id, conditions, has_asthma) VALUES (t1, '{asthma}', true), (t2, '{}', false);
    INSERT INTO emergency_contacts (user_id, name, relation, phone) VALUES (t1, 'Parent One', 'parent', '9100000001');
    INSERT INTO emergency_contacts (user_id, name, relation, phone) VALUES (t1, 'Friend One', 'friend', '9100000002');
    INSERT INTO emergency_contacts (user_id, name, relation, phone) VALUES (t2, 'Parent Two', 'parent', '9100000003');
    ASSERT (SELECT count(*) FROM emergency_contacts WHERE user_id = t1 AND is_primary) = 1,
           'first contact becomes primary, only one primary allowed';

    bk := book_trek(fb, t1);
    ASSERT (SELECT seats_booked FROM trek_batches WHERE batch_id = fb) = 1, 'seat count must increase';
    ASSERT EXISTS (SELECT 1 FROM trekker_status WHERE booking_id = bk), 'trigger must create live status row';

    BEGIN PERFORM book_trek(fb, t1); ASSERT false, 'double booking must fail';
    EXCEPTION WHEN SQLSTATE 'TG004' THEN NULL; END;
    BEGIN PERFORM book_trek(fb, t2); ASSERT false, 'full batch must reject';
    EXCEPTION WHEN SQLSTATE 'TG003' THEN NULL; END;

    PERFORM cancel_booking(bk);
    ASSERT (SELECT seats_booked FROM trek_batches WHERE batch_id = fb) = 0, 'cancel must free the seat';
    PERFORM book_trek(fb, t2);
    ASSERT (SELECT seats_booked FROM trek_batches WHERE batch_id = fb) = 1, 'freed seat can be rebooked';
    RAISE NOTICE 'PASS booking rules';
END $$;

-- ---------- guide cannot lead overlapping batches ---------------------
DO $$
BEGIN
    INSERT INTO trek_batches (trek_id, guide_id, start_time, end_time, capacity)
    VALUES (current_setting('t.trek')::bigint, current_setting('t.guide')::bigint,
            now() + interval '10 days 12 hours', now() + interval '12 days', 5);
    ASSERT false, 'overlapping guide batch must be rejected';
EXCEPTION WHEN exclusion_violation THEN
    RAISE NOTICE 'PASS guide double-booking blocked (EXCLUDE constraint)';
END $$;

-- ---------- generated column ------------------------------------------
DO $$
DECLARE bk bigint;
BEGIN
    SELECT booking_id INTO bk FROM bookings LIMIT 1;
    UPDATE trekker_status SET risk_score = 45 WHERE booking_id = bk;
    ASSERT (SELECT risk_band FROM trekker_status WHERE booking_id = bk) = 'amber', '45 -> amber';
    UPDATE trekker_status SET risk_score = 75 WHERE booking_id = bk;
    ASSERT (SELECT risk_band FROM trekker_status WHERE booking_id = bk) = 'red', '75 -> red';
    RAISE NOTICE 'PASS generated risk_band';
END $$;

-- ---------- overdue detection, check-in clears it ---------------------
DO $$
DECLARE
    t1 bigint := current_setting('t.t1')::bigint;
    lb bigint := current_setting('t.live')::bigint;
    bk bigint;
BEGIN
    -- trek already on the trail: insert directly (book_trek only allows future batches)
    INSERT INTO bookings (batch_id, trekker_id) VALUES (lb, t1) RETURNING booking_id INTO bk;
    PERFORM set_config('t.live_booking', bk::text, true);

    ASSERT detect_overdue_trekkers(interval '30 minutes') >= 1, 'should open an overdue incident';
    ASSERT detect_overdue_trekkers(interval '30 minutes') = 0, 'must not open a duplicate';
    ASSERT EXISTS (SELECT 1 FROM alerts a JOIN incidents i USING (incident_id)
                   WHERE i.booking_id = bk AND i.type = 'overdue'), 'incident trigger must create an alert';

    PERFORM record_checkin(bk, current_setting('t.cp1')::bigint, 'self');
    ASSERT (SELECT status FROM incidents WHERE booking_id = bk AND type = 'overdue') = 'resolved',
           'check-in must auto-resolve the overdue incident';
    ASSERT (SELECT current_checkpoint_id FROM trekker_status WHERE booking_id = bk) = current_setting('t.cp1')::bigint,
           'check-in must update live status';
    BEGIN PERFORM record_checkin(bk, current_setting('t.cp1')::bigint);
          ASSERT false, 'duplicate check-in must fail';
    EXCEPTION WHEN SQLSTATE 'TG021' THEN NULL; END;
    RAISE NOTICE 'PASS overdue detection and check-in';
END $$;

-- ---------- SOS, dispatch, resolve ------------------------------------
DO $$
DECLARE
    bk   bigint := current_setting('t.live_booking')::bigint;
    team bigint := current_setting('t.team')::bigint;
    inc  bigint;
BEGIN
    inc := open_incident(bk, 'sos', 'critical', 'SOS pressed', 80::smallint, 19.605, 73.705);
    ASSERT open_incident(bk, 'sos', 'critical', 'pressed again') = inc, 'second SOS returns the same open incident';
    ASSERT (SELECT team_id FROM nearest_rescue_teams(19.605, 73.705, 1)) = team, 'nearest team by earthdistance';

    PERFORM dispatch_team(inc, team, NULL, 2.1, 25);
    ASSERT (SELECT status FROM incidents WHERE incident_id = inc) = 'dispatched', 'dispatch sets status';
    ASSERT NOT (SELECT is_available FROM rescue_teams WHERE team_id = team), 'team becomes busy';
    BEGIN PERFORM dispatch_team(inc, team, NULL); ASSERT false, 'busy team cannot be dispatched';
    EXCEPTION WHEN SQLSTATE 'TG031' THEN NULL; END;

    PERFORM set_incident_status(inc, 'on_scene');
    BEGIN PERFORM set_incident_status(inc, 'en_route'); ASSERT false, 'status cannot go backwards';
    EXCEPTION WHEN SQLSTATE 'TG033' THEN NULL; END;
    PERFORM set_incident_status(inc, 'resolved');
    ASSERT (SELECT is_available FROM rescue_teams WHERE team_id = team), 'resolving frees the team';
    RAISE NOTICE 'PASS SOS, dispatch and resolve';
END $$;

-- ---------- audit log -------------------------------------------------
DO $$
BEGIN
    ASSERT EXISTS (SELECT 1 FROM audit_log WHERE table_name = 'bookings' AND operation = 'UPDATE'), 'booking updates audited';
    ASSERT NOT EXISTS (SELECT 1 FROM audit_log WHERE new_data ? 'password_hash'), 'audit must never store password hashes';
    RAISE NOTICE 'PASS audit log';
END $$;

-- ---------- privileges and row-level security (as the app role) ------
SET LOCAL ROLE trailguard_app;
DO $$
DECLARE
    t1 bigint := current_setting('t.t1')::bigint;
    t2 bigint := current_setting('t.t2')::bigint;
BEGIN
    BEGIN PERFORM password_hash FROM users LIMIT 1; ASSERT false, 'app must not read password_hash';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;

    PERFORM set_config('app.role', 'trekker', true);
    PERFORM set_config('app.user_id', t2::text, true);
    ASSERT (SELECT count(*) FROM medical_info WHERE user_id = t1) = 0, 'trekker cannot see another trekker''s medical data';
    ASSERT (SELECT count(*) FROM medical_info WHERE user_id = t2) = 1, 'trekker sees own medical data';
    ASSERT (SELECT count(*) FROM bookings WHERE trekker_id <> t2) = 0, 'trekker sees only own bookings';

    PERFORM set_config('app.role', 'guide', true);
    PERFORM set_config('app.user_id', current_setting('t.guide'), true);
    ASSERT (SELECT count(*) FROM medical_info WHERE user_id IN (t1, t2)) = 2, 'guide sees medical data of own trekkers';

    PERFORM set_config('app.role', 'admin', true);
    PERFORM set_config('app.user_id', '0', true);
    ASSERT (SELECT count(*) FROM v_active_trekkers) >= 1, 'control room view works for admin';
    RAISE NOTICE 'PASS privileges and row-level security';
END $$;
RESET ROLE;

ROLLBACK;
\echo 'All TrailGuard SQL smoke tests passed.'
