"""Incident timeline events (MongoDB `incident_timeline`)."""
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from ..db import mongo


def _bson_safe(data: dict[str, Any]) -> dict[str, Any]:
    """PostgreSQL numerics arrive as Decimal, which BSON cannot store."""
    return {k: float(v) if isinstance(v, Decimal) else v for k, v in data.items()}


def add_event(incident_id: int, event: str, note: str = "", actor: dict[str, Any] | None = None,
              data: dict[str, Any] | None = None) -> None:
    mongo().incident_timeline.insert_one({
        "incident_id": incident_id,
        "ts": datetime.now(timezone.utc),
        "event": event,
        "actor": actor or {"type": "system"},
        "note": note,
        "data": _bson_safe(data or {}),
    })


def user_actor(user) -> dict[str, Any]:
    return {"type": "user", "user_id": user.id, "role": user.role, "name": user.name}


def get_timeline(incident_id: int) -> list[dict[str, Any]]:
    return list(mongo().incident_timeline.find({"incident_id": incident_id}, {"_id": 0}).sort("ts", 1))
