import time
from datetime import date, datetime, timezone
from typing import Union
import requests
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert
from app.config import settings
from app.models import MandiPrice, APMCMarket, IngestionState
from app.database import SessionLocal


def _coerce_to_date(value: Union[date, datetime, str]) -> date:
    """Convert a DD/MM/YYYY or YYYY-MM-DD string (or datetime) into a datetime.date."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        clean = value.strip()
        for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d"):
            try:
                return datetime.strptime(clean, fmt).date()
            except ValueError:
                continue
        raise ValueError(f"Invalid target_date string '{value}'; expected DD/MM/YYYY or YYYY-MM-DD.")
    raise TypeError(f"Unsupported target_date type: {type(value).__name__}")


def run_ingestion_for_date(target_date: Union[date, datetime, str], db: Session = None) -> int:
    """
    Fetches commodity prices for target_date from data.gov.in API resource 35985678-0d79-46b4-9ed6-6f13308a1d24,
    filters for Karnataka, maps market_ids, upserts into mandi_prices, and updates ingestion_state.
    Returns the number of records successfully fetched and upserted.
    """
    target_date = _coerce_to_date(target_date)

    close_db = False
    if db is None:
        db = SessionLocal()
        close_db = True

    try:
        api_key = settings.DATA_GOV_API_KEY
        if not api_key:
            raise ValueError("DATA_GOV_API_KEY is not configured in environment.")

        url = "https://api.data.gov.in/resource/35985678-0d79-46b4-9ed6-6f13308a1d24"
        limit = 500
        offset = 0
        all_matched_records = []

        print(f"Fetching data from data.gov.in for target date: {target_date}...")

        max_retries = 3
        while True:
            params = {
                "api-key": api_key,
                "format": "json",
                "limit": limit,
                "offset": offset,
                "filters[State]": "Karnataka",
                "filters[Arrival_Date]": target_date.strftime("%d/%m/%Y"),
            }

            response = None
            for attempt in range(1, max_retries + 1):
                try:
                    response = requests.get(
                        url,
                        params=params,
                        headers={"User-Agent": "Mozilla/5.0"},
                        timeout=(10, 90),
                    )
                    response.raise_for_status()
                    break
                except (requests.exceptions.Timeout, requests.exceptions.RequestException) as req_err:
                    if (
                        isinstance(req_err, requests.exceptions.HTTPError)
                        and req_err.response is not None
                        and req_err.response.status_code not in (429, 500, 502, 503, 504)
                    ):
                        raise
                    if attempt >= max_retries:
                        raise
                    backoff_seconds = 2 * attempt
                    print(
                        f"Request attempt {attempt}/{max_retries} failed ({req_err}); retrying in {backoff_seconds}s..."
                    )
                    time.sleep(backoff_seconds)

            data = response.json()

            records = data.get("records", [])
            total = data.get("total", 0)

            if not records:
                break

            for rec in records:
                state = str(rec.get("state") or rec.get("State") or "").strip()
                if state.lower() != "karnataka":
                    continue

                arr_date_str = str(rec.get("arrival_date") or rec.get("Arrival_Date") or "").strip()
                arr_date = None
                for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d"):
                    try:
                        arr_date = datetime.strptime(arr_date_str, fmt).date()
                        break
                    except ValueError:
                        continue

                if arr_date == target_date or arr_date is None:
                    all_matched_records.append(rec)

            offset += len(records)
            if offset >= total or len(records) < limit:
                break

        print(f"Found {len(all_matched_records)} matching records for Karnataka on {target_date}.")

        if not all_matched_records:
            update_ingestion_state_record(db, target_date, status="FAILED", records=0, error="Zero records found for target date")
            return 0

        # Load APMC markets for market_id mapping
        markets = db.query(APMCMarket).all()
        market_map = {(m.district_name.strip().lower(), m.market_name.strip().lower()): m.market_id for m in markets}

        batch = []
        for rec in all_matched_records:
            district = str(rec.get("district") or rec.get("District") or "").strip()
            market_name = str(rec.get("market") or rec.get("Market") or rec.get("market_name") or rec.get("Market_Name") or "").strip()
            commodity = str(rec.get("commodity") or rec.get("Commodity") or "").strip()
            variety = rec.get("variety") or rec.get("Variety")
            variety = str(variety).strip() if variety else None
            grade = rec.get("grade") or rec.get("Grade")
            grade = str(grade).strip() if grade else None
            state = str(rec.get("state") or rec.get("State") or "Karnataka").strip()

            def to_float(val):
                if val is None or val == "" or val == "NA" or val == "NR":
                    return None
                try:
                    return float(val)
                except (ValueError, TypeError):
                    return None

            min_price = to_float(rec.get("min_price") or rec.get("Min_Price"))
            max_price = to_float(rec.get("max_price") or rec.get("Max_Price"))
            modal_price = to_float(rec.get("modal_price") or rec.get("Modal_Price"))

            market_id = market_map.get((district.lower(), market_name.lower()))

            batch.append({
                "arrival_date": target_date,
                "state": state,
                "district": district,
                "market_name": market_name,
                "market_id": market_id,
                "commodity": commodity,
                "variety": variety,
                "grade": grade,
                "min_price": min_price,
                "max_price": max_price,
                "modal_price": modal_price
            })

        # Deduplicate batch on uq_mandi_price_record columns, keeping the last occurrence
        deduped = {}
        for row in batch:
            key = (
                row["arrival_date"],
                row["district"],
                row["market_name"],
                row["commodity"],
                row["variety"],
                row["grade"],
            )
            deduped[key] = row
        batch = list(deduped.values())

        # Upsert in batches
        batch_size = 1000
        total_inserted = 0
        for i in range(0, len(batch), batch_size):
            chunk = batch[i:i+batch_size]
            stmt = insert(MandiPrice).values(chunk)
            stmt = stmt.on_conflict_do_update(
                constraint="uq_mandi_price_record",
                set_={
                    "min_price": stmt.excluded.min_price,
                    "max_price": stmt.excluded.max_price,
                    "modal_price": stmt.excluded.modal_price,
                    "market_id": stmt.excluded.market_id
                }
            )
            db.execute(stmt)
            db.commit()
            total_inserted += len(chunk)

        update_ingestion_state_record(db, target_date, status="SUCCESS", records=total_inserted, error=None)
        print(f"Successfully upserted {total_inserted} mandi price records for {target_date}.")
        return total_inserted

    except Exception as e:
        db.rollback()
        error_msg = str(e)
        print(f"Error during ingestion for {target_date}: {error_msg}")
        update_ingestion_state_record(db, target_date, status="FAILED", records=0, error=error_msg)
        raise e
    finally:
        if close_db:
            db.close()

def update_ingestion_state_record(
    db: Session,
    target_date: Union[date, datetime, str],
    status: str,
    records: int,
    error: str = None,
):
    target_date = _coerce_to_date(target_date)
    state = db.query(IngestionState).filter_by(target_date=target_date).first()
    now_utc = datetime.now(timezone.utc)
    if not state:
        state = IngestionState(
            target_date=target_date,
            status=status,
            attempts=1,
            records_fetched=records,
            last_attempt_at=now_utc,
            error_message=error
        )
        db.add(state)
    else:
        state.status = status
        state.attempts = (state.attempts or 0) + 1
        state.records_fetched = records
        state.last_attempt_at = now_utc
        state.error_message = error
    db.commit()
