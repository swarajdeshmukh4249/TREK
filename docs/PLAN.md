# TrailGuard — Project Plan

## Problem
Trek organisers in the Sahyadris and Himalayas still track groups with WhatsApp
and paper registers. A missing or injured trekker is often noticed hours late,
and rescuers don't know where to look.

## Solution
A web platform that adds a digital safety layer to every trek:
registration with medical profile and emergency contacts, checkpoint check-ins,
live GPS and vitals tracking, an explainable risk engine, and a control room
that dispatches the nearest rescue team.

## Users
| Role | Capabilities |
|---|---|
| Trekker | Browse/book treks, medical profile, emergency contacts, check in, SOS, live status |
| Guide | Manage batches, roster with medical flags, mark check-ins, trail reports |
| Rescuer | Receive assigned incidents, update status, log timeline |
| Admin (control room) | Live map, alerts, incidents, dispatch, weather zones, analytics, DB Lab |

## Risk engine (score 0–100)
See [`RISK_ENGINE.md`](RISK_ENGINE.md) for the full rule table, data flow and demo scenarios.

## Build parts
1. Repository scaffold + PostgreSQL schema
2. SQL logic: functions, triggers, views, security
3. MongoDB setup + seed data
4. Backend API (FastAPI)
5. Risk engine, simulator, real-time alerts (LISTEN/NOTIFY + SSE)
6. Frontend (React + Vite + Leaflet)
7. Docs, DB Lab, report

## Git workflow
- `main` always works.
- One branch per part: `feature/part-N-<name>`, merged into `main` with `--no-ff`
  so each part stays visible in history.
- Conventional commit messages (`feat:`, `fix:`, `docs:`, `chore:`).
