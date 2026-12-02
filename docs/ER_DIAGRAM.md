# ER Diagram (PostgreSQL)

## Conceptual model (Chen notation)

Entities, relationships with cardinality (1, N, M), total participation
(double lines), the USER ISA specialisation, the weak entity CHECKPOINT
(identified by its trek + `seq_no`) and multivalued / derived attributes.
`CHECKS_IN_AT` and `DISPATCHED_TO` are M:N relationships that become the
`checkins` and `incident_assignments` tables.

![Chen ER diagram](er/TrailGuard_ER_chen.png)

## Relational schema (crow's-foot notation)

All 19 tables with every column, PK / FK / unique markers and the 23
core foreign keys. Staff links (`opened_by`, `assigned_by`, `acknowledged_by`,
`created_by` → `users`) are left out of the picture for readability; they
are listed in the Mermaid source below.

![Crow's-foot schema](er/TrailGuard_ER_schema.png)

SVG versions: [`er/TrailGuard_ER_chen.svg`](er/TrailGuard_ER_chen.svg),
[`er/TrailGuard_ER_schema.svg`](er/TrailGuard_ER_schema.svg).

## Mermaid source

GitHub renders this Mermaid diagram automatically.

```mermaid
erDiagram
    USERS ||--o| TREKKER_PROFILES : "is a"
    USERS ||--o| GUIDES : "is a"
    USERS ||--o| RESCUERS : "is a"
    TREKKER_PROFILES ||--|| MEDICAL_INFO : has
    TREKKER_PROFILES ||--o{ EMERGENCY_CONTACTS : lists
    REGIONS ||--o{ TREKS : contains
    REGIONS ||--o{ RESCUE_TEAMS : covers
    TREKS ||--|{ CHECKPOINTS : "route of"
    CHECKPOINTS |o--o| CHECKPOINTS : "follows"
    TREKS ||--o{ TREK_BATCHES : "scheduled as"
    GUIDES ||--o{ TREK_BATCHES : leads
    TREK_BATCHES ||--o{ BOOKINGS : has
    TREKKER_PROFILES ||--o{ BOOKINGS : makes
    BOOKINGS ||--o| TREKKER_STATUS : "live state"
    BOOKINGS ||--o{ CHECKINS : records
    CHECKPOINTS ||--o{ CHECKINS : "checked at"
    BOOKINGS ||--o{ INCIDENTS : raises
    INCIDENTS ||--o{ INCIDENT_ASSIGNMENTS : "handled by"
    RESCUE_TEAMS ||--o{ INCIDENT_ASSIGNMENTS : assigned
    RESCUE_TEAMS ||--o{ RESCUERS : "made of"
    INCIDENTS ||--o{ ALERTS : triggers
    BOOKINGS ||--o{ ALERTS : about
    USERS ||--o{ WEATHER_ZONES : declares

    USERS {
        bigint user_id PK
        varchar full_name
        email_addr email UK
        phone_no phone
        text password_hash
        user_role role
    }
    TREKKER_PROFILES {
        bigint user_id PK,FK
        date date_of_birth
        varchar blood_group
        varchar experience_level
    }
    MEDICAL_INFO {
        bigint user_id PK,FK
        text_array conditions
        boolean has_asthma
        smallint resting_spo2
    }
    EMERGENCY_CONTACTS {
        bigint contact_id PK
        bigint user_id FK
        varchar name
        phone_no phone
        boolean is_primary
    }
    GUIDES {
        bigint user_id PK,FK
        varchar license_no UK
        smallint years_experience
    }
    REGIONS {
        smallint region_id PK
        varchar name
        varchar state
    }
    TREKS {
        bigint trek_id PK
        varchar slug UK
        smallint region_id FK
        difficulty_level difficulty
        altitude_m max_altitude_m
    }
    CHECKPOINTS {
        bigint checkpoint_id PK
        bigint trek_id FK
        bigint prev_checkpoint_id FK
        smallint seq_no
        latitude lat
        longitude lng
        integer expected_minutes_from_prev
    }
    TREK_BATCHES {
        bigint batch_id PK
        bigint trek_id FK
        bigint guide_id FK
        timestamptz start_time
        timestamptz end_time
        smallint capacity
        smallint seats_booked
        batch_status status
    }
    BOOKINGS {
        bigint booking_id PK
        bigint batch_id FK
        bigint trekker_id FK
        booking_status status
    }
    TREKKER_STATUS {
        bigint booking_id PK,FK
        smallint risk_score
        risk_level risk_band "generated"
        timestamptz last_ping_at
    }
    CHECKINS {
        bigint checkin_id PK
        timestamptz checked_in_at PK "partition key"
        bigint booking_id FK
        bigint checkpoint_id FK
    }
    RESCUE_TEAMS {
        bigint team_id PK
        smallint region_id FK
        latitude base_lat
        longitude base_lng
        boolean is_available
    }
    RESCUERS {
        bigint user_id PK,FK
        bigint team_id FK
    }
    INCIDENTS {
        bigint incident_id PK
        bigint booking_id FK
        incident_type type
        incident_status status
        severity_level severity
    }
    INCIDENT_ASSIGNMENTS {
        bigint assignment_id PK
        bigint incident_id FK
        bigint team_id FK
        numeric distance_km
    }
    ALERTS {
        bigint alert_id PK
        bigint incident_id FK
        bigint booking_id FK
        severity_level severity
    }
    WEATHER_ZONES {
        bigint zone_id PK
        jsonb polygon
        timestamptz valid_to
    }
```

`audit_log` is filled by triggers and has no foreign keys on purpose, so audit
history survives even when the audited row is deleted.
