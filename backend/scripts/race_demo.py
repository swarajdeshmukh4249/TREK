"""Concurrency demo for the viva: two trekkers book the LAST seat at the same moment.

    backend/.venv/bin/python backend/scripts/race_demo.py

Round 1, naive code (read the seat count, check, write back) under READ
COMMITTED: both transactions see "1 seat left", both insert a booking, and
the second write overwrites the first (a lost update). The batch is oversold
and seats_booked is wrong.

Round 2, our book_trek() function: SELECT ... FOR UPDATE locks the batch row,
so the second transaction waits for the first to commit, then sees the batch
is full and gets error TG003.

Uses a temporary batch and deletes everything it created at the end.
"""
import os
import threading
import time
from datetime import datetime, timedelta, timezone

import psycopg

DSN = os.getenv("TG_SEED_PG_DSN", "dbname=trailguard")
BOLD, RED, GREEN, DIM, END = "\033[1m", "\033[31m", "\033[32m", "\033[2m", "\033[0m"


def setup(conn):
    """A capacity-1 batch far in the future and two trekkers with complete profiles."""
    trek_id, guide_id = conn.execute(
        "SELECT t.trek_id, g.user_id FROM treks t CROSS JOIN guides g ORDER BY t.trek_id, g.user_id LIMIT 1").fetchone()
    start = datetime.now(timezone.utc) + timedelta(days=900)
    batch_id = conn.execute(
        """INSERT INTO trek_batches (trek_id, guide_id, start_time, end_time, capacity, price_inr)
           VALUES (%s, %s, %s, %s, 1, 0) RETURNING batch_id""",
        (trek_id, guide_id, start, start + timedelta(hours=10))).fetchone()[0]
    trekkers = [r[0] for r in conn.execute(
        """SELECT u.user_id FROM users u JOIN medical_info m USING (user_id)
           WHERE EXISTS (SELECT 1 FROM emergency_contacts c WHERE c.user_id = u.user_id AND c.is_primary)
           ORDER BY u.user_id LIMIT 2""").fetchall()]
    conn.commit()
    return batch_id, trekkers


def reset(conn, batch_id):
    conn.execute("DELETE FROM bookings WHERE batch_id = %s", (batch_id,))
    conn.execute("UPDATE trek_batches SET seats_booked = 0 WHERE batch_id = %s", (batch_id,))
    conn.commit()


def report(conn, batch_id, label):
    bookings, seats, cap = conn.execute(
        """SELECT (SELECT COUNT(*) FROM bookings WHERE batch_id = %s AND status = 'confirmed'),
                  seats_booked, capacity FROM trek_batches WHERE batch_id = %s""", (batch_id, batch_id)).fetchone()
    ok = bookings <= cap and seats == bookings
    colour = GREEN if ok else RED
    print(f"  {colour}{BOLD}{label}: {bookings} booking(s) for {cap} seat, seats_booked = {seats}"
          f" -> {'CORRECT' if ok else 'OVERSOLD + LOST UPDATE'}{END}")
    conn.commit()


def naive_booking(batch_id, trekker_id, barrier, log):
    with psycopg.connect(DSN) as c:
        seats, cap = c.execute("SELECT seats_booked, capacity FROM trek_batches WHERE batch_id = %s",
                               (batch_id,)).fetchone()          # plain read, no lock
        barrier.wait()                                           # both have now read "0 of 1 booked"
        if seats < cap:
            time.sleep(0.2)                                      # "processing payment"
            c.execute("INSERT INTO bookings (batch_id, trekker_id) VALUES (%s, %s)", (batch_id, trekker_id))
            c.execute("UPDATE trek_batches SET seats_booked = %s WHERE batch_id = %s", (seats + 1, batch_id))
            c.commit()
            log.append(f"trekker {trekker_id}: saw {seats}/{cap} booked -> booked")


def safe_booking(batch_id, trekker_id, barrier, log):
    with psycopg.connect(DSN) as c:
        c.execute("SELECT set_config('app.role', 'system', false)")
        barrier.wait()
        t0 = time.perf_counter()
        try:
            c.execute("SELECT book_trek(%s, %s)", (batch_id, trekker_id))
            time.sleep(0.3)                                      # hold the row lock a moment before committing
            c.commit()
            log.append(f"trekker {trekker_id}: booked (waited {time.perf_counter() - t0:.2f}s)")
        except psycopg.Error as e:
            c.rollback()
            log.append(f"trekker {trekker_id}: {e.sqlstate} '{e.diag.message_primary}' "
                       f"(waited {time.perf_counter() - t0:.2f}s for the lock)")


def run(fn, batch_id, trekkers):
    barrier, log = threading.Barrier(2), []
    threads = [threading.Thread(target=fn, args=(batch_id, t, barrier, log)) for t in trekkers]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    for line in log:
        print(f"  {DIM}{line}{END}")


def main():
    with psycopg.connect(DSN) as conn:
        batch_id, trekkers = setup(conn)
        try:
            print(f"\n{BOLD}Two trekkers try to book the LAST seat of batch {batch_id} at the same instant{END}\n")
            print(f"{BOLD}Round 1: naive read-check-write (no lock){END}")
            run(naive_booking, batch_id, trekkers)
            report(conn, batch_id, "Result")
            reset(conn, batch_id)
            print(f"\n{BOLD}Round 2: book_trek() with SELECT ... FOR UPDATE{END}")
            run(safe_booking, batch_id, trekkers)
            report(conn, batch_id, "Result")
        finally:
            conn.rollback()
            conn.execute("DELETE FROM bookings WHERE batch_id = %s", (batch_id,))
            conn.execute("DELETE FROM trek_batches WHERE batch_id = %s", (batch_id,))
            conn.commit()
            print(f"\n{DIM}Temporary batch {batch_id} removed.{END}\n")


if __name__ == "__main__":
    main()
