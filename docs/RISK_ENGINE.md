# Risk Engine, Simulator and Real-time Alerts

## Data flow
```mermaid
flowchart LR
    D[Phone / wearable<br/>or simulator] -->|GPS + vitals| API[FastAPI ingest]
    API -->|raw readings| M[(MongoDB<br/>time-series)]
    API -->|latest values| P[(PostgreSQL<br/>trekker_status)]
    E[Risk engine<br/>every 10 s] -->|route, schedule, medical flags| P
    E -->|ascent 24h, $geoWithin zones| M
    E -->|score + reasons| P
    E -->|history| M
    E -->|open incident| P
    P -->|trigger: pg_notify| L[LISTEN broadcaster]
    L -->|Server-Sent Events| UI[Control room / guide / trekker]
```

## Score (0–100)
Implemented as a pure function in `backend/app/services/risk_rules.py`.

| Signal | Points | Opens an incident |
|---|---|---|
| Overdue at next checkpoint (ETA + 30 min) | +40 | `overdue` (by SQL `detect_overdue_trekkers`) |
| Off route > 300 m / > 800 m | +25 / +40 | `off_route` above 800 m |
| SpO2 < 88% / < 85% | +20 / +45 | `medical` (critical) below 85% |
| Asthma/heart condition and SpO2 < 90% | +10 | |
| Climbed > 500 m in 24 h while above 3,000 m | +15 | |
| Inside weather zone (warning / critical) | +20 / +35 | `weather` |
| No GPS ping for 30 min | +30 | `signal_lost` |
| Open SOS | score ≥ 90 | `sos` (opened by the trekker) |

Bands: **green** 0–30, **amber** 31–60, **red** > 60. A red trekker with no
specific incident gets one for their strongest signal. Duplicates are
impossible: a partial unique index allows one open incident per type per booking.

## Where each signal comes from
| Signal | Source |
|---|---|
| Next checkpoint and its expected time | PostgreSQL `v_checkpoint_schedule` (running SUM window function) |
| Distance from route | Python point-to-segment geometry over the checkpoint polyline |
| Ascent in 24 h | MongoDB `$group` / `$min` over `location_pings` |
| Weather zone | MongoDB `$geoWithin` on each trekker's latest ping |
| SpO2, last ping, medical flags | PostgreSQL `v_active_trekkers` |

## Real-time
Triggers on `incidents`, `alerts`, `incident_assignments`, `checkins` and
`trekker_status` call `pg_notify('tg_events', …)`. A single async connection
LISTENs and fans events out to every browser over Server-Sent Events
(`GET /api/events/stream?token=…`). Trekkers and guides only receive events
for bookings that row-level security lets them see.

## Simulator and demo controls
The simulator walks every on-trail trekker along their real route at their
own pace, streams GPS + vitals through the same ingest code a phone would use,
and checks them in automatically at each checkpoint. The control room can
inject scenarios with `POST /api/sim/scenario`:

| Scenario | What happens |
|---|---|
| `off_route` | Trekker drifts ~1 km sideways in a minute → amber, then `off_route` incident |
| `low_spo2` | SpO2 falls ~1 point every 3 s → `medical` incident below 85% |
| `signal_lost` | Pings stop → `signal_lost` after `TG_SIGNAL_LOST_MIN` (set 2 for demos) |
| `stopped` | Trekker stops moving (injury) → becomes overdue at the next checkpoint |
| `sos` | Opens an SOS incident, then `stopped` |
| `normal` | Back to normal walking |

Configuration (`backend/.env`): `TG_RUN_ENGINE`, `TG_RUN_SIMULATOR`,
`TG_ENGINE_INTERVAL_S`, `TG_SIMULATOR_INTERVAL_S`, `TG_OVERDUE_BUFFER_MIN`,
`TG_SIGNAL_LOST_MIN`, `TG_OFF_ROUTE_WARN_M`, `TG_OFF_ROUTE_ALERT_M`.
