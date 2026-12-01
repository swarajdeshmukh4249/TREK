"""Trekker self-service: profile, medical info, emergency contacts, bookings."""
from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..db import tx
from ..security import Trekker

router = APIRouter(prefix="/api/me", tags=["trekker"])


class MedicalIn(BaseModel):
    conditions: list[str] = Field(default_factory=list, max_length=20)
    allergies: list[str] = Field(default_factory=list, max_length=20)
    medications: str | None = Field(None, max_length=500)
    has_asthma: bool = False
    has_heart_condition: bool = False
    resting_spo2: int | None = Field(None, ge=70, le=100)
    notes: str | None = Field(None, max_length=1000)


class ProfileIn(BaseModel):
    date_of_birth: date
    gender: Literal["male", "female", "other", "prefer_not_to_say"] | None = None
    blood_group: Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
    experience_level: Literal["beginner", "intermediate", "advanced"] = "beginner"
    city: str | None = Field(None, max_length=80)
    medical: MedicalIn


class ContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    relation: str = Field(min_length=2, max_length=40)
    phone: str = Field(pattern=r"^\+?[0-9]{10,14}$")


@router.get("/profile")
def get_profile(user: Trekker):
    with tx(user.id, user.role) as conn:
        profile = conn.execute("SELECT * FROM trekker_profiles WHERE user_id = %s", (user.id,)).fetchone()
        medical = conn.execute("SELECT * FROM medical_info WHERE user_id = %s", (user.id,)).fetchone()
        contacts = conn.execute(
            "SELECT * FROM emergency_contacts WHERE user_id = %s ORDER BY is_primary DESC, contact_id",
            (user.id,)).fetchall()
    return {"profile": profile, "medical": medical, "contacts": contacts}


@router.put("/profile")
def save_profile(body: ProfileIn, user: Trekker):
    m = body.medical
    with tx(user.id, user.role) as conn:
        conn.execute(
            """INSERT INTO trekker_profiles (user_id, date_of_birth, gender, blood_group, experience_level, city)
               VALUES (%s,%s,%s,%s,%s,%s)
               ON CONFLICT (user_id) DO UPDATE SET date_of_birth = EXCLUDED.date_of_birth,
                   gender = EXCLUDED.gender, blood_group = EXCLUDED.blood_group,
                   experience_level = EXCLUDED.experience_level, city = EXCLUDED.city""",
            (user.id, body.date_of_birth, body.gender, body.blood_group, body.experience_level, body.city))
        conn.execute(
            """INSERT INTO medical_info (user_id, conditions, allergies, medications, has_asthma,
                                         has_heart_condition, resting_spo2, notes)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
               ON CONFLICT (user_id) DO UPDATE SET conditions = EXCLUDED.conditions,
                   allergies = EXCLUDED.allergies, medications = EXCLUDED.medications,
                   has_asthma = EXCLUDED.has_asthma, has_heart_condition = EXCLUDED.has_heart_condition,
                   resting_spo2 = EXCLUDED.resting_spo2, notes = EXCLUDED.notes""",
            (user.id, [c.strip() for c in m.conditions if c.strip()], [a.strip() for a in m.allergies if a.strip()],
             m.medications, m.has_asthma, m.has_heart_condition, m.resting_spo2, m.notes))
    return get_profile(user)


@router.post("/contacts", status_code=201)
def add_contact(body: ContactIn, user: Trekker):
    with tx(user.id, user.role) as conn:
        if not conn.execute("SELECT 1 FROM trekker_profiles WHERE user_id = %s", (user.id,)).fetchone():
            raise HTTPException(422, "Save your profile first")
        return conn.execute(
            "INSERT INTO emergency_contacts (user_id, name, relation, phone) VALUES (%s,%s,%s,%s) RETURNING *",
            (user.id, body.name, body.relation, body.phone)).fetchone()


@router.post("/contacts/{contact_id}/primary")
def make_primary(contact_id: int, user: Trekker):
    with tx(user.id, user.role) as conn:
        # clear the old primary first: the partial unique index allows only one
        conn.execute("UPDATE emergency_contacts SET is_primary = false WHERE user_id = %s AND is_primary", (user.id,))
        row = conn.execute("UPDATE emergency_contacts SET is_primary = true WHERE contact_id = %s AND user_id = %s "
                           "RETURNING contact_id", (contact_id, user.id)).fetchone()
        if not row:
            raise HTTPException(404, "Contact not found")
    return {"ok": True}


@router.delete("/contacts/{contact_id}", status_code=204)
def delete_contact(contact_id: int, user: Trekker):
    with tx(user.id, user.role) as conn:
        row = conn.execute("DELETE FROM emergency_contacts WHERE contact_id = %s AND user_id = %s "
                           "RETURNING is_primary", (contact_id, user.id)).fetchone()
        if not row:
            raise HTTPException(404, "Contact not found")
        if row["is_primary"]:  # promote the next contact so bookings stay valid
            conn.execute("""UPDATE emergency_contacts SET is_primary = true WHERE contact_id =
                              (SELECT contact_id FROM emergency_contacts WHERE user_id = %s ORDER BY contact_id LIMIT 1)""",
                         (user.id,))


@router.get("/bookings")
def my_bookings(user: Trekker):
    with tx(user.id, user.role) as conn:
        return conn.execute(
            """SELECT b.booking_id, b.status, b.booked_at, tb.batch_id, tb.start_time, tb.end_time,
                      tb.status AS batch_status, tb.price_inr, t.name AS trek_name, t.slug, t.difficulty,
                      t.max_altitude_m, u.full_name AS guide_name,
                      (SELECT COUNT(*) FROM checkins c WHERE c.booking_id = b.booking_id)::int AS checkins,
                      (SELECT COUNT(*) FROM checkpoints cp WHERE cp.trek_id = t.trek_id)::int AS total_checkpoints
               FROM bookings b
               JOIN trek_batches tb ON tb.batch_id = b.batch_id
               JOIN treks t ON t.trek_id = tb.trek_id
               JOIN users u ON u.user_id = tb.guide_id
               WHERE b.trekker_id = %s
               ORDER BY tb.start_time DESC""", (user.id,)).fetchall()


@router.get("/active")
def active_trek(user: Trekker):
    """The trek this user is on right now, with progress and live safety status."""
    with tx(user.id, user.role) as conn:
        b = conn.execute(
            """SELECT * FROM v_active_trekkers WHERE trekker_id = %s LIMIT 1""", (user.id,)).fetchone()
        if not b:
            return None
        checkpoints = conn.execute(
            """SELECT s.*, c.checked_in_at, b.start_time + make_interval(mins => s.cumulative_minutes) AS expected_at
               FROM v_checkpoint_schedule s
               JOIN bookings bk ON bk.booking_id = %s
               JOIN trek_batches b ON b.batch_id = bk.batch_id
               LEFT JOIN checkins c ON c.booking_id = bk.booking_id AND c.checkpoint_id = s.checkpoint_id
               WHERE s.trek_id = %s ORDER BY s.seq_no""", (b["booking_id"], b["trek_id"])).fetchall()
        incidents = conn.execute(
            """SELECT incident_id, type, status, severity, opened_at FROM incidents
               WHERE booking_id = %s AND status NOT IN ('resolved', 'false_alarm')""",
            (b["booking_id"],)).fetchall()
    return {"booking": b, "checkpoints": checkpoints, "open_incidents": incidents}
