"""Registration and login. Password hashing and checking happen inside
PostgreSQL (pgcrypto bcrypt); the API never sees a password hash."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..db import tx
from ..security import User, create_token

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    phone: str = Field(pattern=r"^\+?[0-9]{10,14}$")
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    email: str
    password: str


def _session(user_id: int, role: str, name: str, email: str) -> dict:
    return {"token": create_token(user_id, role, name),
            "user": {"id": user_id, "role": role, "name": name, "email": email}}


@router.post("/register", status_code=201)
def register(body: RegisterIn):
    with tx() as conn:
        uid = conn.execute("SELECT register_user(%s, %s, %s, %s) AS id",
                           (body.full_name, body.email, body.phone, body.password)).fetchone()["id"]
    return _session(uid, "trekker", body.full_name.strip(), body.email.strip().lower())


@router.post("/login")
def login(body: LoginIn):
    with tx() as conn:
        row = conn.execute("SELECT * FROM authenticate_user(%s, %s)", (body.email, body.password)).fetchone()
    if not row:
        raise HTTPException(401, "Wrong e-mail or password")
    return _session(row["user_id"], row["role"], row["full_name"], row["email"])


@router.get("/me")
def me(user: User):
    with tx(user.id, user.role) as conn:
        row = conn.execute(
            """SELECT u.user_id AS id, u.full_name AS name, u.email, u.phone, u.role, u.created_at,
                      EXISTS (SELECT 1 FROM trekker_profiles p WHERE p.user_id = u.user_id) AS has_profile,
                      EXISTS (SELECT 1 FROM medical_info m WHERE m.user_id = u.user_id) AS has_medical,
                      EXISTS (SELECT 1 FROM emergency_contacts c WHERE c.user_id = u.user_id AND c.is_primary)
                          AS has_primary_contact,
                      (SELECT team_id FROM rescuers r WHERE r.user_id = u.user_id) AS team_id
               FROM users u WHERE u.user_id = %s""", (user.id,)).fetchone()
    row["ready_to_book"] = row["has_profile"] and row["has_medical"] and row["has_primary_contact"]
    return row
