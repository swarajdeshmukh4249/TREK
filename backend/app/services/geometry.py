"""Small geodesy helpers (no external GIS library needed)."""
import math

EARTH_R = 6_371_000.0  # metres


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_R * math.asin(math.sqrt(a))


def _to_xy(lat: float, lng: float, lat0: float, lng0: float) -> tuple[float, float]:
    """Equirectangular projection around (lat0, lng0); accurate to <1% over a few km."""
    x = math.radians(lng - lng0) * math.cos(math.radians(lat0)) * EARTH_R
    y = math.radians(lat - lat0) * EARTH_R
    return x, y


def point_segment_m(lat: float, lng: float, a: tuple[float, float], b: tuple[float, float]) -> float:
    """Shortest distance in metres from a point to the segment a-b (each (lat, lng))."""
    ax, ay = _to_xy(a[0], a[1], lat, lng)
    bx, by = _to_xy(b[0], b[1], lat, lng)
    dx, dy = bx - ax, by - ay
    seg2 = dx * dx + dy * dy
    t = 0.0 if seg2 == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / seg2))
    px, py = ax + t * dx, ay + t * dy
    return math.hypot(px, py)


def distance_to_route_m(lat: float, lng: float, route: list[tuple[float, float]]) -> float:
    if len(route) == 1:
        return haversine_m(lat, lng, *route[0])
    return min(point_segment_m(lat, lng, a, b) for a, b in zip(route, route[1:]))


def offset_point(lat: float, lng: float, bearing_deg: float, metres: float) -> tuple[float, float]:
    """Move a point `metres` in direction `bearing_deg` (0 = north)."""
    b = math.radians(bearing_deg)
    dlat = metres * math.cos(b) / EARTH_R
    dlng = metres * math.sin(b) / (EARTH_R * math.cos(math.radians(lat)))
    return lat + math.degrees(dlat), lng + math.degrees(dlng)


def bearing_deg(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lat2 = math.radians(a[0]), math.radians(b[0])
    dl = math.radians(b[1] - a[1])
    x = math.sin(dl) * math.cos(lat2)
    y = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dl)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def expected_spo2(altitude_m: float) -> int:
    """Typical healthy SpO2 at altitude: ~98% low down, ~88% around 4,000 m."""
    return max(80, min(99, round(98 - max(0.0, altitude_m - 1500) / 250)))
