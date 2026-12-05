import time
import sys
from datetime import date, datetime, timedelta, timezone
from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.models import IngestionState
from app.services.ingestion import run_ingestion_for_date

IST = timezone(timedelta(hours=5, minutes=30))


def process_target_date(db: Session, target_date: date) -> bool:
    """
    Attempts to ingest data for target_date with retries every 5 minutes for up to 2 hours (24 attempts max).
    Returns True if SUCCESS, False if FAILED after max attempts.
    """
    max_attempts = 24
    retry_interval_seconds = 300  # 5 minutes

    for attempt_num in range(1, max_attempts + 1):
        print(f"Ingestion attempt {attempt_num}/{max_attempts} for target date {target_date}...", flush=True)
        try:
            records_count = run_ingestion_for_date(target_date, db)
            if records_count > 0:
                print(f"Successfully ingested {records_count} records for {target_date}.", flush=True)
                return True
            else:
                print(f"Zero records fetched for {target_date}.", flush=True)
        except Exception as e:
            db.rollback()
            print(f"Error ingesting {target_date} on attempt {attempt_num}: {e}", flush=True)

        if attempt_num < max_attempts:
            print("Retrying in 5 minutes...", flush=True)
            time.sleep(retry_interval_seconds)

    print(f"Max attempts ({max_attempts}) reached for {target_date}. Marked as FAILED.", flush=True)
    return False

def scheduled_job():
    print(f"[{datetime.now(IST)}] Starting scheduled daily ingestion worker...", flush=True)
    db = SessionLocal()
    try:
        today = datetime.now(IST).date()
        last_7_days = [today - timedelta(days=offset) for offset in range(7, 0, -1)]

        successful_rows = db.query(IngestionState.target_date).filter(
            IngestionState.target_date.in_(last_7_days),
            IngestionState.status == 'SUCCESS'
        ).all()
        successful_dates = {row[0] for row in successful_rows}

        target_dates = [d for d in last_7_days if d not in successful_dates]
        print(f"Target dates to process/backfill: {target_dates}", flush=True)

        for target_date in target_dates:
            success = process_target_date(db, target_date)
            if not success:
                print(f"Date {target_date} failed after retries.", flush=True)

    except Exception as e:
        print(f"Error in scheduled ingestion job: {e}", flush=True)
    finally:
        db.close()
    print(f"[{datetime.now(IST)}] Daily ingestion worker finished cycle.", flush=True)

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--run-now":
        print("Running ingestion immediately (--run-now)...", flush=True)
        target_date_str = None
        if "--date" in sys.argv:
            try:
                date_idx = sys.argv.index("--date")
                if date_idx + 1 < len(sys.argv):
                    target_date_str = sys.argv[date_idx + 1]
            except ValueError:
                pass

        db = SessionLocal()
        try:
            if target_date_str:
                d = datetime.strptime(target_date_str, "%Y-%m-%d").date()
                print(f"Running single-day ingestion for specified date: {d}", flush=True)
                process_target_date(db, d)
            else:
                scheduled_job()
        finally:
            db.close()
        sys.exit(0)

    scheduler = BlockingScheduler(timezone="Asia/Kolkata")
    # Schedule cron job at 08:00 AM IST daily
    scheduler.add_job(scheduled_job, 'cron', hour=8, minute=0)
    print("APScheduler worker started. Waiting for 08:00 AM IST daily schedule...", flush=True)
    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        print("Worker stopped.", flush=True)
