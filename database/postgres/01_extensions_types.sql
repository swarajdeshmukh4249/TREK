-- =====================================================================
-- TrailGuard | 01 — Extensions and domain types
-- =====================================================================
-- pgcrypto      : bcrypt password hashing inside the database (crypt/gen_salt)
-- btree_gist    : lets an EXCLUDE constraint mix "=" (guide_id) with
--                 "&&" (time-range overlap) -> no double-booked guides
-- cube +
-- earthdistance : great-circle distance in SQL (nearest rescue team fallback)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS cube;
CREATE EXTENSION IF NOT EXISTS earthdistance;

-- Enumerated types keep categorical columns small and self-validating.
CREATE TYPE user_role        AS ENUM ('trekker', 'guide', 'rescuer', 'admin');
CREATE TYPE difficulty_level AS ENUM ('easy', 'moderate', 'difficult', 'extreme');
CREATE TYPE batch_status     AS ENUM ('scheduled', 'ongoing', 'completed', 'cancelled');
CREATE TYPE booking_status   AS ENUM ('confirmed', 'cancelled', 'completed');
CREATE TYPE checkin_method   AS ENUM ('self', 'guide', 'auto');
CREATE TYPE risk_level       AS ENUM ('green', 'amber', 'red');
CREATE TYPE incident_type    AS ENUM ('sos', 'overdue', 'off_route', 'medical', 'weather', 'signal_lost');
CREATE TYPE incident_status  AS ENUM ('open', 'dispatched', 'en_route', 'on_scene', 'resolved', 'false_alarm');
CREATE TYPE severity_level   AS ENUM ('info', 'warning', 'critical');

-- Reusable domains: one definition of "a valid coordinate / phone / altitude".
CREATE DOMAIN latitude   AS numeric(9,6) CHECK (VALUE BETWEEN -90  AND 90);
CREATE DOMAIN longitude  AS numeric(9,6) CHECK (VALUE BETWEEN -180 AND 180);
CREATE DOMAIN altitude_m AS integer      CHECK (VALUE BETWEEN -500 AND 9000);
CREATE DOMAIN phone_no   AS varchar(15)  CHECK (VALUE ~ '^\+?[0-9]{10,14}$');
CREATE DOMAIN email_addr AS varchar(255) CHECK (VALUE ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$');
