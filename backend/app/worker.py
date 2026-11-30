import time
import sys
from apscheduler.schedulers.blocking import BlockingScheduler

def scheduled_job():
    print("Running scheduled daily ingestion worker...")

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--run-now":
        print("Running ingestion immediately (--run-now)...")
        scheduled_job()
        sys.exit(0)

    scheduler = BlockingScheduler()
    scheduler.add_job(scheduled_job, 'cron', hour=8, minute=0)
    print("APScheduler worker started. Waiting for 08:00 AM IST daily schedule...")
    try:
        scheduler.start()
    except (KeyboardInterrupt, SystemExit):
        print("Worker stopped.")
