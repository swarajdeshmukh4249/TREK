# Normalization Notes

All tables are in **3NF**, and every table with a single candidate key is also
in **BCNF**. Key decisions:

## 1NF
- Every column holds a single value. Postgres arrays (`conditions`, `allergies`,
  `certifications`) are used only for short tag lists that are never joined on.
  They are read and written as a whole, so they behave as one value (a
  documented, deliberate trade-off backed by a GIN index for searches).

## 2NF
- Composite keys exist only on `checkins (checkin_id, checked_in_at)`, which is
  forced by partitioning. `checkin_id` alone is unique, so no column depends on
  only part of the key.

## 3NF / BCNF decisions
| Possible anomaly | Fix |
|---|---|
| Region name and state repeated in every trek | `regions` table; `treks.region_id` FK |
| Trek details repeated per date | `trek_batches` holds date, guide and capacity; trek facts stay in `treks` |
| Trekker data repeated per booking | `bookings` stores only the two FKs and the booking state |
| Live GPS/risk data updated every few seconds inside `bookings` | `trekker_status` (1:1) so hot writes don't touch the booking row |
| Medical data mixed with profile | `medical_info` (1:1): separate security policy for sensitive data |
| Role-specific attributes as nullable columns on `users` | ISA split: `trekker_profiles`, `guides`, `rescuers` |
| Rescue team details copied into each assignment | `incident_assignments` stores FKs plus facts about that assignment only |

## Functional dependencies (examples)
- `user_id → full_name, email, phone, role`; `lower(email) → user_id` (candidate key)
- `trek_id → name, slug, region_id, difficulty, max_altitude_m`; `slug → trek_id`
- `(trek_id, seq_no) → checkpoint_id, name, lat, lng, altitude_m`
- `batch_id → trek_id, guide_id, start_time, end_time, capacity`
- `(batch_id, trekker_id) → booking_id, status`

## Controlled redundancy (documented)
| Column | Why it exists | How it stays correct |
|---|---|---|
| `trek_batches.seats_booked` | Fast "seats left" without counting bookings | Updated only inside the `book_trek()` / `cancel_booking()` transactions; `CHECK (seats_booked <= capacity)` |
| `trekker_status.risk_band` | Fast colour filter on the map | `GENERATED ALWAYS AS ... STORED` from `risk_score`, so it can never disagree |
