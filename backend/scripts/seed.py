"""Seed TrailGuard with realistic demo data in PostgreSQL and MongoDB.

Run from the repo root (after scripts/setup_db.sh and the Mongo init script):
    backend/.venv/bin/python backend/scripts/seed.py

Creates:
  * 6 regions, 7 real treks with checkpoints, 9 rescue teams
  * demo accounts (password Trail@123):
      admin@trailguard.test  guide@trailguard.test
      rescue@trailguard.test trekker@trailguard.test
  * ~150 users, 6 months of completed batches with check-ins and incidents
  * 4 batches on the trail RIGHT NOW (for the live map / simulator)
  * upcoming batches for the next 2 months
  * MongoDB: team locations, weather zones, trail reports, incident
    timelines, and recent GPS/vitals history
Deterministic: same random seed -> same data every run.
"""
from __future__ import annotations

import math
import os
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
from pymongo import MongoClient

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed_data import (ALLERGIES, CERTIFICATIONS, CITIES, CONDITIONS, FIRST_NAMES, LAST_NAMES,  # noqa: E402
                       REGIONS, RELATIONS, RESCUE_TEAMS, TRAIL_REPORTS, TREKS)

PG_DSN = os.getenv("TG_SEED_PG_DSN", "dbname=trailguard")
MONGO_URI = os.getenv("TG_SEED_MONGO_URI", "mongodb://localhost:27017")
MONGO_DB = os.getenv("TG_SEED_MONGO_DB", "trailguard")
DEMO_PASSWORD = "Trail@123"

rng = random.Random(42)
NOW = datetime.now(timezone.utc).replace(microsecond=0)
HISTORY_START = NOW - timedelta(days=180)


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def haversine_km(lat1, lng1, lat2, lng2) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def expected_spo2(altitude_m: float) -> int:
    """Rough healthy SpO2 at altitude: ~98% at sea level, ~88% at 4,000 m."""
    return max(80, min(99, round(98 - max(0, altitude_m - 1500) / 250)))


def phone() -> str:
    return rng.choice("6789") + "".join(rng.choice("0123456789") for _ in range(9))


def person_name() -> str:
    return f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"


class GuideCalendar:
    """Tracks guide schedules so we never violate the EXCLUDE constraint."""

    def __init__(self):
        self.busy: dict[int, list[tuple[datetime, datetime]]] = {}

    def free(self, guide_id: int, start: datetime, end: datetime) -> bool:
        return all(end <= s or start >= e for s, e in self.busy.get(guide_id, []))

    def book(self, guide_id: int, start: datetime, end: datetime) -> None:
        self.busy.setdefault(guide_id, []).append((start, end))


# ---------------------------------------------------------------------------
# PostgreSQL seeding
# ---------------------------------------------------------------------------
def create_user(cur, name, email, role, user_phone=None) -> int:
    cur.execute("SELECT register_user(%s, %s, %s, %s, %s)",
                (name, email, user_phone or phone(), DEMO_PASSWORD, role))
    return cur.fetchone()[0]


def seed_reference(cur):
    region_ids = []
    for name, state in REGIONS:
        cur.execute("INSERT INTO regions (name, state) VALUES (%s, %s) RETURNING region_id", (name, state))
        region_ids.append(cur.fetchone()[0])

    treks = []
    for (name, slug, ridx, diff, alt, km, days, season, desc, cps) in TREKS:
        cur.execute(
            """INSERT INTO treks (name, slug, region_id, difficulty, max_altitude_m, distance_km,
                                  duration_days, best_season, description)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING trek_id""",
            (name, slug, region_ids[ridx], diff, alt, km, days, season, desc))
        trek_id = cur.fetchone()[0]
        prev, checkpoints, cumulative = None, [], 0
        for seq, (cp_name, lat, lng, cp_alt, minutes, summit) in enumerate(cps, start=1):
            cur.execute(
                """INSERT INTO checkpoints (trek_id, prev_checkpoint_id, seq_no, name, lat, lng,
                                            altitude_m, expected_minutes_from_prev, is_summit)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING checkpoint_id""",
                (trek_id, prev, seq, cp_name, lat, lng, cp_alt, minutes, summit))
            prev = cur.fetchone()[0]
            cumulative += minutes
            checkpoints.append({"id": prev, "seq": seq, "name": cp_name, "lat": lat, "lng": lng,
                                "alt": cp_alt, "cum": cumulative})
        treks.append({"id": trek_id, "slug": slug, "name": name, "days": days, "alt": alt,
                      "region": ridx, "cps": checkpoints,
                      "price": {1: 1499, 2: 2499, 4: 8999, 5: 11999}.get(days, 1999)})

    teams = []
    for name, ridx, base, lat, lng, members, spec in RESCUE_TEAMS:
        cur.execute(
            """INSERT INTO rescue_teams (name, region_id, base_name, base_lat, base_lng, contact_phone,
                                         members_count, specialization)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING team_id""",
            (name, region_ids[ridx], base, lat, lng, phone(), members, spec))
        teams.append({"id": cur.fetchone()[0], "name": name, "lat": lat, "lng": lng, "region": ridx})
    return treks, teams


def seed_people(cur, teams):
    admin = create_user(cur, "Control Room Admin", "admin@trailguard.test", "admin", "9800000001")

    guides = []
    guide_specs = [  # (region indexes the guide covers)
        [0], [0, 1], [1, 2], [2, 0], [3], [3], [4], [5],
    ]
    for i, regions in enumerate(guide_specs):
        email = "guide@trailguard.test" if i == 0 else f"guide{i + 1}@trailguard.test"
        name = "Rohan Patil" if i == 0 else person_name()
        uid = create_user(cur, name, email, "guide")
        cur.execute(
            """INSERT INTO guides (user_id, license_no, years_experience, certifications, rating)
               VALUES (%s,%s,%s,%s,%s)""",
            (uid, f"TG-GL-{2019 + i % 5}-{1000 + i}", rng.randint(3, 18),
             rng.sample(CERTIFICATIONS, rng.randint(2, 4)), round(rng.uniform(4.1, 5.0), 1)))
        guides.append({"id": uid, "name": name, "regions": regions})

    rescuers = []
    for i, team in enumerate(teams):
        email = "rescue@trailguard.test" if i == 0 else f"rescue{i + 1}@trailguard.test"
        uid = create_user(cur, person_name(), email, "rescuer")
        cur.execute("INSERT INTO rescuers (user_id, team_id) VALUES (%s,%s)", (uid, team["id"]))
        rescuers.append(uid)

    trekkers = []
    for i in range(140):
        name = "Madhuri Karnik" if i == 0 else person_name()
        email = "trekker@trailguard.test" if i == 0 else \
            f"{name.lower().replace(' ', '.')}{i}@trailguard.test"
        uid = create_user(cur, name, email, "trekker")
        dob = NOW.date() - timedelta(days=rng.randint(18 * 365, 55 * 365))
        cur.execute(
            """INSERT INTO trekker_profiles (user_id, date_of_birth, gender, blood_group,
                                             experience_level, city)
               VALUES (%s,%s,%s,%s,%s,%s)""",
            (uid, dob, rng.choice(["male", "female", "male", "female", "other"]),
             rng.choice(["O+", "O+", "B+", "B+", "A+", "A+", "AB+", "O-", "A-", "B-"]),
             rng.choice(["beginner", "beginner", "intermediate", "intermediate", "advanced"]),
             rng.choice(CITIES)))
        asthma = rng.random() < 0.12
        heart = rng.random() < 0.04
        conditions = (["asthma"] if asthma else []) + \
            (rng.sample(CONDITIONS[1:], 1) if rng.random() < 0.15 else [])
        cur.execute(
            """INSERT INTO medical_info (user_id, conditions, allergies, medications, has_asthma,
                                         has_heart_condition, resting_spo2)
               VALUES (%s,%s,%s,%s,%s,%s,%s)""",
            (uid, conditions, rng.sample(ALLERGIES, 1) if rng.random() < 0.2 else [],
             "Inhaler (salbutamol)" if asthma else None, asthma, heart, rng.randint(95, 99)))
        for _ in range(rng.choice([1, 1, 2])):
            cur.execute(
                """INSERT INTO emergency_contacts (user_id, name, relation, phone)
                   VALUES (%s,%s,%s,%s)""",
                (uid, f"{rng.choice(FIRST_NAMES)} {name.split()[1]}", rng.choice(RELATIONS), phone()))
        trekkers.append(uid)
    return admin, guides, rescuers, trekkers


def pick_guide(guides, calendar, trek, start, end):
    candidates = [g for g in guides if trek["region"] in g["regions"]]
    rng.shuffle(candidates)
    for g in candidates:
        if calendar.free(g["id"], start, end):
            calendar.book(g["id"], start, end)
            return g
    return None


def insert_batch(cur, trek, guide, start, end, capacity, status):
    cur.execute(
        """INSERT INTO trek_batches (trek_id, guide_id, start_time, end_time, capacity, price_inr, status)
           VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING batch_id""",
        (trek["id"], guide["id"], start, end, capacity, trek["price"], status))
    return cur.fetchone()[0]


def insert_booking(cur, batch_id, trekker_id, booked_at, status="confirmed"):
    cur.execute(
        """INSERT INTO bookings (batch_id, trekker_id, status, booked_at, cancelled_at)
           VALUES (%s,%s,%s,%s,%s) RETURNING booking_id""",
        (batch_id, trekker_id, status, booked_at,
         booked_at + timedelta(days=1) if status == "cancelled" else None))
    return cur.fetchone()[0]


def sync_seats(cur):
    cur.execute("""
        UPDATE trek_batches tb SET seats_booked = sub.n
        FROM (SELECT batch_id, COUNT(*) FILTER (WHERE status <> 'cancelled') AS n
              FROM bookings GROUP BY batch_id) sub
        WHERE sub.batch_id = tb.batch_id""")


def nearest_team(teams, lat, lng):
    return min(((t, haversine_km(lat, lng, t["lat"], t["lng"])) for t in teams), key=lambda x: x[1])


def seed_history(cur, treks, guides, trekkers, teams, admin, calendar):
    """Completed batches over the last 6 months with check-ins and incidents."""
    incidents, telemetry_jobs = [], []
    type_weights = [("overdue", 35), ("medical", 20), ("off_route", 20), ("sos", 10),
                    ("weather", 10), ("signal_lost", 5)]
    for trek in treks:
        day = HISTORY_START + timedelta(days=rng.randint(0, 6))
        while day < NOW - timedelta(days=trek["days"] + 1):
            start = day.replace(hour=0, minute=30) + timedelta(hours=rng.choice([0, 0.5, 1]))  # 06:00–07:00 IST
            end = start + timedelta(days=trek["days"], hours=-12 if trek["days"] == 1 else 0)
            guide = pick_guide(guides, calendar, trek, start, end)
            if guide:
                capacity = rng.choice([12, 15, 18, 20])
                batch_id = insert_batch(cur, trek, guide, start, end, capacity, "completed")
                group = rng.sample(trekkers, rng.randint(capacity // 2, capacity))
                for trekker in group:
                    booked_at = start - timedelta(days=rng.randint(3, 30))
                    if rng.random() < 0.06:
                        insert_booking(cur, batch_id, trekker, booked_at, "cancelled")
                        continue
                    booking_id = insert_booking(cur, batch_id, trekker, booked_at, "completed")
                    pace = rng.uniform(0.85, 1.25)  # individual speed factor
                    incident_p = 0.03 + (0.05 if trek["alt"] > 3000 else 0)
                    incident_at_seq = rng.randint(2, len(trek["cps"])) if rng.random() < incident_p else None
                    times = []
                    for cp in trek["cps"]:
                        t = start + timedelta(minutes=cp["cum"] * pace + rng.uniform(-5, 10))
                        times.append(t)
                        cur.execute(
                            """INSERT INTO checkins (booking_id, checkpoint_id, checked_in_at, method, lat, lng)
                               VALUES (%s,%s,%s,%s,%s,%s)""",
                            (booking_id, cp["id"], t, rng.choice(["self", "self", "guide"]),
                             cp["lat"] + rng.uniform(-0.0004, 0.0004), cp["lng"] + rng.uniform(-0.0004, 0.0004)))
                        if incident_at_seq == cp["seq"]:
                            incidents.append((booking_id, trek, cp, t, trekker))
                            break  # evacuated / trek ended for this trekker
                    if start > NOW - timedelta(days=25):
                        telemetry_jobs.append((booking_id, batch_id, trekker, trek, times, start))
            day += timedelta(days=rng.randint(6, 10))

    # incidents with assignments and timelines
    timeline = []
    for booking_id, trek, cp, t, trekker in incidents:
        itype = rng.choices([w[0] for w in type_weights], [w[1] for w in type_weights])[0]
        if trek["alt"] > 3000 and rng.random() < 0.4:
            itype = "medical"
        severity = "critical" if itype in ("sos", "medical") else "warning"
        description = {
            "overdue": f"No check-in at {cp['name']} within the expected window.",
            "medical": f"SpO2 dropped to {rng.randint(78, 84)}% near {cp['name']} ({cp['alt']} m).",
            "off_route": f"GPS shows trekker {rng.randint(320, 900)} m away from the route near {cp['name']}.",
            "sos": f"SOS pressed near {cp['name']}. Suspected ankle injury.",
            "weather": f"Trekker inside an active storm zone near {cp['name']}.",
            "signal_lost": f"No GPS ping for 35 minutes after {cp['name']}.",
        }[itype]
        opened = t + timedelta(minutes=rng.randint(1, 20))
        false_alarm = itype in ("overdue", "signal_lost", "off_route") and rng.random() < 0.25
        status = "false_alarm" if false_alarm else "resolved"
        resolved = opened + timedelta(minutes=rng.randint(25, 60) if false_alarm else rng.randint(60, 300))
        lat, lng = cp["lat"] + rng.uniform(-0.003, 0.003), cp["lng"] + rng.uniform(-0.003, 0.003)
        cur.execute(
            """INSERT INTO incidents (booking_id, type, status, severity, risk_score_at_open, lat, lng,
                                      description, opened_at, resolved_at)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING incident_id""",
            (booking_id, itype, status, severity, rng.randint(62, 95), lat, lng, description, opened, resolved))
        incident_id = cur.fetchone()[0]
        events = [("opened", opened, {"type": "system"}, description),
                  ("alert_sent", opened + timedelta(seconds=5), {"type": "system"}, "Control room alerted"),
                  ("contact_notified", opened + timedelta(minutes=2), {"type": "system"},
                   "Primary emergency contact notified by SMS")]
        if not false_alarm:
            team, dist = nearest_team(teams, lat, lng)
            assigned = opened + timedelta(minutes=rng.randint(3, 15))
            # same rule as the API: 20 min to mobilise, drive at 30 km/h, walk the last 6 km at 4 km/h
            eta = round(20 + max(0, dist - 6) / 30 * 60 + min(dist, 6) / 4 * 60)
            cur.execute(
                """INSERT INTO incident_assignments (incident_id, team_id, assigned_by, assigned_at,
                                                     distance_km, eta_minutes)
                   VALUES (%s,%s,%s,%s,%s,%s)""",
                (incident_id, team["id"], admin, assigned, round(dist, 2), eta))
            on_scene = min(resolved - timedelta(minutes=10), assigned + timedelta(minutes=eta))
            events += [("dispatched", assigned, {"type": "user", "user_id": admin, "role": "admin"},
                        f"{team['name']} dispatched ({dist:.1f} km)"),
                       ("en_route", assigned + timedelta(minutes=8), {"type": "team", "team_id": team["id"]},
                        "Team left base"),
                       ("on_scene", max(on_scene, assigned + timedelta(minutes=9)),
                        {"type": "team", "team_id": team["id"]}, "Team reached the trekker"),
                       ("resolved", resolved, {"type": "team", "team_id": team["id"]},
                        "Trekker escorted to safety")]
        else:
            events.append(("false_alarm", resolved, {"type": "user", "user_id": admin, "role": "admin"},
                           "Trekker reached by phone, safe and moving."))
        timeline += [{"incident_id": incident_id, "ts": ts, "event": ev, "actor": actor, "note": note}
                     for ev, ts, actor, note in events]

    # old alerts are already handled
    cur.execute("""UPDATE alerts SET acknowledged_by = %s, acknowledged_at = created_at + interval '4 minutes'
                   WHERE created_at < %s""", (admin, NOW - timedelta(hours=6)))
    return timeline, telemetry_jobs


def seed_live(cur, treks, guides, trekkers, calendar):
    """Four batches on the trail right now, used by the live map and simulator."""
    by_slug = {t["slug"]: t for t in treks}
    plan = [  # slug, hours since start, total hours, group size, guide index
        ("kalsubai", 2.0, 10, 9, 0),
        ("triund", 2.5, 10, 8, 6),
        ("kedarkantha", 20, 96, 10, 4),
        ("hampta-pass", 30, 120, 8, 7),
    ]
    demo_trekker = trekkers[0]
    pool = [t for t in trekkers if t != demo_trekker]
    rng.shuffle(pool)
    live = []
    for slug, hours_in, total_h, size, gidx in plan:
        trek = by_slug[slug]
        guide = guides[gidx]
        start = NOW - timedelta(hours=hours_in)
        end = start + timedelta(hours=total_h)
        calendar.book(guide["id"], start, end)
        batch_id = insert_batch(cur, trek, guide, start, end, 15, "ongoing")
        members = ([demo_trekker] if slug == "kalsubai" else []) + [pool.pop() for _ in range(size)]
        elapsed = hours_in * 60
        for i, trekker in enumerate(members):
            booking_id = insert_booking(cur, batch_id, trekker, start - timedelta(days=rng.randint(5, 20)))
            # one trekker on the Kalsubai batch is lagging behind -> will turn overdue
            lagging = slug == "kalsubai" and i == len(members) - 1
            pace = 1.6 if lagging else rng.uniform(0.9, 1.1)
            done = [cp for cp in trek["cps"] if cp["cum"] * pace <= elapsed]
            for cp in done:
                cur.execute(
                    """INSERT INTO checkins (booking_id, checkpoint_id, checked_in_at, method, lat, lng)
                       VALUES (%s,%s,%s,'self',%s,%s)""",
                    (booking_id, cp["id"], start + timedelta(minutes=cp["cum"] * pace), cp["lat"], cp["lng"]))
            last = done[-1]
            nxt = next((cp for cp in trek["cps"] if cp["seq"] == last["seq"] + 1), None)
            if nxt:
                span = (nxt["cum"] - last["cum"]) * pace or 1
                frac = min(0.95, (elapsed - last["cum"] * pace) / span)
                lat, lng = lerp(last["lat"], nxt["lat"], frac), lerp(last["lng"], nxt["lng"], frac)
                alt = lerp(last["alt"], nxt["alt"], frac)
            else:
                lat, lng, alt = last["lat"], last["lng"], last["alt"]
            spo2 = expected_spo2(alt) + rng.randint(-1, 1)
            cur.execute(
                """UPDATE trekker_status
                      SET last_lat = %s, last_lng = %s, last_altitude_m = %s, last_spo2 = %s,
                          last_heart_rate = %s, last_ping_at = %s, risk_score = %s, risk_reasons = '{}'
                    WHERE booking_id = %s""",
                (round(lat, 6), round(lng, 6), round(alt), min(99, spo2), rng.randint(88, 125),
                 NOW, rng.randint(0, 15), booking_id))
            live.append({"booking_id": booking_id, "trekker_id": trekker, "batch_id": batch_id,
                         "trek_id": trek["id"], "pace": round(pace, 3), "lagging": lagging})
    return live


def seed_future(cur, treks, guides, trekkers, calendar):
    """Upcoming batches for the next 60 days, partly booked."""
    demo_trekker = trekkers[0]
    demo_booked = False
    for trek in treks:
        day = NOW + timedelta(days=rng.randint(3, 6))
        while day < NOW + timedelta(days=60):
            start = day.replace(hour=0, minute=30, second=0)
            end = start + timedelta(days=trek["days"], hours=-12 if trek["days"] == 1 else 0)
            guide = pick_guide(guides, calendar, trek, start, end)
            if guide:
                capacity = rng.choice([12, 15, 18, 20])
                batch_id = insert_batch(cur, trek, guide, start, end, capacity, "scheduled")
                group = rng.sample([t for t in trekkers if t != demo_trekker],
                                   rng.randint(0, capacity - 2))
                if not demo_booked and trek["slug"] == "kedarkantha":
                    group.append(demo_trekker)
                    demo_booked = True
                for trekker in group:
                    insert_booking(cur, batch_id, trekker, NOW - timedelta(days=rng.randint(0, 20)))
            day += timedelta(days=rng.randint(5, 9))


def seed_weather(cur, treks, admin):
    kedar = next(t for t in treks if t["slug"] == "kedarkantha")
    summit = next(cp for cp in kedar["cps"] if cp["seq"] == 4)
    lat, lng, d = summit["lat"], summit["lng"], 0.012
    zones = [
        ("Heavy snowfall – Kedarkantha summit ridge", "snowfall", "warning",
         [[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]],
         NOW - timedelta(hours=1), NOW + timedelta(hours=18)),
        ("Thunderstorm – Triund ridge (expired)", "storm", "critical",
         [[76.34, 32.25], [76.36, 32.25], [76.36, 32.265], [76.34, 32.265], [76.34, 32.25]],
         NOW - timedelta(days=12), NOW - timedelta(days=11, hours=18)),
    ]
    docs = []
    for name, hazard, sev, ring, vfrom, vto in zones:
        poly = {"type": "Polygon", "coordinates": [ring]}
        cur.execute(
            """INSERT INTO weather_zones (name, hazard, severity, polygon, valid_from, valid_to, created_by)
               VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING zone_id""",
            (name, hazard, sev, psycopg.types.json.Jsonb(poly), vfrom, vto, admin))
        docs.append({"zone_id": cur.fetchone()[0], "name": name, "hazard": hazard, "severity": sev,
                     "area": poly, "valid_from": vfrom, "valid_to": vto})
    return docs


# ---------------------------------------------------------------------------
# MongoDB seeding
# ---------------------------------------------------------------------------
def seed_mongo(mdb, cur, treks, teams, guides, timeline, telemetry_jobs, weather_docs, live):
    mdb.rescue_team_locations.insert_many([
        {"team_id": t["id"], "name": t["name"], "status": "available", "updated_at": NOW,
         "location": {"type": "Point", "coordinates": [float(t["lng"]), float(t["lat"])]}}
        for t in teams])

    if weather_docs:
        mdb.weather_zones.insert_many(weather_docs)

    if timeline:
        mdb.incident_timeline.insert_many(timeline)

    # trail reports from guides and trekkers who actually went on that trek
    cur.execute("""SELECT DISTINCT tb.trek_id, u.user_id, u.full_name, u.role::text
                   FROM bookings b JOIN trek_batches tb ON tb.batch_id = b.batch_id
                   JOIN users u ON u.user_id = b.trekker_id WHERE b.status = 'completed'""")
    authors_by_trek: dict[int, list] = {}
    for trek_id, uid, name, role in cur.fetchall():
        authors_by_trek.setdefault(trek_id, []).append((uid, name, role))
    reports = []
    for trek in treks:
        trek_guides = [g for g in guides if trek["region"] in g["regions"]]
        for _ in range(rng.randint(7, 12)):
            cond, title, body, tags, details = rng.choice(TRAIL_REPORTS)
            if trek["alt"] < 3000 and "snow" in tags:
                continue
            if rng.random() < 0.4 and trek_guides:
                g = rng.choice(trek_guides)
                author = {"user_id": g["id"], "name": g["name"], "role": "guide"}
            else:
                uid, name, role = rng.choice(authors_by_trek.get(trek["id"], [(1, "Admin", "admin")]))
                author = {"user_id": uid, "name": name, "role": role}
            cp = rng.choice(trek["cps"])
            reports.append({
                "trek_id": trek["id"], "checkpoint_id": cp["id"], "author": author, "condition": cond,
                "title": title, "body": body, "tags": tags, "details": details, "photos": [],
                "upvotes": rng.randint(0, 40),
                "location": {"type": "Point", "coordinates": [cp["lng"], cp["lat"]]},
                "created_at": NOW - timedelta(days=rng.uniform(0, 150)),
            })
    mdb.trail_reports.insert_many(reports)

    # recent GPS + vitals history (time-series)
    pings, vitals = [], []
    for booking_id, batch_id, trekker, trek, times, start in telemetry_jobs:
        meta = {"booking_id": booking_id, "trekker_id": trekker, "batch_id": batch_id, "trek_id": trek["id"]}
        cps = trek["cps"][:len(times)]
        for a, b, ta, tb in zip(cps, cps[1:], times, times[1:]):
            steps = max(2, int((tb - ta).total_seconds() // 900))  # one ping per ~15 min
            for s in range(steps):
                f = s / steps
                ts = ta + (tb - ta) * f
                alt = lerp(a["alt"], b["alt"], f)
                pings.append({"ts": ts, "meta": meta, "altitude_m": round(alt),
                              "loc": {"type": "Point", "coordinates": [
                                  lerp(a["lng"], b["lng"], f) + rng.uniform(-0.0003, 0.0003),
                                  lerp(a["lat"], b["lat"], f) + rng.uniform(-0.0003, 0.0003)]},
                              "accuracy_m": rng.randint(4, 25), "battery": max(5, 100 - int(s * 1.5))})
                vitals.append({"ts": ts, "meta": meta, "altitude_m": round(alt),
                               "spo2": max(75, expected_spo2(alt) + rng.randint(-3, 1)),
                               "heart_rate": rng.randint(85, 145), "body_temp_c": round(rng.uniform(36.2, 37.4), 1)})
    for trekker in live:
        cur.execute("SELECT last_lat, last_lng, last_altitude_m, last_spo2, last_heart_rate FROM trekker_status "
                    "WHERE booking_id = %s", (trekker["booking_id"],))
        lat, lng, alt, spo2, hr = cur.fetchone()
        meta = {k: trekker[k] for k in ("booking_id", "trekker_id", "batch_id", "trek_id")}
        pings.append({"ts": NOW, "meta": meta, "altitude_m": alt, "accuracy_m": 8, "battery": 80,
                      "loc": {"type": "Point", "coordinates": [float(lng), float(lat)]}})
        vitals.append({"ts": NOW, "meta": meta, "altitude_m": alt, "spo2": spo2, "heart_rate": hr,
                       "body_temp_c": 36.8})
    if pings:
        mdb.location_pings.insert_many(pings)
        mdb.vitals.insert_many(vitals)
    return len(reports), len(pings)


# ---------------------------------------------------------------------------
def main():
    with psycopg.connect(PG_DSN) as conn, conn.cursor() as cur:
        cur.execute("SELECT count(*) FROM users")
        if cur.fetchone()[0] > 0:
            sys.exit("Database already has data. Rebuild first:  ./scripts/reset_all.sh")
        cur.execute("SELECT set_config('app.role', 'system', false)")

        print("Seeding reference data ...")
        treks, teams = seed_reference(cur)
        print("Seeding people (bcrypt hashing takes a few seconds) ...")
        admin, guides, rescuers, trekkers = seed_people(cur, teams)
        calendar = GuideCalendar()
        print("Seeding live batches ...")
        live = seed_live(cur, treks, guides, trekkers, calendar)
        print("Seeding 6 months of history ...")
        timeline, telemetry_jobs = seed_history(cur, treks, guides, trekkers, teams, admin, calendar)
        print("Seeding upcoming batches ...")
        seed_future(cur, treks, guides, trekkers, calendar)
        sync_seats(cur)
        weather_docs = seed_weather(cur, treks, admin)
        conn.commit()

        print("Seeding MongoDB ...")
        mdb = MongoClient(MONGO_URI)[MONGO_DB]
        n_reports, n_pings = seed_mongo(mdb, cur, treks, teams, guides, timeline, telemetry_jobs,
                                        weather_docs, live)

        cur.execute("SELECT refresh_stats()")
        conn.commit()

        cur.execute("""SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM trek_batches),
                              (SELECT count(*) FROM bookings), (SELECT count(*) FROM checkins),
                              (SELECT count(*) FROM incidents), (SELECT count(*) FROM alerts)""")
        users, batches, bookings, checkins, incidents, alerts = cur.fetchone()
    print(f"""
Done.
  PostgreSQL: {users} users, {batches} batches, {bookings} bookings, {checkins} check-ins,
              {incidents} incidents, {alerts} alerts, {len(live)} trekkers on the trail now
  MongoDB:    {n_reports} trail reports, {n_pings} GPS pings + vitals, {len(timeline)} timeline events

Demo logins (password {DEMO_PASSWORD}):
  admin@trailguard.test   guide@trailguard.test   rescue@trailguard.test   trekker@trailguard.test""")


if __name__ == "__main__":
    main()
