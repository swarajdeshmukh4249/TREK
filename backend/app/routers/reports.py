"""Trail condition reports (MongoDB, flexible documents)."""
from datetime import datetime, timezone
from typing import Any, Literal

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ..db import mongo, tx
from ..security import User
from ..services.mongo_utils import clean

router = APIRouter(prefix="/api/reports", tags=["trail reports"])


class ReportIn(BaseModel):
    trek_id: int
    checkpoint_id: int | None = None
    condition: Literal["good", "caution", "hazardous", "closed"]
    title: str = Field(min_length=3, max_length=140)
    body: str = Field(min_length=3, max_length=2000)
    tags: list[str] = Field(default_factory=list, max_length=10)
    details: dict[str, Any] = Field(default_factory=dict)


@router.get("")
def list_reports(trek_id: int | None = None, q: str | None = Query(None, max_length=80),
                 condition: str | None = None, limit: int = Query(20, le=100)):
    filt: dict[str, Any] = {}
    if trek_id:
        filt["trek_id"] = trek_id
    if condition:
        filt["condition"] = condition
    if q:
        filt["$text"] = {"$search": q}
    cur = mongo().trail_reports.find(filt)
    cur = cur.sort([("score", {"$meta": "textScore"})]) if q else cur.sort("created_at", -1)
    return [clean(r) for r in cur.limit(limit)]


@router.post("", status_code=201)
def create_report(body: ReportIn, user: User):
    with tx(user.id, user.role) as conn:
        cp = None
        if not conn.execute("SELECT 1 FROM treks WHERE trek_id = %s", (body.trek_id,)).fetchone():
            raise HTTPException(404, "Trek not found")
        if body.checkpoint_id:
            cp = conn.execute("SELECT lat, lng FROM checkpoints WHERE checkpoint_id = %s AND trek_id = %s",
                              (body.checkpoint_id, body.trek_id)).fetchone()
            if not cp:
                raise HTTPException(422, "Checkpoint is not on this trek")
    doc = {**body.model_dump(), "tags": [t.strip().lower() for t in body.tags if t.strip()],
           "author": {"user_id": user.id, "name": user.name, "role": user.role},
           "photos": [], "upvotes": 0, "created_at": datetime.now(timezone.utc)}
    if cp:
        doc["location"] = {"type": "Point", "coordinates": [float(cp["lng"]), float(cp["lat"])]}
    res = mongo().trail_reports.insert_one(doc)
    return clean({**doc, "_id": res.inserted_id})


@router.post("/{report_id}/upvote")
def upvote(report_id: str, _: User):
    try:
        oid = ObjectId(report_id)
    except InvalidId:
        raise HTTPException(404, "Report not found")
    res = mongo().trail_reports.find_one_and_update({"_id": oid}, {"$inc": {"upvotes": 1}},
                                                     projection={"upvotes": 1}, return_document=True)
    if not res:
        raise HTTPException(404, "Report not found")
    return {"upvotes": res["upvotes"]}
