-- =====================================================================
-- TrailGuard | 06 — Triggers
-- =====================================================================
-- Trigger functions that write to OTHER tables are SECURITY DEFINER so they
-- work no matter which role (and which RLS policies) fired them.
-- Real-time: triggers call pg_notify('tg_events', json). The API LISTENs on
-- that channel and streams events to the control room (Server-Sent Events).
-- =====================================================================

-- ---------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------
CREATE FUNCTION trg_set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;

CREATE TRIGGER users_updated_at          BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();
CREATE TRIGGER medical_info_updated_at   BEFORE UPDATE ON medical_info
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();
CREATE TRIGGER trekker_status_updated_at BEFORE UPDATE ON trekker_status
    FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at();

-- ---------------------------------------------------------------------
-- First emergency contact automatically becomes the primary one
-- ---------------------------------------------------------------------
CREATE FUNCTION trg_first_contact_primary() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM emergency_contacts WHERE user_id = NEW.user_id AND is_primary) THEN
        NEW.is_primary := true;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER emergency_contact_primary BEFORE INSERT ON emergency_contacts
    FOR EACH ROW EXECUTE FUNCTION trg_first_contact_primary();

-- ---------------------------------------------------------------------
-- Every booking gets a live status row
-- ---------------------------------------------------------------------
CREATE FUNCTION trg_booking_create_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO trekker_status (booking_id) VALUES (NEW.booking_id)
    ON CONFLICT (booking_id) DO NOTHING;
    RETURN NULL;
END $$;

CREATE TRIGGER booking_create_status AFTER INSERT ON bookings
    FOR EACH ROW EXECUTE FUNCTION trg_booking_create_status();

-- ---------------------------------------------------------------------
-- A check-in moves the trekker forward and clears an "overdue" incident
-- ---------------------------------------------------------------------
CREATE FUNCTION trg_checkin_progress() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_cleared integer;
    v_name    text;
    v_cp      text;
BEGIN
    UPDATE trekker_status
       SET current_checkpoint_id = NEW.checkpoint_id,
           last_checkin_at       = NEW.checked_in_at
     WHERE booking_id = NEW.booking_id
       AND (last_checkin_at IS NULL OR last_checkin_at <= NEW.checked_in_at);

    UPDATE incidents
       SET status = 'resolved', resolved_at = GREATEST(now(), opened_at)
     WHERE booking_id = NEW.booking_id
       AND type = 'overdue'
       AND status NOT IN ('resolved', 'false_alarm');
    GET DIAGNOSTICS v_cleared = ROW_COUNT;

    IF v_cleared > 0 THEN
        SELECT u.full_name INTO v_name
          FROM bookings b JOIN users u ON u.user_id = b.trekker_id
         WHERE b.booking_id = NEW.booking_id;
        SELECT name INTO v_cp FROM checkpoints WHERE checkpoint_id = NEW.checkpoint_id;
        INSERT INTO alerts (booking_id, severity, title, message)
        VALUES (NEW.booking_id, 'info', format('%s checked in', v_name),
                format('%s reached %s. Overdue alert cleared.', v_name, v_cp));
    END IF;

    PERFORM pg_notify('tg_events', json_build_object(
        'kind', 'checkin', 'booking_id', NEW.booking_id,
        'checkpoint_id', NEW.checkpoint_id)::text);
    RETURN NULL;
END $$;

-- Row triggers on a partitioned table are cloned onto every partition.
CREATE TRIGGER checkin_progress AFTER INSERT ON checkins
    FOR EACH ROW EXECUTE FUNCTION trg_checkin_progress();

-- ---------------------------------------------------------------------
-- New incident -> alert + real-time event; status change -> event
-- ---------------------------------------------------------------------
CREATE FUNCTION trg_incident_opened() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_name text;
    v_trek text;
    v_sev  severity_level;
BEGIN
    SELECT u.full_name, t.name INTO v_name, v_trek
      FROM bookings b
      JOIN users u         ON u.user_id   = b.trekker_id
      JOIN trek_batches tb ON tb.batch_id = b.batch_id
      JOIN treks t         ON t.trek_id   = tb.trek_id
     WHERE b.booking_id = NEW.booking_id;

    v_sev := CASE WHEN NEW.type IN ('sos', 'medical') THEN 'critical'::severity_level ELSE NEW.severity END;

    INSERT INTO alerts (booking_id, incident_id, severity, title, message, created_at)
    VALUES (NEW.booking_id, NEW.incident_id, v_sev,
            format('%s: %s', upper(replace(NEW.type::text, '_', ' ')), v_name),
            format('%s on %s. %s', v_name, v_trek, NEW.description),
            NEW.opened_at);

    PERFORM pg_notify('tg_events', json_build_object(
        'kind', 'incident', 'action', 'opened', 'incident_id', NEW.incident_id,
        'booking_id', NEW.booking_id, 'type', NEW.type, 'severity', v_sev)::text);
    RETURN NULL;
END $$;

CREATE TRIGGER incident_opened AFTER INSERT ON incidents
    FOR EACH ROW EXECUTE FUNCTION trg_incident_opened();

CREATE FUNCTION trg_incident_status_changed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('tg_events', json_build_object(
        'kind', 'incident', 'action', 'status_changed', 'incident_id', NEW.incident_id,
        'booking_id', NEW.booking_id, 'from', OLD.status, 'to', NEW.status)::text);
    RETURN NULL;
END $$;

CREATE TRIGGER incident_status_changed AFTER UPDATE OF status ON incidents
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION trg_incident_status_changed();

CREATE FUNCTION trg_alert_created() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('tg_events', json_build_object(
        'kind', 'alert', 'alert_id', NEW.alert_id, 'booking_id', NEW.booking_id,
        'incident_id', NEW.incident_id, 'severity', NEW.severity, 'title', NEW.title)::text);
    RETURN NULL;
END $$;

CREATE TRIGGER alert_created AFTER INSERT ON alerts
    FOR EACH ROW EXECUTE FUNCTION trg_alert_created();

CREATE FUNCTION trg_team_dispatched() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('tg_events', json_build_object(
        'kind', 'dispatch', 'incident_id', NEW.incident_id, 'team_id', NEW.team_id)::text);
    RETURN NULL;
END $$;

CREATE TRIGGER team_dispatched AFTER INSERT ON incident_assignments
    FOR EACH ROW EXECUTE FUNCTION trg_team_dispatched();

-- Risk band changes (green/amber/red) are pushed to the live map.
CREATE FUNCTION trg_risk_band_changed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('tg_events', json_build_object(
        'kind', 'risk', 'booking_id', NEW.booking_id,
        'from', OLD.risk_band, 'to', NEW.risk_band, 'score', NEW.risk_score)::text);
    RETURN NULL;
END $$;

CREATE TRIGGER risk_band_changed AFTER UPDATE OF risk_score ON trekker_status
    FOR EACH ROW WHEN (OLD.risk_band IS DISTINCT FROM NEW.risk_band)
    EXECUTE FUNCTION trg_risk_band_changed();

-- ---------------------------------------------------------------------
-- Generic audit trail. TG_ARGV[0] = primary key column name.
-- password_hash is stripped before anything is stored.
-- ---------------------------------------------------------------------
CREATE FUNCTION trg_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_old jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'password_hash' END;
    v_new jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'password_hash' END;
BEGIN
    IF TG_OP = 'UPDATE' AND v_old = v_new THEN
        RETURN NULL;  -- nothing visible changed
    END IF;
    INSERT INTO audit_log (table_name, operation, row_pk, old_data, new_data)
    VALUES (TG_TABLE_NAME, TG_OP, COALESCE(v_new, v_old) ->> TG_ARGV[0], v_old, v_new);
    RETURN NULL;
END $$;

CREATE TRIGGER audit_users        AFTER INSERT OR UPDATE OR DELETE ON users
    FOR EACH ROW EXECUTE FUNCTION trg_audit('user_id');
CREATE TRIGGER audit_medical_info AFTER INSERT OR UPDATE OR DELETE ON medical_info
    FOR EACH ROW EXECUTE FUNCTION trg_audit('user_id');
CREATE TRIGGER audit_trek_batches AFTER INSERT OR UPDATE OR DELETE ON trek_batches
    FOR EACH ROW EXECUTE FUNCTION trg_audit('batch_id');
CREATE TRIGGER audit_bookings     AFTER INSERT OR UPDATE OR DELETE ON bookings
    FOR EACH ROW EXECUTE FUNCTION trg_audit('booking_id');
CREATE TRIGGER audit_incidents    AFTER INSERT OR UPDATE OR DELETE ON incidents
    FOR EACH ROW EXECUTE FUNCTION trg_audit('incident_id');
CREATE TRIGGER audit_assignments  AFTER INSERT OR UPDATE OR DELETE ON incident_assignments
    FOR EACH ROW EXECUTE FUNCTION trg_audit('assignment_id');
CREATE TRIGGER audit_weather      AFTER INSERT OR UPDATE OR DELETE ON weather_zones
    FOR EACH ROW EXECUTE FUNCTION trg_audit('zone_id');
