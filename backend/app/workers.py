"""Background loops started with the API: simulator, risk engine, batch
lifecycle and materialized-view refresh. Each loop survives its own errors."""
import logging
import threading
import time
from collections.abc import Callable

from .config import get_settings
from .services import risk_engine, simulator as sim_module

log = logging.getLogger("trailguard.workers")


class Loop(threading.Thread):
    def __init__(self, name: str, interval: float, fn: Callable[[], object], stop: threading.Event):
        super().__init__(name=name, daemon=True)
        self.interval, self.fn, self.stop = interval, fn, stop

    def run(self) -> None:
        while not self.stop.is_set():
            started = time.monotonic()
            try:
                self.fn()
            except Exception:  # keep the loop alive; log and retry next interval
                log.exception("%s failed", self.name)
            self.stop.wait(max(0.5, self.interval - (time.monotonic() - started)))


class Workers:
    def __init__(self):
        self.stop = threading.Event()
        self.loops: list[Loop] = []

    def start(self) -> None:
        s = get_settings()
        if s.run_simulator:
            sim_module.simulator = sim_module.Simulator()
            self.loops.append(Loop("simulator", s.simulator_interval_s, sim_module.simulator.tick, self.stop))
        if s.run_engine:
            engine = risk_engine.RiskEngine()
            self.loops += [Loop("risk-engine", s.engine_interval_s, engine.run_once, self.stop),
                           Loop("batch-lifecycle", 60, risk_engine.maintenance, self.stop),
                           Loop("stats-refresh", 300, risk_engine.refresh_stats, self.stop)]
        for loop in self.loops:
            loop.start()
        log.info("Background workers: %s", ", ".join(loop.name for loop in self.loops) or "none")

    def shutdown(self) -> None:
        self.stop.set()
        for loop in self.loops:
            loop.join(timeout=5)
