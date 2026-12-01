"""TrailGuard API.  Run:  cd backend && .venv/bin/uvicorn app.main:app --reload"""
import logging
from contextlib import asynccontextmanager

import psycopg
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import mongo, pool
from .realtime import broadcaster
from .workers import Workers
from .errors import db_error_handler
from .routers import analytics, auth, bookings, control, events, guide, incidents, lab, me, public, reports, sim

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    pool.open(wait=True)
    broadcaster.start(get_settings().pg_dsn)
    workers = Workers()
    workers.start()
    yield
    workers.shutdown()
    await broadcaster.stop()
    pool.close()


app = FastAPI(title="TrailGuard API", version="1.0.0",
              description="Intelligent Trekker Safety Management Platform (PostgreSQL + MongoDB)",
              lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
app.add_exception_handler(psycopg.Error, db_error_handler)

for r in (auth, public, me, bookings, guide, reports, control, incidents, analytics, events, sim, lab):
    app.include_router(r.router)


@app.get("/api/health", tags=["public"])
def health():
    with pool.connection() as conn:
        conn.execute("SELECT 1")
    mongo().command("ping")
    return {"status": "ok", "postgres": "up", "mongodb": "up"}
