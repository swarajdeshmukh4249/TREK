"""Real-time events: PostgreSQL LISTEN/NOTIFY -> Server-Sent Events.

Triggers call pg_notify('tg_events', json). ONE async connection LISTENs and
fans every event out to all connected browsers through in-memory queues, so
100 open dashboards still cost a single database connection."""
import asyncio
import json
import logging

import psycopg

log = logging.getLogger("trailguard.realtime")
CHANNEL = "tg_events"


class Broadcaster:
    def __init__(self):
        self.subscribers: set[asyncio.Queue] = set()
        self._task: asyncio.Task | None = None

    def start(self, dsn: str) -> None:
        self._task = asyncio.create_task(self._listen(dsn))

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def _listen(self, dsn: str) -> None:
        while True:
            try:
                async with await psycopg.AsyncConnection.connect(dsn, autocommit=True) as conn:
                    await conn.execute(f"LISTEN {CHANNEL}")
                    log.info("Listening on %s", CHANNEL)
                    async for note in conn.notifies():
                        self.publish(json.loads(note.payload))
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("LISTEN connection lost; reconnecting in 2 s")
                await asyncio.sleep(2)

    def publish(self, event: dict) -> None:
        for q in list(self.subscribers):
            if q.full():          # slow client: drop its oldest event rather than block everyone
                q.get_nowait()
            q.put_nowait(event)

    def subscribe(self) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=200)
        self.subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue) -> None:
        self.subscribers.discard(q)


broadcaster = Broadcaster()
