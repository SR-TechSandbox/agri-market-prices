from sqlalchemy.orm import Session
from sqlalchemy import text
from app.models import KarnatakaPincode, APMCMarket

def resolve_pincode_to_apmc(db: Session, pincode: str):
    # 1. Check if an APMC exists with this exact pincode
    apmc = db.query(APMCMarket).filter(APMCMarket.pincode == pincode).first()
    if apmc:
        return {
            "market_id": apmc.market_id,
            "market_name": apmc.market_name,
            "district_name": apmc.district_name,
            "pincode": apmc.pincode,
            "latitude": apmc.latitude,
            "longitude": apmc.longitude,
            "distance_km": 0.0
        }
    
    # 2. Find pincode geometry
    pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == pincode).first()
    if not pin:
        return None

    # 3. Use PostGIS KNN (<->) to find nearest APMC
    query = text("""
        SELECT market_id, market_name, district_name, pincode, latitude, longitude,
               ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000.0 AS distance_km
        FROM apmc_markets
        ORDER BY geom <-> ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)
        LIMIT 1;
    """)
    res = db.execute(query, {"lon": pin.longitude, "lat": pin.latitude}).fetchone()
    if res:
        return {
            "market_id": res[0],
            "market_name": res[1],
            "district_name": res[2],
            "pincode": res[3],
            "latitude": res[4],
            "longitude": res[5],
            "distance_km": round(float(res[6]), 2)
        }
    return None
