"""End-to-end API tests against real PostgreSQL + MongoDB."""
import uuid


# ---------------------------------------------------------------- public
def test_health_and_stats(client):
    assert client.get("/api/health").json()["status"] == "ok"
    s = client.get("/api/stats").json()
    assert s["registered_trekkers"] >= 100 and s["on_trail_now"] >= 30


def test_trek_catalogue_and_detail(client):
    treks = client.get("/api/treks").json()
    assert len(treks) == 7
    assert {t["slug"] for t in client.get("/api/treks?difficulty=easy").json()} == {"rajmachi", "triund"}
    d = client.get("/api/treks/kedarkantha").json()
    assert d["checkpoints"][-1]["cumulative_minutes"] > d["checkpoints"][1]["cumulative_minutes"]
    assert d["batches"] and d["reports"]
    assert client.get("/api/treks/nope").status_code == 404


def test_login_rules(client):
    assert client.post("/api/auth/login", json={"email": "admin@trailguard.test", "password": "x"}).status_code == 401
    assert client.get("/api/control/live").status_code == 401


# ---------------------------------------------------------------- trekker journey
def test_new_trekker_full_booking_flow(client):
    email = f"test.{uuid.uuid4().hex[:8]}@trailguard.test"
    r = client.post("/api/auth/register", json={"full_name": "Test Trekker", "email": email,
                                                 "phone": "9876543210", "password": "secret123"})
    assert r.status_code == 201
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    # same e-mail in different case is rejected
    dup = client.post("/api/auth/register", json={"full_name": "Dup", "email": email.upper(),
                                                   "phone": "9876543210", "password": "secret123"})
    assert dup.status_code == 409 and "already exists" in dup.json()["detail"]

    batch = client.get("/api/treks/rajmachi").json()["batches"][0]["batch_id"]
    r = client.post("/api/bookings", json={"batch_id": batch}, headers=h)
    assert r.status_code == 422 and r.json()["code"] == "TG005"  # no safety profile yet

    assert client.post("/api/me/contacts", json={"name": "Mom", "relation": "mother", "phone": "9123456780"},
                       headers=h).status_code == 422  # profile first
    profile = {"date_of_birth": "2002-05-14", "blood_group": "B+", "gender": "female", "city": "Pune",
               "medical": {"conditions": ["asthma"], "has_asthma": True, "resting_spo2": 97}}
    assert client.put("/api/me/profile", json=profile, headers=h).status_code == 200
    c = client.post("/api/me/contacts", json={"name": "Mom", "relation": "mother", "phone": "9123456780"},
                    headers=h).json()
    assert c["is_primary"] is True  # trigger made the first contact primary
    assert client.get("/api/auth/me", headers=h).json()["ready_to_book"] is True

    booking = client.post("/api/bookings", json={"batch_id": batch}, headers=h)
    assert booking.status_code == 201
    again = client.post("/api/bookings", json={"batch_id": batch}, headers=h)
    assert again.status_code == 409 and again.json()["code"] == "TG004"
    mine = client.get("/api/me/bookings", headers=h).json()
    assert len(mine) == 1 and mine[0]["status"] == "confirmed"
    assert client.post(f"/api/bookings/{mine[0]['booking_id']}/cancel", headers=h).status_code == 200


def test_trekker_cannot_touch_others(client, trekker, admin):
    assert client.get("/api/control/live", headers=trekker).status_code == 403
    assert client.get("/api/analytics/overview", headers=trekker).status_code == 403
    live = client.get("/api/control/live", headers=admin).json()["trekkers"]
    other = next(t for t in live if t["trek_slug"] != "kalsubai")
    # RLS hides other people's bookings entirely -> 404, not 403
    assert client.post(f"/api/bookings/{other['booking_id']}/sos", json={}, headers=trekker).status_code == 404


def test_active_trek_checkin(client, trekker):
    active = client.get("/api/me/active", headers=trekker).json()
    assert active["booking"]["trek_slug"] == "kalsubai"
    nxt = next(c for c in active["checkpoints"] if c["checked_in_at"] is None)
    bid = active["booking"]["booking_id"]
    assert client.post(f"/api/bookings/{bid}/checkins", json={"checkpoint_id": nxt["checkpoint_id"]},
                       headers=trekker).status_code == 201
    dup = client.post(f"/api/bookings/{bid}/checkins", json={"checkpoint_id": nxt["checkpoint_id"]}, headers=trekker)
    assert dup.status_code == 409
    assert client.post(f"/api/bookings/{bid}/telemetry", json={"lat": 19.603, "lng": 73.712, "altitude_m": 1400,
                                                                "spo2": 96, "heart_rate": 120},
                       headers=trekker).status_code == 202


# ---------------------------------------------------------------- emergency flow
def test_sos_dispatch_resolve(client, trekker, admin, login):
    bid = client.get("/api/me/active", headers=trekker).json()["booking"]["booking_id"]
    inc = client.post(f"/api/bookings/{bid}/sos", json={"message": "Twisted ankle near ladder"},
                      headers=trekker).json()["incident_id"]

    board = client.get("/api/incidents", headers=admin).json()
    assert any(i["incident_id"] == inc and i["type"] == "sos" for i in board)
    alerts = client.get("/api/control/alerts?unacked=true", headers=admin).json()
    assert any(a["incident_id"] == inc and a["severity"] == "critical" for a in alerts)

    d = client.get(f"/api/incidents/{inc}", headers=admin).json()
    nearest = d["nearest_teams"][0]
    assert nearest["team_id"] == d["sql_nearest_check"]["team_id"]  # Mongo and SQL agree
    assert d["contacts"] and d["trekker"]["blood_group"]

    r = client.post(f"/api/incidents/{inc}/dispatch", json={"team_id": nearest["team_id"]}, headers=admin)
    assert r.status_code == 201
    busy = client.post(f"/api/incidents/{inc}/dispatch", json={"team_id": nearest["team_id"]}, headers=admin)
    assert busy.status_code == 409 and busy.json()["code"] == "TG031"

    # a rescuer from another team cannot update this incident
    other_rescuer = login("rescue5@trailguard.test")
    assert client.post(f"/api/incidents/{inc}/status", json={"status": "en_route"},
                       headers=other_rescuer).status_code == 403

    for s in ("en_route", "on_scene", "resolved"):
        assert client.post(f"/api/incidents/{inc}/status", json={"status": s}, headers=admin).status_code == 200
    back = client.post(f"/api/incidents/{inc}/status", json={"status": "en_route"}, headers=admin)
    assert back.status_code == 409
    events = [e["event"] for e in client.get(f"/api/incidents/{inc}", headers=admin).json()["timeline"]]
    assert events[:2] == ["opened", "dispatched"] and events[-1] == "resolved"
    teams = client.get("/api/teams", headers=admin).json()
    assert next(t for t in teams if t["team_id"] == nearest["team_id"])["is_available"] is True


def test_rescuer_missions(client, login):
    r = client.get("/api/rescue/missions", headers=login("rescue@trailguard.test"))
    assert r.status_code == 200 and r.json()["team"]["name"]


# ---------------------------------------------------------------- guide
def test_guide_roster_and_rls(client, guide, admin):
    batches = client.get("/api/guide/batches", headers=guide).json()
    live = next(b for b in batches if b["status"] == "ongoing")
    roster = client.get(f"/api/guide/batches/{live['batch_id']}", headers=guide).json()["roster"]
    assert len(roster) >= 9 and all("conditions" in r for r in roster)
    all_live = client.get("/api/control/live", headers=admin).json()["trekkers"]
    foreign = next(t["batch_id"] for t in all_live if t["guide_id"] != roster[0].get("guide_id", -1)
                   and t["batch_id"] != live["batch_id"])
    assert client.get(f"/api/guide/batches/{foreign}", headers=guide).status_code == 404


# ---------------------------------------------------------------- MongoDB features
def test_trail_reports(client, guide):
    created = client.post("/api/reports", headers=guide, json={
        "trek_id": 1, "condition": "hazardous", "title": "Rockfall near ladder",
        "body": "Fresh rockfall near the first ladder, use helmets", "tags": ["Rockfall", "helmet"],
        "details": {"rocks_on_path": 12}})
    assert created.status_code == 201 and created.json()["tags"] == ["rockfall", "helmet"]
    found = client.get("/api/reports?q=rockfall").json()
    assert found[0]["title"] == "Rockfall near ladder"
    assert client.post(f"/api/reports/{created.json()['id']}/upvote", headers=guide).json()["upvotes"] == 1


def test_weather_zone_flags_trekkers(client, admin):
    live = client.get("/api/control/live", headers=admin).json()
    t = next(x for x in live["trekkers"] if x["trek_slug"] == "triund")
    lat, lng, d = float(t["last_lat"]), float(t["last_lng"]), 0.01
    r = client.post("/api/weather-zones", headers=admin, json={
        "name": "Test storm", "hazard": "storm", "severity": "critical", "hours": 1,
        "coordinates": [[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d]]})
    assert r.status_code == 201
    assert t["booking_id"] in [p["booking_id"] for p in r.json()["affected_trekkers"]]
    assert client.post(f"/api/weather-zones/{r.json()['zone_id']}/end", headers=admin).status_code == 200


def test_analytics(client, admin):
    a = client.get("/api/analytics/overview", headers=admin).json()
    assert a["incidents_by_type"] and a["spo2_by_altitude"] and a["slow_checkpoints"]
    assert a["spo2_by_altitude"][0]["avg_spo2"] > a["spo2_by_altitude"][-1]["avg_spo2"]
