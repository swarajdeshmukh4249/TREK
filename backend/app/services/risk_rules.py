"""The TrailGuard risk score: a pure, explainable function.

Every rule adds points and a human-readable reason. Some signals are serious
enough to open an incident on their own; otherwise a total above 60 (red)
opens one for the strongest signal.

| Signal                                             | Points | Opens incident        |
|----------------------------------------------------|--------|-----------------------|
| Overdue at next checkpoint (ETA + buffer)          |   +40  | overdue (SQL function)|
| Off route > 300 m / > 800 m                        | +25/+40| off_route at > 800 m  |
| SpO2 < 88% / < 85%                                 | +20/+45| medical at < 85%      |
| Vulnerable (asthma/heart condition) and SpO2 < 90% |   +10  |                       |
| Gained > 500 m in 24 h while above 3,000 m         |   +15  |                       |
| Inside weather zone (warning / critical)           | +20/+35| weather               |
| No GPS ping for 30 min                             |   +30  | signal_lost           |
| Open SOS                                           | score is at least 90               |
Bands: green 0-30, amber 31-60, red > 60.
"""
from dataclasses import dataclass, field


@dataclass
class Signals:
    overdue_min: float | None = None          # minutes past (ETA + buffer); None = on time
    next_checkpoint: str | None = None
    off_route_m: float | None = None
    spo2: int | None = None
    vulnerable: bool = False
    altitude_m: int | None = None
    ascent_24h_m: float = 0
    zone: tuple[str, str] | None = None       # (zone name, severity)
    minutes_since_ping: float | None = None
    sos_open: bool = False


@dataclass
class Thresholds:
    signal_lost_min: int = 30
    off_route_warn_m: int = 300
    off_route_alert_m: int = 800


@dataclass
class RiskResult:
    score: int
    reasons: list[str] = field(default_factory=list)
    # (incident type, severity, description) to open if not already open
    incidents: list[tuple[str, str, str]] = field(default_factory=list)

    @property
    def band(self) -> str:
        return "red" if self.score > 60 else "amber" if self.score > 30 else "green"


def evaluate(s: Signals, t: Thresholds = Thresholds()) -> RiskResult:
    points: list[tuple[int, str, str | None]] = []   # (points, reason, incident type it maps to)
    incidents: list[tuple[str, str, str]] = []

    if s.overdue_min is not None and s.overdue_min > 0:
        points.append((40, f"Overdue at {s.next_checkpoint} by {round(s.overdue_min)} min", "overdue"))

    if s.off_route_m is not None and s.off_route_m > t.off_route_warn_m:
        m = round(s.off_route_m)
        if s.off_route_m > t.off_route_alert_m:
            points.append((40, f"{m} m off the planned route", "off_route"))
            incidents.append(("off_route", "warning", f"GPS shows the trekker {m} m away from the route."))
        else:
            points.append((25, f"{m} m off the planned route", "off_route"))

    if s.spo2 is not None:
        where = f" at {s.altitude_m} m" if s.altitude_m else ""
        if s.spo2 < 85:
            points.append((45, f"SpO2 critically low ({s.spo2}%)", "medical"))
            incidents.append(("medical", "critical", f"SpO2 dropped to {s.spo2}%{where}."))
        elif s.spo2 < 88:
            points.append((20, f"SpO2 low ({s.spo2}%)", "medical"))
        if s.vulnerable and s.spo2 < 90:
            points.append((10, "Pre-existing condition with reduced oxygen", "medical"))

    if s.altitude_m and s.altitude_m > 3000 and s.ascent_24h_m > 500:
        points.append((15, f"Climbed {round(s.ascent_24h_m)} m in 24 h above 3,000 m", "medical"))

    if s.zone:
        name, sev = s.zone
        points.append((35 if sev == "critical" else 20, f"Inside weather zone: {name}", "weather"))
        incidents.append(("weather", "critical" if sev == "critical" else "warning",
                          f"Trekker is inside the active weather zone '{name}'."))

    if s.minutes_since_ping is not None and s.minutes_since_ping >= t.signal_lost_min:
        mins = round(s.minutes_since_ping)
        points.append((30, f"No GPS signal for {mins} min", "signal_lost"))
        incidents.append(("signal_lost", "warning", f"No GPS ping for {mins} minutes."))

    score = min(100, sum(p for p, _, _ in points))
    reasons = [r for _, r, _ in sorted(points, key=lambda x: -x[0])]
    if s.sos_open:
        score = max(score, 90)
        reasons.insert(0, "SOS pressed")

    # Red with no specific incident yet -> open one for the strongest signal.
    # (overdue incidents are opened by the SQL detector, so they are skipped here)
    candidates = [p for p in points if p[2] and p[2] != "overdue"]
    if score > 60 and not incidents and candidates:
        strongest = max(candidates, key=lambda x: x[0])
        incidents.append((strongest[2], "warning", f"Risk score {score}: {', '.join(reasons[:3])}."))
    return RiskResult(score=score, reasons=reasons, incidents=incidents)
