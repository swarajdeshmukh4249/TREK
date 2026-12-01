"""Turns database errors into clean HTTP responses.

Business rules live in PostgreSQL and raise custom SQLSTATEs (TG001...);
this module maps them to status codes so the API never leaks raw SQL errors.
"""
import logging

import psycopg
from fastapi import Request
from fastapi.responses import JSONResponse

log = logging.getLogger("trailguard")

_TG_STATUS = {
    "TG001": 404, "TG006": 404, "TG030": 404,
    "TG002": 409, "TG003": 409, "TG004": 409, "TG021": 409, "TG022": 409,
    "TG031": 409, "TG032": 409, "TG033": 409,
    "TG005": 422, "TG020": 422, "TG040": 422,
    "TG041": 403,
}
_PG_STATUS = {
    "23505": (409, "That record already exists"),          # unique_violation
    "23P01": (409, "That conflicts with an existing schedule"),  # exclusion_violation
    "23514": (422, "A value is outside the allowed range"),  # check_violation
    "23503": (422, "A referenced record does not exist"),    # foreign_key_violation
    "23502": (422, "A required value is missing"),           # not_null_violation
    "22P02": (422, "Invalid value"),                          # invalid_text_representation
    "42501": (403, "You don't have access to that"),          # insufficient_privilege / RLS
}
_FRIENDLY_UNIQUE = {
    "uq_users_email_lower": "An account with this e-mail already exists",
    "bookings_batch_id_trekker_id_key": "You are already booked on this batch",
}


async def db_error_handler(_: Request, exc: psycopg.Error) -> JSONResponse:
    code = exc.sqlstate or ""
    diag = exc.diag
    if code in _TG_STATUS:
        return JSONResponse({"detail": diag.message_primary, "code": code}, _TG_STATUS[code])
    if code in _PG_STATUS:
        status, message = _PG_STATUS[code]
        message = _FRIENDLY_UNIQUE.get(diag.constraint_name or "", message)
        return JSONResponse({"detail": message, "code": code}, status)
    log.exception("Unhandled database error", exc_info=exc)
    return JSONResponse({"detail": "Database error"}, 500)
