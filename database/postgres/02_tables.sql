-- =====================================================================
-- TrailGuard | 02 — Tables (normalized to 3NF / BCNF)
-- =====================================================================
-- Conventions
--   * surrogate keys: bigint GENERATED ALWAYS AS IDENTITY
--   * every FK states its ON DELETE behaviour on purpose
--   * timestamps are timestamptz (stored in UTC)
-- =====================================================================

-- ---------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------
CREATE TABLE users (
    user_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name      varchar(120) NOT NULL CHECK (length(trim(full_name)) >= 2),
    email          email_addr   NOT NULL,
    phone          phone_no     NOT NULL,
    password_hash  text         NOT NULL,              -- bcrypt via pgcrypto
    role           user_role    NOT NULL DEFAULT 'trekker',
    is_active      boolean      NOT NULL DEFAULT true,
    created_at     timestamptz  NOT NULL DEFAULT now(),
    updated_at     timestamptz  NOT NULL DEFAULT now()
);
-- case-insensitive uniqueness for e-mail (expression index)
CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email));

-- Specialisation (ISA) of users: one row per trekker.
CREATE TABLE trekker_profiles (
    user_id           bigint PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    date_of_birth     date        NOT NULL CHECK (date_of_birth > DATE '1920-01-01'),
    gender            varchar(20) CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
    blood_group       varchar(3)  NOT NULL CHECK (blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
    experience_level  varchar(12) NOT NULL DEFAULT 'beginner'
                      CHECK (experience_level IN ('beginner', 'intermediate', 'advanced')),
    city              varchar(80)
);

-- Sensitive health data split out (vertical partitioning) so access can be
-- restricted separately through row-level security.
CREATE TABLE medical_info (
    user_id              bigint PRIMARY KEY REFERENCES trekker_profiles(user_id) ON DELETE CASCADE,
    conditions           text[]  NOT NULL DEFAULT '{}',
    allergies            text[]  NOT NULL DEFAULT '{}',
    medications          text,
    has_asthma           boolean NOT NULL DEFAULT false,
    has_heart_condition  boolean NOT NULL DEFAULT false,
    resting_spo2         smallint CHECK (resting_spo2 BETWEEN 70 AND 100),
    notes                text,
    updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE emergency_contacts (
    contact_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint       NOT NULL REFERENCES trekker_profiles(user_id) ON DELETE CASCADE,
    name         varchar(120) NOT NULL,
    relation     varchar(40)  NOT NULL,
    phone        phone_no     NOT NULL,
    is_primary   boolean      NOT NULL DEFAULT false
);
-- at most ONE primary contact per trekker (partial unique index)
CREATE UNIQUE INDEX uq_one_primary_contact ON emergency_contacts (user_id) WHERE is_primary;

CREATE TABLE guides (
    user_id           bigint PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    license_no        varchar(30) NOT NULL UNIQUE,
    years_experience  smallint    NOT NULL CHECK (years_experience BETWEEN 0 AND 60),
    certifications    text[]      NOT NULL DEFAULT '{}',
    rating            numeric(2,1) CHECK (rating BETWEEN 0 AND 5)
);

-- ---------------------------------------------------------------------
-- Geography: regions, treks, checkpoints
-- ---------------------------------------------------------------------
CREATE TABLE regions (
    region_id   smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        varchar(80) NOT NULL,
    state       varchar(60) NOT NULL,
    UNIQUE (name, state)
);

CREATE TABLE treks (
    trek_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            varchar(120)     NOT NULL,
    slug            varchar(120)     NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
    region_id       smallint         NOT NULL REFERENCES regions(region_id) ON DELETE RESTRICT,
    difficulty      difficulty_level NOT NULL,
    max_altitude_m  altitude_m       NOT NULL,
    distance_km     numeric(5,1)     NOT NULL CHECK (distance_km > 0),
    duration_days   smallint         NOT NULL CHECK (duration_days BETWEEN 1 AND 30),
    best_season     varchar(60),
    description     text             NOT NULL,
    image_url       text,
    is_active       boolean          NOT NULL DEFAULT true
);

-- Checkpoints form a linked list along the route (prev_checkpoint_id), which
-- is walked with a recursive CTE. seq_no gives the same order for quick sorts.
CREATE TABLE checkpoints (
    checkpoint_id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trek_id                    bigint      NOT NULL REFERENCES treks(trek_id) ON DELETE CASCADE,
    prev_checkpoint_id         bigint      REFERENCES checkpoints(checkpoint_id) ON DELETE SET NULL,
    seq_no                     smallint    NOT NULL CHECK (seq_no >= 1),
    name                       varchar(120) NOT NULL,
    lat                        latitude    NOT NULL,
    lng                        longitude   NOT NULL,
    altitude_m                 altitude_m  NOT NULL,
    expected_minutes_from_prev integer     NOT NULL DEFAULT 0 CHECK (expected_minutes_from_prev >= 0),
    is_summit                  boolean     NOT NULL DEFAULT false,
    UNIQUE (trek_id, seq_no),
    CHECK (prev_checkpoint_id IS DISTINCT FROM checkpoint_id)
);

-- ---------------------------------------------------------------------
-- Operations: batches, bookings, live status, check-ins
-- ---------------------------------------------------------------------
CREATE TABLE trek_batches (
    batch_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trek_id       bigint       NOT NULL REFERENCES treks(trek_id) ON DELETE RESTRICT,
    guide_id      bigint       NOT NULL REFERENCES guides(user_id) ON DELETE RESTRICT,
    start_time    timestamptz  NOT NULL,
    end_time      timestamptz  NOT NULL,
    capacity      smallint     NOT NULL CHECK (capacity BETWEEN 1 AND 60),
    seats_booked  smallint     NOT NULL DEFAULT 0,
    price_inr     numeric(8,2) NOT NULL DEFAULT 0 CHECK (price_inr >= 0),
    status        batch_status NOT NULL DEFAULT 'scheduled',
    CHECK (end_time > start_time),
    CHECK (seats_booked BETWEEN 0 AND capacity),
    -- A guide cannot lead two overlapping (non-cancelled) batches.
    CONSTRAINT no_guide_double_booking EXCLUDE USING gist (
        guide_id WITH =,
        tstzrange(start_time, end_time) WITH &&
    ) WHERE (status <> 'cancelled')
);

CREATE TABLE bookings (
    booking_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    batch_id     bigint         NOT NULL REFERENCES trek_batches(batch_id) ON DELETE RESTRICT,
    trekker_id   bigint         NOT NULL REFERENCES trekker_profiles(user_id) ON DELETE RESTRICT,
    status       booking_status NOT NULL DEFAULT 'confirmed',
    booked_at    timestamptz    NOT NULL DEFAULT now(),
    cancelled_at timestamptz,
    UNIQUE (batch_id, trekker_id),
    CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);

-- Live safety state, 1:1 with an active booking. Kept apart from bookings
-- because it changes every few seconds while bookings rarely change.
CREATE TABLE trekker_status (
    booking_id              bigint PRIMARY KEY REFERENCES bookings(booking_id) ON DELETE CASCADE,
    risk_score              smallint   NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
    -- derived attribute stored as a generated column (never out of sync)
    risk_band               risk_level GENERATED ALWAYS AS (
                                CASE WHEN risk_score > 60 THEN 'red'::risk_level
                                     WHEN risk_score > 30 THEN 'amber'::risk_level
                                     ELSE 'green'::risk_level END) STORED,
    risk_reasons            text[]     NOT NULL DEFAULT '{}',
    last_lat                latitude,
    last_lng                longitude,
    last_altitude_m         altitude_m,
    last_spo2               smallint CHECK (last_spo2 BETWEEN 50 AND 100),
    last_heart_rate         smallint CHECK (last_heart_rate BETWEEN 30 AND 230),
    last_ping_at            timestamptz,
    current_checkpoint_id   bigint REFERENCES checkpoints(checkpoint_id) ON DELETE SET NULL,
    last_checkin_at         timestamptz,
    updated_at              timestamptz NOT NULL DEFAULT now()
);

-- Check-ins grow forever -> RANGE-partitioned by month.
-- On a partitioned table every PK/UNIQUE must include the partition key.
CREATE TABLE checkins (
    checkin_id     bigint GENERATED ALWAYS AS IDENTITY,
    booking_id     bigint         NOT NULL REFERENCES bookings(booking_id) ON DELETE CASCADE,
    checkpoint_id  bigint         NOT NULL REFERENCES checkpoints(checkpoint_id) ON DELETE RESTRICT,
    checked_in_at  timestamptz    NOT NULL DEFAULT now(),
    method         checkin_method NOT NULL DEFAULT 'self',
    lat            latitude,
    lng            longitude,
    PRIMARY KEY (checkin_id, checked_in_at)
) PARTITION BY RANGE (checked_in_at);

-- ---------------------------------------------------------------------
-- Safety response: rescue teams, incidents, assignments, alerts, zones
-- ---------------------------------------------------------------------
CREATE TABLE rescue_teams (
    team_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            varchar(120) NOT NULL UNIQUE,
    region_id       smallint     NOT NULL REFERENCES regions(region_id) ON DELETE RESTRICT,
    base_name       varchar(120) NOT NULL,
    base_lat        latitude     NOT NULL,
    base_lng        longitude    NOT NULL,
    contact_phone   phone_no     NOT NULL,
    members_count   smallint     NOT NULL CHECK (members_count BETWEEN 1 AND 100),
    specialization  varchar(60)  NOT NULL DEFAULT 'general',
    is_available    boolean      NOT NULL DEFAULT true
);

CREATE TABLE rescuers (
    user_id  bigint PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    team_id  bigint NOT NULL REFERENCES rescue_teams(team_id) ON DELETE CASCADE
);

CREATE TABLE incidents (
    incident_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id          bigint          NOT NULL REFERENCES bookings(booking_id) ON DELETE RESTRICT,
    type                incident_type   NOT NULL,
    status              incident_status NOT NULL DEFAULT 'open',
    severity            severity_level  NOT NULL DEFAULT 'warning',
    risk_score_at_open  smallint        CHECK (risk_score_at_open BETWEEN 0 AND 100),
    lat                 latitude,
    lng                 longitude,
    description         text            NOT NULL,
    opened_by           bigint          REFERENCES users(user_id) ON DELETE SET NULL, -- NULL = system
    opened_at           timestamptz     NOT NULL DEFAULT now(),
    resolved_at         timestamptz,
    CHECK (resolved_at IS NULL OR resolved_at >= opened_at),
    CHECK ((status IN ('resolved', 'false_alarm')) = (resolved_at IS NOT NULL))
);
-- only one OPEN incident of a given type per booking (no alert spam)
CREATE UNIQUE INDEX uq_one_open_incident_per_type
    ON incidents (booking_id, type)
    WHERE status NOT IN ('resolved', 'false_alarm');

CREATE TABLE incident_assignments (
    assignment_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    incident_id    bigint       NOT NULL REFERENCES incidents(incident_id) ON DELETE CASCADE,
    team_id        bigint       NOT NULL REFERENCES rescue_teams(team_id) ON DELETE RESTRICT,
    assigned_by    bigint       REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_at    timestamptz  NOT NULL DEFAULT now(),
    distance_km    numeric(7,2) CHECK (distance_km >= 0),
    eta_minutes    integer      CHECK (eta_minutes >= 0),
    UNIQUE (incident_id, team_id)
);

CREATE TABLE alerts (
    alert_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id       bigint         REFERENCES bookings(booking_id) ON DELETE CASCADE,
    incident_id      bigint         REFERENCES incidents(incident_id) ON DELETE CASCADE,
    severity         severity_level NOT NULL,
    title            varchar(160)   NOT NULL,
    message          text           NOT NULL,
    created_at       timestamptz    NOT NULL DEFAULT now(),
    acknowledged_by  bigint         REFERENCES users(user_id) ON DELETE SET NULL,
    acknowledged_at  timestamptz,
    CHECK ((acknowledged_by IS NULL) = (acknowledged_at IS NULL))
);

-- Weather danger zones: metadata here, polygon mirrored into MongoDB for
-- $geoWithin queries against live GPS pings.
CREATE TABLE weather_zones (
    zone_id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name         varchar(120)   NOT NULL,
    hazard       varchar(40)    NOT NULL CHECK (hazard IN ('storm', 'heavy_rain', 'snowfall', 'landslide', 'avalanche', 'heatwave')),
    severity     severity_level NOT NULL DEFAULT 'warning',
    polygon      jsonb          NOT NULL CHECK (polygon->>'type' = 'Polygon'),
    valid_from   timestamptz    NOT NULL DEFAULT now(),
    valid_to     timestamptz    NOT NULL,
    created_by   bigint         REFERENCES users(user_id) ON DELETE SET NULL,
    CHECK (valid_to > valid_from)
);

-- Generic audit trail, filled by a trigger (Part 2).
CREATE TABLE audit_log (
    audit_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    table_name  text        NOT NULL,
    operation   text        NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
    row_pk      text        NOT NULL,
    old_data    jsonb,
    new_data    jsonb,
    changed_by  text        NOT NULL DEFAULT coalesce(current_setting('app.user_id', true), current_user),
    changed_at  timestamptz NOT NULL DEFAULT now()
);
