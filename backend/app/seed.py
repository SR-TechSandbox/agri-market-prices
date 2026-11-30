import os
import pandas as pd
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert
from app.database import SessionLocal, engine
from app.models import APMCMarket, KarnatakaPincode, MandiPrice
from geoalchemy2.elements import WKTElement
from datetime import datetime

def seed_apmc_markets(db: Session, csv_path: str = "/data/karnataka_apmc_geocoded_v3.csv"):
    if not os.path.exists(csv_path):
        # Fallback to local relative path if /data doesn't exist
        csv_path = "data/karnataka_apmc_geocoded_v3.csv"
    
    if not os.path.exists(csv_path):
        print(f"APMC CSV not found at {csv_path}, skipping.")
        return

    df = pd.read_csv(csv_path)
    print(f"Seeding {len(df)} APMC markets from {csv_path}...")
    for _, row in df.iterrows():
        market_id = int(row['market_id'])
        existing = db.query(APMCMarket).filter_by(market_id=market_id).first()
        lat = float(row['latitude'])
        lon = float(row['longitude'])
        wkt_geom = f"POINT({lon} {lat})"
        
        if existing:
            existing.market_name = row['market_name']
            existing.district_name = row['district_name']
            existing.pincode = str(row.get('pincode', ''))
            existing.apmc_address = row.get('apmc_address', '')
            existing.latitude = lat
            existing.longitude = lon
            existing.geom = WKTElement(wkt_geom, srid=4326)
        else:
            market = APMCMarket(
                market_id=market_id,
                market_name=row['market_name'],
                district_name=row['district_name'],
                pincode=str(row.get('pincode', '')),
                apmc_address=row.get('apmc_address', ''),
                latitude=lat,
                longitude=lon,
                geom=WKTElement(wkt_geom, srid=4326)
            )
            db.add(market)
    db.commit()
    print("APMC markets seeded successfully.")

def seed_pincodes(db: Session, csv_path: str = "/data/karnataka_pincodes.csv"):
    if not os.path.exists(csv_path):
        csv_path = "data/karnataka_pincodes.csv"
    
    if not os.path.exists(csv_path):
        print(f"Pincodes CSV not found at {csv_path}, skipping.")
        return

    df = pd.read_csv(csv_path)
    print(f"Seeding {len(df)} Karnataka pincodes from {csv_path}...")
    for _, row in df.iterrows():
        pincode = str(row['pincode']).zfill(6)
        existing = db.query(KarnatakaPincode).filter_by(pincode=pincode).first()
        lat = float(row['latitude'])
        lon = float(row['longitude'])
        wkt_geom = f"POINT({lon} {lat})"
        
        if existing:
            existing.office_name = row['office_name']
            existing.district = row['district']
            existing.latitude = lat
            existing.longitude = lon
            existing.geom = WKTElement(wkt_geom, srid=4326)
        else:
            pin = KarnatakaPincode(
                pincode=pincode,
                office_name=row['office_name'],
                district=row['district'],
                latitude=lat,
                longitude=lon,
                geom=WKTElement(wkt_geom, srid=4326)
            )
            db.add(pin)
    db.commit()
    print("Karnataka pincodes seeded successfully.")

def seed_mandi_prices(db: Session, csv_path: str = "/data/karnataka_mandi.csv"):
    if not os.path.exists(csv_path):
        csv_path = "data/karnataka_mandi.csv"
    
    if not os.path.exists(csv_path):
        print(f"Mandi prices CSV not found at {csv_path}, skipping.")
        return

    df = pd.read_csv(csv_path)
    print(f"Seeding {len(df)} Mandi price records from {csv_path}...")
    
    # Map (district_name, market_name) to market_id
    markets = db.query(APMCMarket).all()
    market_map = {(m.district_name.strip(), m.market_name.strip()): m.market_id for m in markets}

    batch_size = 5000
    batch = []

    for _, row in df.iterrows():
        arr_date_str = str(row['Arrival_Date']).strip()
        try:
            arr_date = datetime.strptime(arr_date_str, "%d/%m/%Y").date()
        except ValueError:
            try:
                arr_date = datetime.strptime(arr_date_str, "%Y-%m-%d").date()
            except ValueError:
                continue

        district = str(row['District']).strip()
        market_name = str(row['Market']).strip()
        commodity = str(row['Commodity']).strip()
        
        variety = row.get('Variety')
        variety = str(variety).strip() if pd.notna(variety) else None
        
        grade = row.get('Grade')
        grade = str(grade).strip() if pd.notna(grade) else None
        
        state = row.get('State', 'Karnataka')
        state = str(state).strip() if pd.notna(state) else 'Karnataka'
        
        min_price = row.get('Min_Price')
        min_price = float(min_price) if pd.notna(min_price) else None
        
        max_price = row.get('Max_Price')
        max_price = float(max_price) if pd.notna(max_price) else None
        
        modal_price = row.get('Modal_Price')
        modal_price = float(modal_price) if pd.notna(modal_price) else None

        market_id = market_map.get((district, market_name))

        record = {
            'arrival_date': arr_date,
            'state': state,
            'district': district,
            'market_name': market_name,
            'market_id': market_id,
            'commodity': commodity,
            'variety': variety,
            'grade': grade,
            'min_price': min_price,
            'max_price': max_price,
            'modal_price': modal_price
        }
        batch.append(record)

        if len(batch) >= batch_size:
            stmt = insert(MandiPrice).values(batch)
            stmt = stmt.on_conflict_do_nothing(
                constraint='uq_mandi_price_record'
            )
            db.execute(stmt)
            db.commit()
            batch = []

    if batch:
        stmt = insert(MandiPrice).values(batch)
        stmt = stmt.on_conflict_do_nothing(
            constraint='uq_mandi_price_record'
        )
        db.execute(stmt)
        db.commit()

    print("Mandi prices seeded successfully.")

def run_all_seeds():
    db = SessionLocal()
    try:
        seed_apmc_markets(db)
        seed_pincodes(db)
        seed_mandi_prices(db)
        print("All database seeders completed successfully.")
    except Exception as e:
        db.rollback()
        print(f"Error during seeding: {e}")
        raise e
    finally:
        db.close()

if __name__ == "__main__":
    run_all_seeds()
