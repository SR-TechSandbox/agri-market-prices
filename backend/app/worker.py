import time
import sys
from datetime import date, datetime, timedelta, timezone
from apscheduler.schedulers.blocking import BlockingScheduler
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.models import IngestionState
from app.services.ingestion import run_ingestion_for_date

def process_target_date(db: Session, target_date: date) -> bool:
    """
    Attempts to ingest data for target_date with retries every 5 minutes for up to 2 hours (24 attempts max).
    Returns True if SUCCESS, False if FAILED after max attempts.
    """
    max_attempts = 24
    retry_interval_seconds = 300  # 5 minutes

    for attempt_num in range(1, max_attempts + 1):
        print(f"Ingestion attempt {attempt_num}/{max_attempts} for target date {target_date}...")
        try:
            records_count = run_ingestion_for_date(target_date, db)
            if records_count > 0:
                print(f"Successfully ingested {records_count} records for {target_date}.")
                return True
            else:
                print(f"Zero records fetched for {target_date}.")
        except Exception as e:
            print(f"Error ingesting {target_date} on attempt {attempt_num}: {e}")

        if attempt_num < max_attempts:
            print(f"Retrying in 5 minutes...")
            time.sleep(retry_interval_seconds)

    print(f"Max attempts ({max_attempts}) reached for {target_date}. Marked as FAILED.")
    return False

def scheduled_job():
    print(f"[{datetime.now()}] Starting scheduled daily ingestion worker...")
    db = SessionLocal()
    try:
        today = date.today()
        yesterday = today - timedelta(days=1)

        # Target dates: yesterday + any FAILED dates from the last 14 days
        failed_states = db.query(IngestionState).filter(
            IngestionState.status == 'FAILED',
            IngestionState.target_date >= today - timedelta(days=14),
            IngestionState.target_date < today
        ).all()

        target_dates = [yesterday]
        for fs in failed_states:
            if fs.target_date not in target_dates:
                target_dates.append(fs.target_date)

        target_dates.sort()
        print(f"Target dates to process/backfill: {target_dates}")

        for target_date in target_dates:
            existing = db.query(IngestionState).filter_by(target_date=target_date).first()
            if existing and existing.status == 'SUCCESS':
                print(f"Date {target_date} is already marked SUCCESS. Skipping.")
                continue

            success = process_target_date(db, target_date)
            if not success:
                print(f"Date {target_date} failed after retries.")

    except Exception as e:
        print(f"Error in scheduled ingestion job: {e}")
    finally:
        db.close()
    print(f"[{datetime.now()}] Daily ingestion worker finished cycle.")

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--run-now":
        print("Running ingestion immediately (--run-now)...")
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
                print(f"Running single-day ingestion for specified date: {d}")
                process_target_date(db, d)
            else:
                scheduled_job()
        finally:
            db.close()
        sys.exit(0)

    scheduler = BlockingScheduler()
    # Schedule cron job at 08:00 AM IST daily (or server time, adjust timezone if needed)
    scheduler.add_job(scheduled_job, 'cron', hour=8, minute=0)
    print("APScheduler worker started. Waiting for 08:00 AM daily schedule...")
    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        print("Worker stopped.")
