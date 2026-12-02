# TrailGuard — Intelligent Trekker Safety Management Platform

TrailGuard is a trekking safety platform built on **PostgreSQL** and **MongoDB**.
Trekkers register their medical details and emergency contacts and check in at
each checkpoint. Their location and vitals are tracked live, and a risk engine
flags anyone who is overdue, off route, low on oxygen or inside a weather danger
zone. The control room then dispatches the nearest rescue team.

> DBMS course project.

## Documentation
| Document | What's in it |
|---|---|
| [`docs/REPORT.md`](docs/REPORT.md) | Full project report: architecture, design, features, security, testing, results |
| [`docs/ER_DIAGRAM.md`](docs/ER_DIAGRAM.md) · [`docs/NORMALIZATION.md`](docs/NORMALIZATION.md) | ER diagram and normalisation (FDs, 3NF/BCNF decisions) |
| [`docs/MONGODB_DESIGN.md`](docs/MONGODB_DESIGN.md) | Collections, validators, indexes, example queries |
| [`docs/RISK_ENGINE.md`](docs/RISK_ENGINE.md) | Risk rules, data flow, real-time alerts, demo scenarios |
| [`docs/API.md`](docs/API.md) | Every endpoint and the error format |
| [`docs/VIVA.md`](docs/VIVA.md) | Likely viva questions with answers |
| [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) | A 5-minute live demo, step by step |
| [`docs/PLAN.md`](docs/PLAN.md) | Original plan and build parts |

## Why two databases?

| PostgreSQL (ACID, relational) | MongoDB (high-volume, flexible, geospatial) |
|---|---|
| Users, trekker & medical profiles, emergency contacts | Live GPS pings (time-series collection, TTL) |
| Treks, checkpoints, batches, bookings | Vitals: heart rate, SpO2, altitude |
| Check-ins (partitioned by month) | Trail condition reports (varying fields) |
| Incidents, rescue teams, assignments, alerts | Incident timelines, rescue team live locations |
| Audit log, row-level security | `$geoNear` / `$geoWithin` queries, aggregation pipelines |

Bookings and rescue assignments must never be half-written, so they live in
PostgreSQL. Telemetry is append-only, very high volume and geospatial, so it
lives in MongoDB. Both stores share `user_id`, `booking_id` and `incident_id`.

## Repository layout

```
database/postgres/   SQL: schema, functions, triggers, views, security (run in order)
database/mongo/      MongoDB: 01 collections + validators, 02 indexes, 03 the queries the app runs
backend/             FastAPI service (API, risk engine, simulator)
frontend/            React + Vite web app
docs/                Plan, ER diagram, normalization, report material
scripts/             Setup / reset helpers
```

## Build progress

- [x] Part 1 — Repository scaffold + PostgreSQL schema
- [x] Part 2 — SQL logic: functions, triggers, views, security
- [x] Part 3 — MongoDB setup + seed data
- [x] Part 4 — Backend API
- [x] Part 5 — Risk engine, simulator, real-time alerts
- [x] Part 6 — Frontend
- [x] Part 7 — Docs, DB Lab, report

## Quick start

Requirements: PostgreSQL 15+, MongoDB 7+, Python 3.12, Node 20+, [uv](https://docs.astral.sh/uv/).

```bash
uv venv --python 3.12 backend/.venv
VIRTUAL_ENV=backend/.venv uv pip install -r backend/requirements.txt
./scripts/reset_all.sh     # rebuilds PostgreSQL + MongoDB and loads demo data (~15 s)
```

Demo logins (password `Trail@123`): `admin@trailguard.test`, `guide@trailguard.test`,
`rescue@trailguard.test`, `trekker@trailguard.test`.

The seed creates 7 real treks, 9 rescue teams, ~150 users, 6 months of history
(~8,000 check-ins, ~80 incidents), 4 batches on the trail right now, upcoming
batches, 60 trail reports and ~20,000 GPS/vitals readings. MongoDB design:
[`docs/MONGODB_DESIGN.md`](docs/MONGODB_DESIGN.md).

## Running the website

Two terminals:

```bash
# 1. API (FastAPI) on http://localhost:8000
cd backend
.venv/bin/uvicorn app.main:app --port 8000 --timeout-graceful-shutdown 3

# 2. Website (React + Vite) on http://localhost:5173
cd frontend
npm install          # first time only
npm run dev
```

If those ports are taken, pick others, e.g.
`uvicorn ... --port 8010` and `TG_API_URL=http://127.0.0.1:8010 npx vite --port 5180`.
(`--timeout-graceful-shutdown 3` makes restarts quick even while browsers hold
the live-event stream open.)

Open the site and use the demo buttons on the login page:

| Role | Login | Start at |
|---|---|---|
| Trekker | `trekker@trailguard.test` | My trek: live map, check-in, SOS |
| Guide | `guide@trailguard.test` | My batches: live roster |
| Rescuer | `rescue@trailguard.test` | Missions |
| Admin | `admin@trailguard.test` | Control room, incidents, analytics |

Password for all: `Trail@123`. API docs: http://localhost:8000/docs ·
endpoint list: [`docs/API.md`](docs/API.md).

Starting the API also starts the **simulator** (moves the 36 demo trekkers),
the **risk engine** (scores everyone every 10 s and opens incidents) and the
**real-time stream** (PostgreSQL LISTEN/NOTIFY → Server-Sent Events). The live
batches are created relative to the time you seed, so run
`./scripts/reset_all.sh` shortly before a demo. Details:
[`docs/RISK_ENGINE.md`](docs/RISK_ENGINE.md).

## DB Lab and the concurrency demo

- **DB Lab** (log in as admin → *DB Lab*): 23 showcase queries (recursive CTE,
  window functions, LATERAL, ROLLUP, INTERSECT, partition pruning, partial
  index, EXCLUDE constraint, earthdistance, materialized view, JSONB, RLS,
  `$geoNear`, `$geoWithin`, `$bucket`, text search, `$jsonSchema`) with results,
  timings and execution plans, plus a read-only SQL playground.
- **Race condition demo**: two trekkers book the last seat at the same instant,
  first with naive code (oversells) and then with `book_trek()` (`FOR UPDATE`):

```bash
backend/.venv/bin/python backend/scripts/race_demo.py
```

## Testing the database

```bash
psql -d trailguard -v ON_ERROR_STOP=1 -f database/postgres/tests/smoke_test.sql
```

The smoke test runs in one transaction and rolls back. It checks password
hashing, booking rules (no profile, double booking, full batch, cancel and
rebook), the guide double-booking EXCLUDE constraint, the generated risk band,
overdue detection, SOS/dispatch/resolve, the audit log, column privileges and
row-level security.

API tests (rebuild the demo data first, then exercise every role's flows):

```bash
cd backend
VIRTUAL_ENV=.venv uv pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
```
