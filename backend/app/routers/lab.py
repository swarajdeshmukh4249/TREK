"""DB Lab: run the showcase queries (and ad-hoc read-only SQL) from the website.

Safety: SQL runs as `trailguard_readonly` (SELECT-only grants, no medical or
contact data, default_transaction_read_only = on, statement_timeout = 5 s),
inside a READ ONLY transaction, one statement at a time.
"""
import json
import re
import time
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import psycopg
from fastapi import APIRouter, HTTPException
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field

from ..config import get_settings
from ..db import mongo
from ..lab_queries import MONGO_QUERIES, SQL_QUERIES
from ..security import Admin
from ..services.mongo_utils import clean

router = APIRouter(prefix="/api/lab", tags=["db lab"])
MAX_ROWS = 300

_ro_pool: ConnectionPool | None = None


def ro_pool() -> ConnectionPool:
    global _ro_pool
    if _ro_pool is None:
        _ro_pool = ConnectionPool(get_settings().pg_readonly_dsn, min_size=1, max_size=3, open=True)
    return _ro_pool


def _cell(v: Any) -> Any:
    if isinstance(v, Decimal):
        return float(v)
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, timedelta):
        return str(v)
    if isinstance(v, (list, tuple)):
        return [_cell(x) for x in v]
    if v is None or isinstance(v, (int, float, str, bool, dict)):
        return v
    return str(v)


def _plan_nodes(node: dict, depth: int = 0, out: list | None = None) -> list[dict]:
    """Flatten an EXPLAIN (FORMAT JSON) tree into rows for the UI."""
    out = [] if out is None else out
    out.append({
        "depth": depth, "node": node.get("Node Type"),
        "relation": node.get("Relation Name"), "index": node.get("Index Name"),
        "filter": node.get("Filter") or node.get("Index Cond") or node.get("Hash Cond") or node.get("Join Filter"),
        "rows": node.get("Actual Rows"), "loops": node.get("Actual Loops"),
        "ms": node.get("Actual Total Time"), "cost": node.get("Total Cost"),
    })
    for child in node.get("Plans", []):
        _plan_nodes(child, depth + 1, out)
    return out


def run_sql(sql: str, explain: bool, settings: dict[str, str] | None = None) -> dict:
    body = sql.strip().rstrip(";").strip()
    if not body:
        raise HTTPException(422, "Empty query")
    if ";" in re.sub(r"'[^']*'", "", body):
        raise HTTPException(422, "Run one statement at a time")
    try:
        with ro_pool().connection() as conn:
            conn.read_only = True
            with conn.transaction():
                conn.execute("SELECT set_config('app.role', 'analyst', true)")
                for name, value in (settings or {}).items():   # planner switches, this transaction only
                    conn.execute("SELECT set_config(%s, %s, true)", (name, value))
                started = time.perf_counter()
                cur = conn.cursor(row_factory=dict_row)
                cur.execute(body)
                rows = cur.fetchmany(MAX_ROWS) if cur.description else []
                elapsed = (time.perf_counter() - started) * 1000
                columns = [d.name for d in cur.description] if cur.description else []
                total = cur.rowcount
                plan = None
                if explain:
                    raw = conn.execute(f"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) {body}").fetchone()[0][0]
                    plan = {"nodes": _plan_nodes(raw["Plan"]), "planning_ms": raw.get("Planning Time"),
                            "execution_ms": raw.get("Execution Time")}
    except psycopg.Error as e:
        return {"ok": False, "error": e.diag.message_primary or str(e), "sqlstate": e.sqlstate,
                "hint": e.diag.message_hint}
    return {"ok": True, "columns": columns, "rows": [{k: _cell(v) for k, v in r.items()} for r in rows],
            "row_count": total, "truncated": total > MAX_ROWS, "ms": round(elapsed, 2), "plan": plan}


def run_mongo(q: dict) -> dict:
    db = mongo()
    col = db[q["collection"]]
    pipeline = q["pipeline"]
    if pipeline == "VALIDATOR":
        bad = {"trek_id": 1, "title": "x", "created_at": datetime.now(timezone.utc)}
        try:
            res = col.insert_one(bad)
            col.delete_one({"_id": res.inserted_id})
            return {"ok": False, "error": "Document was accepted (validator missing!)"}
        except Exception as e:  # WriteError from the validator
            details = getattr(e, "details", {}) or {}
            return {"ok": True, "columns": ["result", "reason"], "ms": 0, "row_count": 1, "plan": None,
                    "rows": [{"result": "rejected by $jsonSchema",
                              "reason": details.get("errmsg", str(e).split(",")[0])}],
                    "pipeline_text": json.dumps(bad, default=str, indent=2)}
    if pipeline == "GEO_WITHIN":
        zone = db.weather_zones.find_one({"valid_from": {"$lte": datetime.now(timezone.utc)},
                                          "valid_to": {"$gt": datetime.now(timezone.utc)}})
        if not zone:
            return {"ok": True, "columns": ["note"], "rows": [{"note": "No active weather zone right now"}],
                    "ms": 0, "row_count": 1, "plan": None}
        pipeline = [
            {"$match": {"ts": {"$gte": datetime.now(timezone.utc) - timedelta(minutes=15)}}},
            {"$sort": {"ts": -1}},
            {"$group": {"_id": "$meta.booking_id", "loc": {"$first": "$loc"}, "altitude_m": {"$first": "$altitude_m"},
                        "ts": {"$first": "$ts"}}},
            {"$match": {"loc": {"$geoWithin": {"$geometry": zone["area"]}}}},
            {"$project": {"_id": 0, "booking_id": "$_id", "altitude_m": 1, "last_ping": "$ts",
                          "zone": {"$literal": zone["name"]}}},
        ]
    started = time.perf_counter()
    docs = [clean(d) for d in col.aggregate(pipeline)]
    elapsed = (time.perf_counter() - started) * 1000
    stages: list[str] = []
    try:
        exp = db.command("explain", {"aggregate": q["collection"], "pipeline": pipeline, "cursor": {}},
                         verbosity="queryPlanner")
        stages = list(dict.fromkeys(re.findall(r"'stage': '(\w+)'", str(exp))))
    except Exception:
        pass
    columns = list(dict.fromkeys(k for d in docs for k in d.keys()))
    return {"ok": True, "columns": columns, "rows": [{k: _cell(v) for k, v in d.items()} for d in docs],
            "row_count": len(docs), "ms": round(elapsed, 2),
            "plan": {"mongo_stages": stages} if stages else None,
            "pipeline_text": json.dumps(pipeline, default=str, indent=2)}


@router.get("/queries")
def catalogue(_: Admin):
    sql = [{**{k: v for k, v in q.items()}, "engine": "postgresql"} for q in SQL_QUERIES]
    mg = [{"id": q["id"], "title": q["title"], "concepts": q["concepts"], "description": q["description"],
           "engine": "mongodb", "collection": q["collection"],
           "sql": f"db.{q['collection']}.aggregate(" + (json.dumps(q["pipeline"], indent=2)
                                                       if isinstance(q["pipeline"], list) else
                                                       {"GEO_WITHIN": "/* built at run time from the active weather zone */",
                                                        "VALIDATOR": "/* insertOne({trek_id: 1, title: 'x'}) */"}[q["pipeline"]]) + ")"}
          for q in MONGO_QUERIES]
    return sql + mg


@router.post("/queries/{query_id}/run")
def run_catalogue(query_id: str, _: Admin, explain: bool = False):
    q = next((x for x in SQL_QUERIES if x["id"] == query_id), None)
    if q:
        return run_sql(q["sql"], explain or q.get("explain", False), q.get("settings"))
    m = next((x for x in MONGO_QUERIES if x["id"] == query_id), None)
    if m:
        return run_mongo(m)
    raise HTTPException(404, "Unknown query")


class SqlIn(BaseModel):
    sql: str = Field(min_length=1, max_length=5000)
    explain: bool = False


@router.post("/sql")
def playground(body: SqlIn, _: Admin):
    return run_sql(body.sql, body.explain)
