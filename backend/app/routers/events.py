"""GET /api/events/stream?token=...  (Server-Sent Events)

Staff receive every event. Trekkers and guides receive only events about
bookings they are allowed to see; that list is fetched through row-level
security, so the database decides."""
import asyncio
import json
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from ..db import tx
from ..realtime import broadcaster
from ..security import CurrentUser, user_from_query_token

router = APIRouter(prefix="/api/events", tags=["real-time"])


def _visible_bookings(user: CurrentUser) -> set[int] | None:
    if user.role in ("admin", "rescuer"):
        return None  # everything
    with tx(user.id, user.role) as conn:
        rows = conn.execute("SELECT booking_id FROM bookings WHERE status = 'confirmed'").fetchall()
    return {r["booking_id"] for r in rows}


@router.get("/stream")
async def stream(request: Request, user: Annotated[CurrentUser, Depends(user_from_query_token)]):
    allowed = await asyncio.to_thread(_visible_bookings, user)
    queue = broadcaster.subscribe()

    async def gen():
        try:
            yield "retry: 3000\n\n"
            yield f"event: hello\ndata: {json.dumps({'role': user.role})}\n\n"
            while not await request.is_disconnected():
                try:
                    ev = await asyncio.wait_for(queue.get(), timeout=15)
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
                    continue
                if allowed is not None and ev.get("booking_id") not in allowed:
                    continue
                yield f"event: {ev.get('kind', 'message')}\ndata: {json.dumps(ev)}\n\n"
        finally:
            broadcaster.unsubscribe(queue)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
