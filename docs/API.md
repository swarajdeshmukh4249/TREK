# TrailGuard API

Base URL `http://localhost:8000`. Interactive docs (Swagger): `/docs`.
Authenticated endpoints need `Authorization: Bearer <token>` from `/api/auth/login`.

## How requests reach the database
1. FastAPI checks the JWT and the user's role.
2. The request opens one PostgreSQL transaction as the low-privilege
   `trailguard_app` role and sets `app.user_id` / `app.role`.
3. Row-level-security policies use those settings, so a trekker physically
   cannot read another trekker's bookings or medical data.
4. Business rules (booking, check-ins, dispatch) run as stored functions.
   Their custom error codes (`TG001`…) are mapped to clean HTTP errors.

| Area | Method & path | Who |
|---|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` | anyone / logged in |
| Public | `GET /api/stats`, `GET /api/regions`, `GET /api/treks`, `GET /api/treks/{slug}` | anyone |
| Profile | `GET/PUT /api/me/profile`, `POST /api/me/contacts`, `POST /api/me/contacts/{id}/primary`, `DELETE /api/me/contacts/{id}` | trekker |
| Trips | `GET /api/me/bookings`, `GET /api/me/active`, `POST /api/bookings`, `POST /api/bookings/{id}/cancel` | trekker |
| On trail | `POST /api/bookings/{id}/checkins`, `POST /api/bookings/{id}/sos` | trekker, their guide |
| Tracking | `POST /api/bookings/{id}/telemetry` | trekker (device) |
| Guide | `GET /api/guide/batches`, `GET /api/guide/batches/{id}` | guide |
| Reports | `GET /api/reports?trek_id&q&condition`, `POST /api/reports`, `POST /api/reports/{id}/upvote` | anyone / logged in |
| Control room | `GET /api/control/live`, `GET /api/control/alerts`, `POST /api/control/alerts/{id}/ack`, `POST /api/control/alerts/ack-all`, `GET /api/teams` | admin, rescuer |
| Weather | `GET /api/weather-zones`, `POST /api/weather-zones`, `POST /api/weather-zones/{id}/end` | logged in / admin |
| Incidents | `GET /api/incidents?status=open\|closed\|all`, `GET /api/incidents/{id}`, `POST /api/incidents` | admin, rescuer / admin |
| Response | `POST /api/incidents/{id}/dispatch`, `POST /api/incidents/{id}/status`, `POST /api/incidents/{id}/notes` | admin / assigned team |
| Rescuer | `GET /api/rescue/missions` | rescuer |
| Analytics | `GET /api/analytics/overview` | admin |
| Health | `GET /api/health` | anyone |

## Error format
```json
{ "detail": "This batch is full", "code": "TG003" }
```
| Status | Meaning |
|---|---|
| 401 | Not logged in / expired token |
| 403 | Logged in, but this role can't do that |
| 404 | Not found, **or hidden from you by row-level security** |
| 409 | Conflicts with the current state (full batch, already booked, team busy…) |
| 422 | Invalid input or missing safety profile |
