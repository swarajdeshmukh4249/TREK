"""Helpers for returning MongoDB documents as JSON."""
from typing import Any

from bson import ObjectId


def clean(doc: dict[str, Any]) -> dict[str, Any]:
    """ObjectId -> str (recursively) so FastAPI can serialise the document."""
    out = {}
    for k, v in doc.items():
        key = "id" if k == "_id" else k
        if isinstance(v, ObjectId):
            out[key] = str(v)
        elif isinstance(v, dict):
            out[key] = clean(v)
        elif isinstance(v, list):
            out[key] = [clean(i) if isinstance(i, dict) else str(i) if isinstance(i, ObjectId) else i for i in v]
        else:
            out[key] = v
    return out
