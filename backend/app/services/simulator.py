"""Demo simulator: moves every trekker on the trail along the real route,
streams GPS + vitals through the same ingest path a phone/wearable would
use, checks people in automatically at checkpoints, and lets the control
room inject scenarios (off route, falling SpO2, lost signal, injury, SOS)."""
import logging
import math
import random
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone

from ..db import system_tx
from . import telemetry
from .geometry import bearing_deg, expected_spo2, offset_point
from .incident_ops import open_sos

log = logging.getLogger("trailguard.sim")

SCENARIOS = ("normal", "off_route", "low_spo2", "signal_lost", "stopped", "sos")


@dataclass
class TrekkerSim:
    booking_id: int
    pace: float                       # >1 = slower than the plan
    scenario: str = "normal"
    scenario_since: datetime | None = None
    frozen_progress: float | None = None
    rng: random.Random = field(default_factory=random.Random)


class Simulator:
    def __init__(self):
        self.state: dict[int, TrekkerSim] = {}
        self.lock = threading.Lock()

    # -- control ------------------------------------------------------------
    def set_scenario(self, booking_id: int, scenario: str, actor: dict | None = None) -> dict:
        if scenario not in SCENARIOS:
            raise ValueError(f"unknown scenario {scenario}")
        with self.lock:
            st = self.state.get(booking_id)
            if not st:
                raise KeyError(booking_id)
            if scenario == "sos":
                with system_tx() as conn:
                    open_sos(conn, booking_id, "SOS pressed (simulated): fall on the trail, cannot walk",
                             None, actor or {"type": "simulator"})
                scenario = "stopped"
            if scenario == "normal" and st.frozen_progress is not None:
                st.frozen_progress = None
            st.scenario = scenario
            st.scenario_since = datetime.now(timezone.utc)
            return self.describe(st)

    @staticmethod
    def describe(st: TrekkerSim) -> dict:
        return {"booking_id": st.booking_id, "scenario": st.scenario, "pace": round(st.pace, 2),
                "since": st.scenario_since}

    def snapshot(self) -> list[dict]:
        with self.lock:
            return [self.describe(s) for s in self.state.values()]

    # -- one simulation step ------------------------------------------------
    def tick(self) -> int:
        now = datetime.now(timezone.utc)
        with self.lock, system_tx() as conn:
            rows = conn.execute(
                """SELECT a.booking_id, a.trekker_id, a.batch_id, a.trek_id, a.start_time, a.current_seq,
                          a.last_checkin_at, a.has_medical_flags,
                          (SELECT array_agg(c.checkpoint_id) FROM checkins c WHERE c.booking_id = a.booking_id)
                              AS checked
                   FROM v_active_trekkers a
                   ORDER BY a.booking_id  -- same lock order as the risk engine (no deadlocks)""").fetchall()
            if not rows:
                self.state.clear()
                return 0
            routes: dict[int, list[dict]] = {}
            for c in conn.execute("SELECT * FROM v_checkpoint_schedule WHERE trek_id = ANY(%s) ORDER BY seq_no",
                                  (list({r["trek_id"] for r in rows}),)).fetchall():
                routes.setdefault(c["trek_id"], []).append(c)

            live_ids = {r["booking_id"] for r in rows}
            for gone in set(self.state) - live_ids:
                del self.state[gone]

            for r in rows:
                route = routes[r["trek_id"]]
                st = self.state.get(r["booking_id"]) or self._new_state(r, route)
                self.state[r["booking_id"]] = st
                self._step(conn, r, route, st, now)
        return len(rows)

    @staticmethod
    def _new_state(r, route) -> TrekkerSim:
        rng = random.Random(r["booking_id"])
        pace = rng.uniform(0.9, 1.1)
        cp = next((c for c in route if c["seq_no"] == r["current_seq"]), None)
        if cp and cp["cumulative_minutes"] > 0 and r["last_checkin_at"]:
            # keep the pace this trekker has shown so far (slow walkers stay slow)
            actual = (r["last_checkin_at"] - r["start_time"]).total_seconds() / 60
            pace = max(0.8, min(2.0, actual / cp["cumulative_minutes"]))
        return TrekkerSim(booking_id=r["booking_id"], pace=pace, rng=rng)

    def _step(self, conn, r, route, st: TrekkerSim, now: datetime) -> None:
        elapsed = (now - r["start_time"]).total_seconds() / 60
        progress = elapsed / st.pace
        if st.scenario == "stopped":
            if st.frozen_progress is None:
                st.frozen_progress = progress
            progress = st.frozen_progress

        # where on the route are we?
        last = route[-1]
        lat, lng, alt = float(last["lat"]), float(last["lng"]), float(last["altitude_m"])
        heading = 0.0
        for a, b in zip(route, route[1:]):
            if progress < b["cumulative_minutes"]:
                span = max(1, b["cumulative_minutes"] - a["cumulative_minutes"])
                f = max(0.0, (progress - a["cumulative_minutes"]) / span)
                lat = float(a["lat"]) + (float(b["lat"]) - float(a["lat"])) * f
                lng = float(a["lng"]) + (float(b["lng"]) - float(a["lng"])) * f
                alt = float(a["altitude_m"]) + (float(b["altitude_m"]) - float(a["altitude_m"])) * f
                heading = bearing_deg((float(a["lat"]), float(a["lng"])), (float(b["lat"]), float(b["lng"])))
                break

        # automatic check-in when a checkpoint is reached (geofence)
        checked = set(r["checked"] or [])
        for cp in route:
            if cp["cumulative_minutes"] <= progress and cp["checkpoint_id"] not in checked:
                conn.execute("SELECT record_checkin(%s, %s, 'auto', %s, %s)",
                             (r["booking_id"], cp["checkpoint_id"], cp["lat"], cp["lng"]))
                checked.add(cp["checkpoint_id"])

        since = (now - st.scenario_since).total_seconds() if st.scenario_since else 0
        if st.scenario == "signal_lost":
            return  # phone out of coverage: nothing reaches the server
        if st.scenario == "off_route":
            drift = min(1100.0, 60 + since * 18)        # wanders ~1 km off within a minute
            lat, lng = offset_point(lat, lng, heading + 90, drift)

        spo2 = expected_spo2(alt) - (2 if r["has_medical_flags"] else 0) + st.rng.randint(-1, 1)
        # smooth, realistic heart rate: slow wave + small jitter (not a new random value every tick)
        heart = round(104 + 12 * math.sin(elapsed / 9 + st.booking_id) + st.rng.uniform(-2, 2))
        if st.scenario == "low_spo2":
            spo2 = max(78, spo2 - int(since / 3))        # falls ~1 point every 3 s
            heart = min(165, 120 + int(since / 2))
        if st.scenario == "stopped":
            heart = round(118 + 6 * math.sin(elapsed / 3) + st.rng.uniform(-2, 2))

        telemetry.ingest(conn, dict(r), lat + st.rng.uniform(-0.00015, 0.00015),
                         lng + st.rng.uniform(-0.00015, 0.00015), round(alt),
                         max(60, min(100, spo2)), heart, battery=max(5, 95 - int(elapsed / 20)), accuracy_m=8)


simulator: Simulator | None = None
