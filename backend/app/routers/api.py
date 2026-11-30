from typing import List, Optional
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query, Request, File, UploadFile
from sqlalchemy.orm import Session
from sqlalchemy import func, text

from app.database import get_db
from app.models import APMCMarket, KarnatakaPincode, MandiPrice
from app.schemas import (
    MarketSchema,
    MandiPriceSchema,
    DashboardResponse,
    ResolvedMarketSchema,
    PriceComparisonItem,
    HighLowPriceRecord,
    CommodityComparisonResponse,
    AgentQueryRequest,
    AgentQueryResponse
)
from app.services.geo import resolve_pincode_to_apmc
from app.services.agent import run_agent_query, transcribe_audio

router = APIRouter(prefix="/api", tags=["API"])

@router.get("/health")
def health_check():
    return {"status": "ok"}

@router.get("/districts", response_model=List[str])
def get_districts(db: Session = Depends(get_db)):
    """List all Karnataka districts from APMC markets."""
    results = db.query(APMCMarket.district_name).distinct().order_by(APMCMarket.district_name).all()
    return [r[0] for r in results if r[0]]

@router.get("/markets", response_model=List[MarketSchema])
def get_markets(
    district: Optional[str] = Query(None, description="Filter markets by district name"),
    db: Session = Depends(get_db)
):
    """List APMC markets across Karnataka or filtered by district."""
    query = db.query(APMCMarket)
    if district:
        query = query.filter(APMCMarket.district_name.ilike(f"%{district}%"))
    markets = query.order_by(APMCMarket.market_name).all()
    return markets

@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard(
    request: Request,
    pincode: Optional[str] = Query(None, description="6-digit Karnataka pincode"),
    market_id: Optional[int] = Query(None, description="Specific market ID"),
    db: Session = Depends(get_db)
):
    """
    Resolve pincode to closest APMC (or use market_id) and return latest commodity prices.
    """
    pincode_cache = getattr(request.app.state, "pincode_cache", {})
    resolved_market = None
    distance_km = 0.0

    if market_id:
        market = db.query(APMCMarket).filter(APMCMarket.market_id == market_id).first()
        if not market:
            raise HTTPException(status_code=404, detail=f"Market with ID {market_id} not found")
        
        if pincode:
            resolved_pin = resolve_pincode_to_apmc(db, pincode, pincode_cache)
            if resolved_pin:
                # Calculate distance between pincode and this specific market
                pin_coords = pincode_cache.get(pincode)
                lat, lon = None, None
                if pin_coords:
                    lat, lon = pin_coords["latitude"], pin_coords["longitude"]
                else:
                    pin_obj = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == pincode).first()
                    if pin_obj:
                        lat, lon = pin_obj.latitude, pin_obj.longitude
                if lat and lon:
                    dist_query = text("""
                        SELECT ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000.0
                        FROM apmc_markets WHERE market_id = :market_id
                    """)
                    dist_res = db.execute(dist_query, {"lon": lon, "lat": lat, "market_id": market_id}).scalar()
                    if dist_res is not None:
                        distance_km = round(float(dist_res), 2)

        resolved_market = {
            "market_id": market.market_id,
            "market_name": market.market_name,
            "district_name": market.district_name,
            "pincode": market.pincode,
            "latitude": market.latitude,
            "longitude": market.longitude,
            "distance_km": distance_km
        }
    elif pincode:
        resolved = resolve_pincode_to_apmc(db, pincode, pincode_cache)
        if not resolved:
            raise HTTPException(status_code=404, detail=f"Pincode {pincode} could not be resolved to any APMC")
        resolved_market = resolved
        distance_km = resolved["distance_km"]
    else:
        # Default fallback pincode for Karnataka (e.g. 563116 - Kolar)
        default_pincode = "563116"
        resolved = resolve_pincode_to_apmc(db, default_pincode, pincode_cache)
        if not resolved:
            # Fallback to first market in db
            first_m = db.query(APMCMarket).first()
            if not first_m:
                raise HTTPException(status_code=404, detail="No APMC markets found in database")
            resolved_market = {
                "market_id": first_m.market_id,
                "market_name": first_m.market_name,
                "district_name": first_m.district_name,
                "pincode": first_m.pincode,
                "latitude": first_m.latitude,
                "longitude": first_m.longitude,
                "distance_km": 0.0
            }
        else:
            resolved_market = resolved
            distance_km = resolved["distance_km"]

    market_name = resolved_market["market_name"]

    # Find latest available arrival date for this market
    latest_date = db.query(func.max(MandiPrice.arrival_date)).filter(
        MandiPrice.market_name == market_name
    ).scalar()

    if not latest_date:
        # Fallback to global max date
        latest_date = db.query(func.max(MandiPrice.arrival_date)).scalar()

    if not latest_date:
        latest_date = date.today()

    # Query prices for this market on latest_date
    prices_query = db.query(MandiPrice).filter(
        MandiPrice.market_name == market_name,
        MandiPrice.arrival_date == latest_date
    ).all()

    if not prices_query:
        # If no prices on exact latest date for this market, get the most recent available date for this market
        sub_date = db.query(func.max(MandiPrice.arrival_date)).filter(
            MandiPrice.market_name == market_name
        ).scalar()
        if sub_date:
            latest_date = sub_date
            prices_query = db.query(MandiPrice).filter(
                MandiPrice.market_name == market_name,
                MandiPrice.arrival_date == latest_date
            ).all()

    prices_list = []
    available_commodities_set = set()

    for p in prices_query:
        available_commodities_set.add(p.commodity)
        prices_list.append({
            "id": p.id,
            "arrival_date": p.arrival_date.isoformat() if p.arrival_date else str(latest_date),
            "state": p.state,
            "district": p.district,
            "market_name": p.market_name,
            "market_id": p.market_id,
            "commodity": p.commodity,
            "variety": p.variety,
            "grade": p.grade,
            "min_price": float(p.min_price) if p.min_price is not None else None,
            "max_price": float(p.max_price) if p.max_price is not None else None,
            "modal_price": float(p.modal_price) if p.modal_price is not None else None,
        })

    return {
        "resolved_market": resolved_market,
        "arrival_date": latest_date.isoformat() if isinstance(latest_date, (date, datetime)) else str(latest_date),
        "prices": prices_list,
        "available_commodities": sorted(list(available_commodities_set))
    }

@router.get("/commodity-comparison", response_model=CommodityComparisonResponse)
def get_commodity_comparison(
    request: Request,
    commodity: str = Query(..., description="Commodity name (e.g. Tomato, Apple)"),
    pincode: str = Query(..., description="6-digit Karnataka pincode"),
    days: int = Query(1, description="Number of recent days to consider"),
    db: Session = Depends(get_db)
):
    """
    Returns prices of commodity across Karnataka APMCs ordered nearest to farthest from pincode,
    plus highest and lowest price records.
    """
    pincode_cache = getattr(request.app.state, "pincode_cache", {})
    
    # Resolve pincode lat/lon
    lat, lon = None, None
    if pincode in pincode_cache:
        lat = pincode_cache[pincode]["latitude"]
        lon = pincode_cache[pincode]["longitude"]
    else:
        pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == pincode).first()
        if pin:
            lat, lon = pin.latitude, pin.longitude

    if lat is None or lon is None:
        raise HTTPException(status_code=404, detail=f"Pincode {pincode} not found")

    # Find latest date for this commodity
    max_date_query = db.query(func.max(MandiPrice.arrival_date)).filter(
        MandiPrice.commodity.ilike(commodity)
    ).scalar()

    if not max_date_query:
        raise HTTPException(status_code=404, detail=f"No price records found for commodity '{commodity}'")

    start_date = max_date_query - timedelta(days=days - 1)

    # Query prices across markets with distance calculation
    query = text("""
        SELECT m.market_id, m.market_name, m.district_name,
               p.id, p.arrival_date, p.state, p.district, p.commodity, p.variety, p.grade,
               p.min_price, p.max_price, p.modal_price,
               ST_Distance(m.geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000.0 AS distance_km
        FROM apmc_markets m
        JOIN mandi_prices p ON p.market_name = m.market_name
        WHERE p.commodity ILIKE :commodity
          AND p.arrival_date >= :start_date
          AND p.arrival_date <= :max_date
        ORDER BY distance_km ASC, p.arrival_date DESC;
    """)

    results = db.execute(query, {
        "lon": lon,
        "lat": lat,
        "commodity": f"%{commodity}%",
        "start_date": start_date,
        "max_date": max_date_query
    }).fetchall()

    prices_items = []
    highest_record = None
    lowest_record = None
    max_price_val = -float('inf')
    min_price_val = float('inf')

    for row in results:
        market_id, market_name, district_name, p_id, arr_date, state, dist, comm, variety, grade, min_p, max_p, modal_p, dist_km = row
        
        price_val = modal_p if modal_p is not None else (max_p if max_p is not None else min_p)

        item = {
            "market_id": market_id,
            "market_name": market_name,
            "district_name": district_name,
            "distance_km": round(float(dist_km), 2) if dist_km is not None else 0.0,
            "commodity": comm,
            "variety": variety,
            "grade": grade,
            "min_price": float(min_p) if min_p is not None else None,
            "max_price": float(max_p) if max_p is not None else None,
            "modal_price": float(modal_p) if modal_p is not None else None,
            "arrival_date": arr_date.isoformat() if isinstance(arr_date, (date, datetime)) else str(arr_date)
        }
        prices_items.append(item)

        if price_val is not None:
            if price_val > max_price_val:
                max_price_val = price_val
                highest_record = {
                    "market_name": market_name,
                    "district_name": district_name,
                    "price": float(price_val),
                    "arrival_date": item["arrival_date"],
                    "variety": variety
                }
            if price_val < min_price_val:
                min_price_val = price_val
                lowest_record = {
                    "market_name": market_name,
                    "district_name": district_name,
                    "price": float(price_val),
                    "arrival_date": item["arrival_date"],
                    "variety": variety
                }

    return {
        "commodity": commodity,
        "pincode": pincode,
        "prices": prices_items,
        "highest_price": highest_record,
        "lowest_price": lowest_record
    }

@router.post("/agent/query", response_model=AgentQueryResponse)
def post_agent_query(payload: AgentQueryRequest):
    """
    Process natural language voice/text queries via Gemini AI agent using PostGIS DB tools.
    """
    result = run_agent_query(
        query_text=payload.query,
        language=payload.language or "en",
        user_pincode=payload.user_pincode or "563116",
        history=payload.history or []
    )
    return result

@router.post("/agent/transcribe")
async def transcribe_audio_endpoint(file: UploadFile = File(...)):
    """
    Transcribe audio upload using agent audio transcription service.
    """
    audio_bytes = await file.read()
    return transcribe_audio(audio_bytes, file.content_type or "audio/webm")


from pydantic import BaseModel

def ensure_metrics_tables(db: Session):
    db.execute(text(
        "CREATE TABLE IF NOT EXISTS site_metrics (key TEXT PRIMARY KEY, value BIGINT NOT NULL DEFAULT 0)"
    ))
    db.execute(text(
        "CREATE TABLE IF NOT EXISTS site_visitors (visitor_id TEXT PRIMARY KEY, first_seen TIMESTAMP DEFAULT NOW())"
    ))
    db.execute(text(
        "INSERT INTO site_metrics (key, value) VALUES ('page_hits', 0) ON CONFLICT DO NOTHING"
    ))
    db.execute(text(
        "INSERT INTO site_metrics (key, value) VALUES ('requests_served', 0) ON CONFLICT DO NOTHING"
    ))
    db.commit()

class VisitorRequest(BaseModel):
    visitor_id: str

@router.post("/metrics/visit")
def post_metrics_visit(payload: VisitorRequest, db: Session = Depends(get_db)):
    ensure_metrics_tables(db)
    db.execute(text("UPDATE site_metrics SET value = value + 1 WHERE key = 'page_hits'"))
    db.execute(text("INSERT INTO site_visitors (visitor_id) VALUES (:visitor_id) ON CONFLICT DO NOTHING"), {"visitor_id": payload.visitor_id})
    db.commit()

    page_hits = db.execute(text("SELECT value FROM site_metrics WHERE key = 'page_hits'")).scalar()
    requests_served = db.execute(text("SELECT value FROM site_metrics WHERE key = 'requests_served'")).scalar()
    unique_visitors = db.execute(text("SELECT COUNT(*) FROM site_visitors")).scalar()

    return {
        "page_hits": int(page_hits) if page_hits is not None else 0,
        "requests_served": int(requests_served) if requests_served is not None else 0,
        "unique_visitors": int(unique_visitors) if unique_visitors is not None else 0
    }

@router.get("/metrics")
def get_metrics(db: Session = Depends(get_db)):
    ensure_metrics_tables(db)

    page_hits = db.execute(text("SELECT value FROM site_metrics WHERE key = 'page_hits'")).scalar()
    requests_served = db.execute(text("SELECT value FROM site_metrics WHERE key = 'requests_served'")).scalar()
    unique_visitors = db.execute(text("SELECT COUNT(*) FROM site_visitors")).scalar()

    return {
        "page_hits": int(page_hits) if page_hits is not None else 0,
        "requests_served": int(requests_served) if requests_served is not None else 0,
        "unique_visitors": int(unique_visitors) if unique_visitors is not None else 0
    }

