"""Geospatial queries. Distances come from MongoDB ($geoNear on a 2dsphere
index); team availability comes from PostgreSQL, which is the source of truth."""
from datetime import datetime, timedelta, timezone
from typing import Any

from psycopg import Connection

from ..db import mongo

WALK_KMPH = 4.0          # on foot on a mountain trail
DRIVE_KMPH = 30.0        # mountain roads, straight-line distance
LAST_MILE_KM = 6.0       # assume the final stretch from the road head is on foot
MOBILISE_MINUTES = 20    # time to gear up and leave base


def eta_minutes(distance_km: float) -> int:
    """Drive to the road head, then walk the last few kilometres."""
    walk = min(distance_km, LAST_MILE_KM)
    drive = max(0.0, distance_km - LAST_MILE_KM)
    return round(MOBILISE_MINUTES + drive / DRIVE_KMPH * 60 + walk / WALK_KMPH * 60)


def nearest_teams(conn: Connection, lat: float, lng: float, limit: int = 3,
                  only_available: bool = True) -> list[dict[str, Any]]:
    docs = mongo().rescue_team_locations.aggregate([
        {"$geoNear": {"near": {"type": "Point", "coordinates": [lng, lat]},
                      "distanceField": "meters", "spherical": True}},
        {"$project": {"_id": 0, "team_id": 1, "name": 1, "meters": 1, "location": 1}},
    ])
    teams = {r["team_id"]: r for r in conn.execute(
        "SELECT team_id, name, base_name, contact_phone, members_count, specialization, is_available "
        "FROM rescue_teams").fetchall()}
    out = []
    for d in docs:
        t = teams.get(d["team_id"])
        if not t or (only_available and not t["is_available"]):
            continue
        km = round(d["meters"] / 1000, 2)
        out.append({**t, "distance_km": km, "eta_minutes": eta_minutes(km),
                    "lat": d["location"]["coordinates"][1], "lng": d["location"]["coordinates"][0]})
        if len(out) >= limit:
            break
    return out


def sync_team_status(conn: Connection) -> None:
    """Mirror PostgreSQL availability into the Mongo team documents."""
    col = mongo().rescue_team_locations
    for r in conn.execute("SELECT team_id, is_available FROM rescue_teams").fetchall():
        col.update_one({"team_id": r["team_id"]},
                       {"$set": {"status": "available" if r["is_available"] else "on_mission",
                                 "updated_at": datetime.now(timezone.utc)}})


def latest_positions_in_zone(polygon: dict[str, Any], minutes: int = 15) -> list[int]:
    """Booking ids whose MOST RECENT ping (last N minutes) lies inside the polygon."""
    since = datetime.now(timezone.utc) - timedelta(minutes=minutes)
    rows = mongo().location_pings.aggregate([
        {"$match": {"ts": {"$gte": since}}},
        {"$sort": {"ts": -1}},
        {"$group": {"_id": "$meta.booking_id", "loc": {"$first": "$loc"}}},
        {"$match": {"loc": {"$geoWithin": {"$geometry": polygon}}}},
    ])
    return [r["_id"] for r in rows]


def active_zones() -> list[dict[str, Any]]:
    now = datetime.now(timezone.utc)
    return list(mongo().weather_zones.find({"valid_from": {"$lte": now}, "valid_to": {"$gt": now}},
                                           {"_id": 0}))
