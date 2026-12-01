-- =====================================================================
-- TrailGuard | 07 — Roles, privileges and row-level security
-- =====================================================================
-- trailguard_app      : the API's login. Least privilege, cannot read
--                       password hashes, cannot alter the audit log.
-- trailguard_readonly : the DB Lab page. Read-only, 5 s query timeout,
--                       no access to medical data or contacts.
-- The passwords below are for local development only; change them (and
-- backend/.env) for any shared deployment.
-- =====================================================================

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trailguard_app') THEN
        CREATE ROLE trailguard_app LOGIN PASSWORD 'trailguard_app_dev';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trailguard_readonly') THEN
        CREATE ROLE trailguard_readonly LOGIN PASSWORD 'trailguard_readonly_dev';
    END IF;
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO trailguard_app, trailguard_readonly', current_database());
END $$;

ALTER ROLE trailguard_readonly SET default_transaction_read_only = on;
ALTER ROLE trailguard_readonly SET statement_timeout = '5s';

GRANT USAGE ON SCHEMA public TO trailguard_app, trailguard_readonly;

-- ---------------------------------------------------------------------
-- Application role
-- ---------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO trailguard_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO trailguard_app;

-- Column-level privileges: the app can never read or set password_hash.
-- Accounts are created/verified only through SECURITY DEFINER functions.
REVOKE ALL ON users FROM trailguard_app;
GRANT SELECT (user_id, full_name, email, phone, role, is_active, created_at, updated_at) ON users TO trailguard_app;
GRANT UPDATE (full_name, phone, is_active) ON users TO trailguard_app;

-- The audit log is append-only for the app.
REVOKE UPDATE, DELETE ON audit_log FROM trailguard_app;

-- Partition management is an owner-only job.
REVOKE EXECUTE ON FUNCTION create_checkin_partitions(date, date) FROM PUBLIC;

-- ---------------------------------------------------------------------
-- Read-only role (DB Lab)
-- ---------------------------------------------------------------------
GRANT SELECT ON regions, treks, checkpoints, trek_batches, bookings, trekker_status,
                checkins, rescue_teams, incidents, incident_assignments, alerts,
                weather_zones, trekker_profiles, guides
      TO trailguard_readonly;
GRANT SELECT (user_id, full_name, role, created_at) ON users TO trailguard_readonly;
GRANT SELECT ON v_checkpoint_schedule, v_trek_catalog, mv_trek_safety, mv_platform_stats
      TO trailguard_readonly;

-- ---------------------------------------------------------------------
-- Row-level security
-- app_role()/app_user_id() read settings the API sets per transaction:
--   SET LOCAL app.user_id = '42'; SET LOCAL app.role = 'trekker';
-- 'system' = background jobs (risk engine, scheduler)
-- 'analyst' = DB Lab (aggregate reads, no personal health data)
-- ---------------------------------------------------------------------

-- Helpers run as owner so policies don't recurse through other policies.
CREATE FUNCTION is_my_guided_trekker(p_trekker_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM bookings b
        JOIN trek_batches tb ON tb.batch_id = b.batch_id
        WHERE b.trekker_id = p_trekker_id
          AND tb.guide_id  = app_user_id()
          AND b.status    <> 'cancelled')
$$;

CREATE FUNCTION is_my_guided_batch(p_batch_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM trek_batches WHERE batch_id = p_batch_id AND guide_id = app_user_id())
$$;

CREATE FUNCTION can_see_booking(p_booking_id bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM bookings b
        JOIN trek_batches tb ON tb.batch_id = b.batch_id
        WHERE b.booking_id = p_booking_id
          AND (b.trekker_id = app_user_id() OR tb.guide_id = app_user_id()))
$$;

-- medical_info: owner, their guide, rescuers and admins
ALTER TABLE medical_info ENABLE ROW LEVEL SECURITY;
CREATE POLICY medical_read ON medical_info FOR SELECT
    USING (app_role() IN ('admin', 'rescuer', 'system')
           OR user_id = app_user_id()
           OR (app_role() = 'guide' AND is_my_guided_trekker(user_id)));
CREATE POLICY medical_write ON medical_info FOR ALL
    USING (user_id = app_user_id() OR app_role() IN ('admin', 'system'))
    WITH CHECK (user_id = app_user_id() OR app_role() IN ('admin', 'system'));

-- emergency_contacts: same audience as medical data
ALTER TABLE emergency_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY contacts_read ON emergency_contacts FOR SELECT
    USING (app_role() IN ('admin', 'rescuer', 'system')
           OR user_id = app_user_id()
           OR (app_role() = 'guide' AND is_my_guided_trekker(user_id)));
CREATE POLICY contacts_write ON emergency_contacts FOR ALL
    USING (user_id = app_user_id() OR app_role() IN ('admin', 'system'))
    WITH CHECK (user_id = app_user_id() OR app_role() IN ('admin', 'system'));

-- bookings: trekker sees own, guide sees their batches, staff see all
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY bookings_read ON bookings FOR SELECT
    USING (app_role() IN ('admin', 'rescuer', 'system', 'analyst')
           OR trekker_id = app_user_id()
           OR (app_role() = 'guide' AND is_my_guided_batch(batch_id)));
CREATE POLICY bookings_insert ON bookings FOR INSERT
    WITH CHECK (trekker_id = app_user_id() OR app_role() IN ('admin', 'system'));
CREATE POLICY bookings_update ON bookings FOR UPDATE
    USING (trekker_id = app_user_id() OR app_role() IN ('admin', 'system'))
    WITH CHECK (trekker_id = app_user_id() OR app_role() IN ('admin', 'system'));

-- trekker_status: written by the system, read by those who can see the booking
ALTER TABLE trekker_status ENABLE ROW LEVEL SECURITY;
CREATE POLICY status_read ON trekker_status FOR SELECT
    USING (app_role() IN ('admin', 'rescuer', 'system', 'analyst') OR can_see_booking(booking_id));
CREATE POLICY status_write ON trekker_status FOR ALL
    USING (app_role() IN ('admin', 'system'))
    WITH CHECK (app_role() IN ('admin', 'system'));

-- Functions created after the blanket grants above still need EXECUTE.
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO trailguard_app;
REVOKE EXECUTE ON FUNCTION create_checkin_partitions(date, date) FROM trailguard_app;
