# TrailGuard: Intelligent Trekker Safety Management Platform

**DBMS course project · PostgreSQL 15 + MongoDB 8 · FastAPI · React**

## 1. Abstract
Trek organisers in India still track groups with WhatsApp messages and paper
registers, so a missing or injured trekker is often noticed hours late.
TrailGuard is a web platform that gives every trek a digital safety layer:
registration with a medical profile, checkpoint check-ins, live GPS and vitals
tracking, an explainable risk engine that raises alerts automatically, and a
control room that dispatches the nearest rescue team. The project uses
**PostgreSQL** for consistent, relational data (bookings, incidents, rescue
assignments) and **MongoDB** for high-volume, flexible and geospatial data
(GPS pings, vitals, trail reports, incident timelines).

## 2. Objectives
1. Model the trekking-safety domain in a normalised (3NF/BCNF) relational schema.
2. Enforce business rules **inside the database**: constraints, triggers, stored functions.
3. Use MongoDB where it fits better: time-series, geospatial queries, flexible documents.
4. Keep data private with roles, column privileges and row-level security.
5. Detect danger automatically and push alerts in real time.
6. Provide a complete, usable website for trekkers, guides, rescuers and the control room.

## 3. Architecture
```mermaid
flowchart LR
    subgraph Browser
        W[React website]
    end
    subgraph API[FastAPI]
        R[REST endpoints]
        S[SSE stream]
        E[Risk engine]
        M[Simulator]
    end
    PG[(PostgreSQL<br/>19 tables, partitions,<br/>RLS, triggers)]
    MG[(MongoDB<br/>time-series, 2dsphere,<br/>validated docs)]
    W -- JSON over HTTPS --> R
    S -- Server-Sent Events --> W
    R -- trailguard_app role --> PG
    R --> MG
    E --> PG
    E --> MG
    M -- GPS + vitals --> PG
    M --> MG
    PG -- pg_notify --> S
```

| Layer | Technology | Responsibility |
|---|---|---|
| Website | React 19, Vite, Tailwind 4, Framer Motion, Leaflet, Recharts | 14 pages for 4 roles |
| API | FastAPI, psycopg 3 (connection pool), pymongo, JWT | 47 endpoints, auth, error mapping |
| Relational store | PostgreSQL 15 | Source of truth for people, treks, bookings, incidents |
| Document store | MongoDB 8 | Telemetry, trail reports, timelines, geo queries |
| Workers | Python threads | Risk engine (10 s), simulator (5 s), batch lifecycle, MV refresh |

## 4. Why two databases?
| Requirement | Best fit | Reason |
|---|---|---|
| A seat must never be sold twice | PostgreSQL | ACID transactions, row locks, CHECK constraints |
| A rescue assignment must reference a real incident and team | PostgreSQL | Foreign keys |
| Trekkers may only see their own medical data | PostgreSQL | Row-level security, column privileges |
| A GPS ping every few seconds per trekker, deleted after 30 days | MongoDB | Time-series collection + TTL |
| "Nearest rescue team" / "who is inside this storm polygon" | MongoDB | `2dsphere` index, `$geoNear`, `$geoWithin` |
| Trail reports with different fields (snow depth vs. water level) | MongoDB | Flexible documents with `$jsonSchema` validation |

PostgreSQL owns every entity's identity; MongoDB documents reference those ids
(`booking_id`, `incident_id`, `team_id`, …). Details: [MONGODB_DESIGN.md](MONGODB_DESIGN.md).

## 5. Relational design
- ER diagram: [ER_DIAGRAM.md](ER_DIAGRAM.md). Normalisation with functional dependencies: [NORMALIZATION.md](NORMALIZATION.md).
- 19 tables + 19 monthly partitions, 9 enum types, 5 domains (`latitude`, `phone_no`, …).
- ISA hierarchy: `users` → `trekker_profiles` / `guides` / `rescuers`.
- Vertical partitioning for privacy: `medical_info` is separate from `trekker_profiles`.
- Hot/cold split: `trekker_status` (updated every few seconds) is separate from `bookings`.

### Database features used
| Feature | Where | Purpose |
|---|---|---|
| CHECK, UNIQUE, FK with explicit ON DELETE | every table | Valid data only |
| `EXCLUDE USING gist` on `tstzrange` | `trek_batches` | A guide can never lead overlapping batches |
| Partial unique index | `emergency_contacts`, `incidents` | One primary contact; one open incident per type |
| Generated column | `trekker_status.risk_band` | Band can never disagree with score |
| Range partitioning | `checkins` (monthly) | Partition pruning on time filters |
| Expression / partial / GIN / GiST indexes | `03_partitions_indexes.sql` | Indexes chosen from real queries |
| Stored functions | `book_trek`, `cancel_booking`, `record_checkin`, `detect_overdue_trekkers`, `dispatch_team`, `set_incident_status`, `nearest_rescue_teams` | Business rules in one transaction |
| Custom SQLSTATEs (`TG001`…) | functions | API maps them to HTTP 404/409/422 |
| Triggers | `06_triggers.sql` | Live status row, overdue auto-clear, alerts, audit log, `pg_notify` |
| Views (`security_invoker`) | `v_active_trekkers`, `v_incident_board` | RLS still applies through the view |
| Window functions, LATERAL, recursive CTE | views + DB Lab | Schedules, rankings, next batch, route walk |
| Materialized views + `REFRESH CONCURRENTLY` | `mv_trek_safety`, `mv_platform_stats` | Cheap dashboards |
| pgcrypto bcrypt | `register_user`, `authenticate_user` | Passwords never leave the database |
| earthdistance | `nearest_rescue_teams` | SQL cross-check of MongoDB `$geoNear` |
| LISTEN/NOTIFY | triggers → API | Real-time alerts |

## 6. Security
| Layer | Mechanism |
|---|---|
| Authentication | bcrypt hashes created and verified inside PostgreSQL (`pgcrypto`), JWT for the API |
| Least privilege | API connects as `trailguard_app`; DB Lab as `trailguard_readonly` (read-only, 5 s timeout) |
| Column privileges | `trailguard_app` cannot read or write `users.password_hash` |
| Row-level security | Trekkers see only their own bookings/medical data; guides only their batches; staff everything |
| Audit | JSONB audit trigger on 7 tables (password hashes stripped); `audit_log` is append-only for the app |
| Input safety | Parameterised queries everywhere; Pydantic validation; one-statement read-only playground |

## 7. Intelligence: the risk engine
An explainable score from 0 to 100, recomputed every 10 seconds for every
trekker on the trail. Rules and data sources: [RISK_ENGINE.md](RISK_ENGINE.md).
Overdue detection is a single set-based SQL statement; ascent and storm-zone
checks are MongoDB aggregations; the scoring itself is a pure Python function
with unit tests.

## 8. Concurrency and performance work
| Problem found | Cause | Fix |
|---|---|---|
| Two users booking the last seat | Read-check-write race | `SELECT … FOR UPDATE` in `book_trek` (demo: `backend/scripts/race_demo.py`) |
| `DeadlockDetected` between risk engine and simulator | Both updated `trekker_status` rows in different orders | Both lock rows in `booking_id` order |
| Login took ~8 s | Planner evaluated `crypt()` on every row before filtering by e-mail | Look up by e-mail first, then one bcrypt check (8 s → 0.06 s) |
| Unbounded growth of check-ins | Single large table | Monthly range partitions, pruning verified with EXPLAIN |
| Telemetry volume | Millions of points | MongoDB time-series collections with 30-day TTL |

## 9. Testing
| Suite | Command | Covers |
|---|---|---|
| SQL smoke test (rolls back) | `psql -d trailguard -f database/postgres/tests/smoke_test.sql` | 8 groups: passwords, booking rules, EXCLUDE, generated column, overdue, dispatch, audit, RLS |
| API + engine tests | `cd backend && .venv/bin/python -m pytest -q` | 29 tests: every role's flows, risk rules, geometry, simulator, LISTEN/NOTIFY, DB Lab |
| Race demo | `backend/.venv/bin/python backend/scripts/race_demo.py` | Lost update vs. row locking |

## 10. Results
- 7 real treks, 9 rescue teams, ~150 users, 6 months of history (~8,000 check-ins, ~80 incidents), 36 live trekkers.
- Average time from incident to team dispatch in the data: ~8.6 minutes.
- Safety grades computed from incidents per 100 trekkers (Hampta Pass worst, grade C).
- SpO2 falls from ~97% below 1,000 m to ~86% above 4,000 m in the vitals data.

## 11. Limitations and future work
- GPS and vitals are simulated; a mobile app or wearable integration would replace the simulator through the same ingest endpoint.
- Coordinates are approximate and not for navigation.
- Next steps: SMS/WhatsApp notifications to emergency contacts, offline check-ins synced later, PostGIS for true route geometry, weather API ingestion into `weather_snapshots`.

## 12. How to run
See the [README](../README.md): `./scripts/reset_all.sh`, then start the API and the website.
