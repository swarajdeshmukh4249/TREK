# Viva Preparation: Likely Questions and Answers

### Design
**Q: Why two databases instead of one?**
Bookings, incidents and rescue assignments need ACID transactions, foreign keys
and row locks, so they live in PostgreSQL. GPS pings and vitals are append-only,
very high volume and geospatial; trail reports have varying fields. MongoDB's
time-series collections, TTL, 2dsphere indexes and flexible documents fit them
better. PostgreSQL owns all ids; MongoDB documents reference them.

**Q: Could you have used only PostgreSQL?**
Yes, with PostGIS, JSONB and TimescaleDB-style partitioning. We chose MongoDB to
show the trade-off and because its time-series + geo features need no extra
extensions. The DB Lab shows the same "nearest team" query in both (`$geoNear`
and `earthdistance`), and they agree.

**Q: How do you keep the two databases consistent?**
PostgreSQL is the source of truth. MongoDB only stores data that refers to
PostgreSQL ids and is never needed to keep a booking or incident correct. Team
availability lives in PostgreSQL and is mirrored to MongoDB after each dispatch.

**Q: What normal form is your schema in? Show a violation you avoided.**
3NF, and BCNF for single-key tables. Example: region name/state would repeat in
every trek row (transitive dependency trek_id → region_id → state), so it is in
`regions`. See `docs/NORMALIZATION.md`.

**Q: Where did you denormalise on purpose?**
`trek_batches.seats_booked` (fast "seats left"): only changed inside the
`book_trek`/`cancel_booking` transactions and guarded by `CHECK (seats_booked <= capacity)`.
`trekker_status.risk_band` is a generated column, so it cannot drift.

### Constraints and integrity
**Q: How do you stop a guide being booked on two treks at once?**
`EXCLUDE USING gist (guide_id WITH =, tstzrange(start_time, end_time) WITH &&) WHERE status <> 'cancelled'`.
It needs the `btree_gist` extension to mix `=` and `&&`.

**Q: How do you prevent duplicate open incidents?**
A partial unique index on `incidents(booking_id, type) WHERE status NOT IN ('resolved','false_alarm')`,
and `INSERT … ON CONFLICT DO NOTHING` in `open_incident`.

**Q: Why is `checkins` partitioned, and what changes because of it?**
It grows forever and is usually queried by time. Monthly range partitions allow
partition pruning (see the DB Lab plan). Every PK/UNIQUE must include the
partition key, so the PK is `(checkin_id, checked_in_at)`.

### Transactions and concurrency
**Q: Two people click "book" on the last seat at the same time. What happens?**
`book_trek` runs `SELECT … FROM trek_batches … FOR UPDATE`. The second
transaction blocks until the first commits, then sees the batch is full and
raises `TG003`. Run `backend/scripts/race_demo.py` to watch the naive version
oversell and ours not.

**Q: Which isolation level do you use?**
READ COMMITTED (PostgreSQL's default) plus explicit row locks where needed.
SERIALIZABLE would also prevent the race, but it aborts transactions with
serialization failures that must be retried; a targeted `FOR UPDATE` is simpler and cheaper here.

**Q: Did you ever hit a deadlock?**
Yes. The risk engine and the simulator updated the same `trekker_status` rows
in different orders, so PostgreSQL detected a deadlock and aborted one. The fix
was a consistent lock order (`ORDER BY booking_id` in both). `dispatch_team`
also locks team → incident in a fixed order for the same reason.

### Query processing
**Q: Show an index and prove it is used.**
DB Lab → "Partial index for the open-incident board" (bitmap index scan on
`idx_incidents_open`) and "Partition pruning" (only one partition scanned).

**Q: Why did the planner choose a sequential scan in one of your plans?**
The incidents table is small (~80 rows), so a sequential scan is cheaper than
an index scan. The cost-based optimizer is right; the index matters as the
table grows. The demo disables seq scans for that transaction to show the alternative plan.

**Q: Tell us about a performance bug you fixed.**
Login took 8 s. `authenticate_user` had `WHERE lower(email)=… AND password_hash = crypt(…)`;
the planner scanned all users and ran the deliberately slow bcrypt on each row.
Rewritten to fetch by e-mail (unique expression index) and run bcrypt once: 0.06 s.

**Q: Recursive CTE: where and why?**
Checkpoints form a linked list (`prev_checkpoint_id`). The recursive CTE walks
the route and accumulates total climb (DB Lab).

**Q: Window functions?**
`v_checkpoint_schedule`: running `SUM` for cumulative minutes, `LAG` for climb.
Analytics: `RANK() OVER (PARTITION BY trek ORDER BY time_to_summit)`.

**Q: What does LATERAL do in your catalogue view?**
For each trek it runs a correlated subquery returning the single next open
batch (top-1 per group) and can reference the outer row.

### Security
**Q: Can the web app read password hashes?**
No. `trailguard_app` has column-level SELECT on `users` that excludes
`password_hash`. Accounts are created and checked by `SECURITY DEFINER`
functions using pgcrypto bcrypt.

**Q: How does row-level security know who the user is?**
Each API request runs in one transaction that first executes
`set_config('app.user_id', …, true)` and `set_config('app.role', …, true)`.
Policies call `app_user_id()` / `app_role()`. Views use `security_invoker = true`
so RLS still applies through them.

**Q: Isn't the DB Lab's SQL box an SQL-injection hole?**
It is an intentional SQL console, but it runs as `trailguard_readonly`:
SELECT-only grants, no medical/contact tables, `default_transaction_read_only = on`,
5 s `statement_timeout`, one statement at a time, admin login required.
Try `UPDATE` or reading `medical_info` and the database refuses.

### MongoDB
**Q: Isn't MongoDB "schemaless"?**
Our collections use `$jsonSchema` validators (DB Lab shows a bad document being
rejected). Time-series collections define `timeField`/`metaField`.

**Q: Which MongoDB indexes do you have?**
`2dsphere` on pings, trail reports, team locations and zone polygons;
compound `{meta.booking_id, ts}`; a weighted text index on trail reports; a TTL
index on weather snapshots; unique indexes on `team_id` / `zone_id`.

**Q: How is "trekkers inside a storm" computed?**
Aggregation over the last 15 minutes of pings: `$sort` by time, `$group` with
`$first` to get each trekker's latest position, then `$match` with `$geoWithin` on the zone polygon.

### Real-time and intelligence
**Q: How do alerts reach the browser instantly?**
Triggers call `pg_notify('tg_events', json)`. One async connection in the API
LISTENs and fans events out to browsers over Server-Sent Events, so there is a
single DB connection however many dashboards are open.

**Q: Is the risk engine machine learning?**
No, deliberately: explainable rules (overdue, off route, SpO2, vulnerability,
ascent rate, storm zone, signal loss, SOS). Every point comes with a reason a
rescuer can act on. It is a pure function with unit tests.
