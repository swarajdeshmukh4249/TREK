# 5-Minute Demo Script

**Before you start (2 min):** `./scripts/reset_all.sh`, start the API and the
website (README), open the site, and log in as **Admin** in one window and
**Trekker** in a private window.

| Time | Do | Say |
|---|---|---|
| 0:00 | Landing page: scroll through the phone story | "Trek safety today is WhatsApp and paper. TrailGuard adds a digital safety layer." |
| 0:40 | Explore → Kedarkantha: route map, elevation, safety grade, batches | "Safety grade = incidents per 100 trekkers, from a materialized view." |
| 1:10 | Trekker window → My trek: live map, vitals, **check in** | "A check-in is a stored function; a trigger updates live status and clears overdue alerts." |
| 1:40 | Trekker: **hold SOS** | Admin window shows the toast instantly: "pg_notify → LISTEN → Server-Sent Events." |
| 2:10 | Admin: open the SOS → **Dispatch** nearest team | "Nearest team via MongoDB `$geoNear`, cross-checked by SQL earthdistance; dispatch locks team then incident." |
| 2:40 | Admin: pick a Kedarkantha trekker → **Oxygen drops** | Wait ~40 s: score climbs, medical incident opens automatically. "Explainable risk engine." |
| 3:20 | Admin: **Draw weather zone** around a trail | "`$geoWithin` finds everyone inside instantly." |
| 3:50 | DB Lab: Recursive CTE, Partition pruning (plan), Permission denied | "Read-only role; even the website can't read medical data from here." |
| 4:30 | Terminal: `backend/.venv/bin/python backend/scripts/race_demo.py` | "Naive code oversells the last seat; `FOR UPDATE` doesn't." |
| 5:00 | Analytics | "PostgreSQL window functions + MongoDB `$bucket`: SpO2 falls with altitude." |
