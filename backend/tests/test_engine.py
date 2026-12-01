"""Integration tests: simulator, risk engine and LISTEN/NOTIFY real-time."""
import asyncio
import json
from datetime import datetime, timedelta, timezone

import psycopg

from app.config import get_settings
from app.db import mongo, system_tx
from app.realtime import Broadcaster
from app.services import simulator as sim_module
from app.services.risk_engine import RiskEngine


def _pick(client, admin, slug):
    live = client.get("/api/control/live", headers=admin).json()["trekkers"]
    return next(t for t in live if t["trek_slug"] == slug)


def test_simulator_moves_trekkers_and_streams_telemetry(client):
    sim = sim_module.Simulator()
    before = mongo().location_pings.count_documents({})
    assert sim.tick() >= 30
    assert mongo().location_pings.count_documents({}) >= before + 30
    with system_tx() as conn:
        stale = conn.execute("SELECT COUNT(*) AS n FROM v_active_trekkers "
                             "WHERE last_ping_at < now() - interval '1 minute'").fetchone()["n"]
    assert stale == 0


def test_engine_scores_everyone(client):
    out = RiskEngine().run_once()
    assert out["evaluated"] >= 30
    assert mongo().risk_history.count_documents({}) >= 30


def test_low_spo2_scenario_opens_medical_incident(client, admin):
    t = _pick(client, admin, "kedarkantha")
    sim = sim_module.Simulator()
    sim.tick()
    sim.set_scenario(t["booking_id"], "low_spo2")
    sim.state[t["booking_id"]].scenario_since = datetime.now(timezone.utc) - timedelta(seconds=90)
    sim.tick()
    RiskEngine().run_once()
    board = client.get("/api/incidents", headers=admin).json()
    inc = next(i for i in board if i["booking_id"] == t["booking_id"] and i["type"] == "medical")
    assert inc["severity"] == "critical"
    detail = client.get(f"/api/incidents/{inc['incident_id']}", headers=admin).json()
    assert detail["timeline"][0]["event"] == "opened" and detail["vitals"]
    assert any("SpO2" in r for r in detail["trekker"]["risk_reasons"])


def test_off_route_scenario(client, admin):
    t = _pick(client, admin, "triund")
    sim = sim_module.Simulator()
    sim.tick()
    sim.set_scenario(t["booking_id"], "off_route")
    sim.state[t["booking_id"]].scenario_since = datetime.now(timezone.utc) - timedelta(seconds=90)
    sim.tick()
    RiskEngine().run_once()
    me = _pick(client, admin, "triund") if False else next(
        x for x in client.get("/api/control/live", headers=admin).json()["trekkers"]
        if x["booking_id"] == t["booking_id"])
    assert any("off the planned route" in r for r in me["risk_reasons"])
    assert any(i["booking_id"] == t["booking_id"] and i["type"] == "off_route"
               for i in client.get("/api/incidents", headers=admin).json())


def test_sim_endpoints(client, admin):
    assert client.get("/api/sim/state", headers=admin).json()["running"] is False
    t = _pick(client, admin, "hampta-pass")
    assert client.post("/api/sim/scenario", json={"booking_id": t["booking_id"], "scenario": "sos"},
                       headers=admin).status_code == 409
    sim_module.simulator = sim_module.Simulator()
    try:
        sim_module.simulator.tick()
        r = client.post("/api/sim/scenario", json={"booking_id": t["booking_id"], "scenario": "sos"}, headers=admin)
        assert r.status_code == 200 and r.json()["scenario"] == "stopped"
        assert any(i["booking_id"] == t["booking_id"] and i["type"] == "sos"
                   for i in client.get("/api/incidents", headers=admin).json())
    finally:
        sim_module.simulator = None


def test_listen_notify_reaches_subscribers():
    async def run():
        b = Broadcaster()
        b.start(get_settings().pg_dsn)
        q = b.subscribe()
        await asyncio.sleep(0.5)  # let LISTEN register
        async with await psycopg.AsyncConnection.connect(get_settings().pg_dsn, autocommit=True) as conn:
            await conn.execute("SELECT pg_notify('tg_events', %s)",
                               (json.dumps({"kind": "test", "booking_id": 1}),))
        ev = await asyncio.wait_for(q.get(), timeout=5)
        await b.stop()
        return ev
    assert asyncio.run(run()) == {"kind": "test", "booking_id": 1}
