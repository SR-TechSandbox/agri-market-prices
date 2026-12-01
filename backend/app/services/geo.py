import math
from typing import Dict, List, Optional, Tuple
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.models import KarnatakaPincode, APMCMarket


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance between two lat/lon points in kilometers."""
    radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(radius_km * c, 2)


def compute_distance_km(
    lat1: Optional[float],
    lon1: Optional[float],
    lat2: Optional[float],
    lon2: Optional[float],
) -> Optional[float]:
    """Safely compute haversine distance in km when all coordinates are present."""
    if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
        return None
    return haversine_km(float(lat1), float(lon1), float(lat2), float(lon2))


def get_pincode_coordinates(
    db: Session,
    pincode: Optional[str],
    pincode_cache: Optional[dict] = None,
) -> Optional[Tuple[float, float]]:
    """Resolve a 6-digit pincode to (latitude, longitude) using cache, pincodes table, or APMC markets."""
    if not pincode:
        return None
    clean_pin = pincode.strip()
    if not clean_pin:
        return None

    if pincode_cache and clean_pin in pincode_cache:
        cached = pincode_cache[clean_pin]
        lat = cached.get("latitude")
        lon = cached.get("longitude")
        if lat is not None and lon is not None:
            return float(lat), float(lon)

    pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == clean_pin).first()
    if pin and pin.latitude is not None and pin.longitude is not None:
        return float(pin.latitude), float(pin.longitude)

    apmc = db.query(APMCMarket).filter(APMCMarket.pincode == clean_pin).first()
    if apmc and apmc.latitude is not None and apmc.longitude is not None:
        return float(apmc.latitude), float(apmc.longitude)

    return None


def get_market_distances_by_pincode(
    db: Session,
    pincode: Optional[str],
    market_names: Optional[List[str]] = None,
    pincode_cache: Optional[dict] = None,
) -> Dict[str, float]:
    """
    Compute distance in km from a customer's pincode to APMC markets using PostGIS ST_Distance,
    falling back to haversine calculation from latitude/longitude when needed.
    """
    coords = get_pincode_coordinates(db, pincode, pincode_cache)
    if not coords:
        return {}

    pin_lat, pin_lon = coords
    distances: Dict[str, float] = {}

    try:
        query = text("""
            SELECT market_name, latitude, longitude,
                   ST_Distance(
                       COALESCE(geom, ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography),
                       ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                   ) / 1000.0 AS distance_km
            FROM apmc_markets
        """)
        rows = db.execute(query, {"lon": pin_lon, "lat": pin_lat}).fetchall()
        for m_name, m_lat, m_lon, dist_km in rows:
            if not m_name:
                continue
            if dist_km is not None:
                distances[m_name] = round(float(dist_km), 2)
            else:
                fallback = compute_distance_km(pin_lat, pin_lon, m_lat, m_lon)
                if fallback is not None:
                    distances[m_name] = fallback
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass
        markets = db.query(APMCMarket).all()
        for m in markets:
            if not m.market_name:
                continue
            fallback = compute_distance_km(pin_lat, pin_lon, m.latitude, m.longitude)
            if fallback is not None:
                distances[m.market_name] = fallback

    if market_names:
        requested = {name.strip().lower() for name in market_names if name}
        return {
            name: dist
            for name, dist in distances.items()
            if name.strip().lower() in requested
        }

    return distances


def lookup_market_distance(distances: Dict[str, float], market_name: Optional[str]) -> Optional[float]:
    """Look up a market's distance by exact name or case-insensitive trimmed match."""
    if not market_name or not distances:
        return None
    if market_name in distances:
        return distances[market_name]
    target = market_name.strip().lower()
    for name, dist in distances.items():
        if name.strip().lower() == target:
            return dist
    return None


def resolve_pincode_to_apmc(db: Session, pincode: str, pincode_cache: dict = None):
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
    
    lat, lon = None, None
    if pincode_cache and pincode in pincode_cache:
        lat = pincode_cache[pincode]["latitude"]
        lon = pincode_cache[pincode]["longitude"]
    else:
        # 2. Find pincode geometry
        pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == pincode).first()
        if pin:
            lat = pin.latitude
            lon = pin.longitude

    if lat is None or lon is None:
        return None

    # 3. Use PostGIS KNN (<->) to find nearest APMC
    query = text("""
        SELECT market_id, market_name, district_name, pincode, latitude, longitude,
               ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000.0 AS distance_km
        FROM apmc_markets
        ORDER BY geom <-> ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)
        LIMIT 1;
    """)
    res = db.execute(query, {"lon": lon, "lat": lat}).fetchone()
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
