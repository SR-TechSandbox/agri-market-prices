import re
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Any, Deque, Dict, List, Optional, Tuple
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query, Request, File, UploadFile
from sqlalchemy.orm import Session
from sqlalchemy import func, text

from app.database import get_db
from app.models import APMCMarket, AppFeedback, KarnatakaPincode, MandiPrice
from app.schemas import (
    MarketSchema,
    MandiPriceSchema,
    DashboardResponse,
    ResolvedMarketSchema,
    PriceComparisonItem,
    HighLowPriceRecord,
    CommodityComparisonResponse,
    AgentQueryRequest,
    AgentQueryResponse,
    FeedbackRequest,
    FeedbackResponse,
)
from app.services.geo import (
    resolve_pincode_to_apmc,
    get_pincode_coordinates,
    get_market_distances_by_pincode,
    lookup_market_distance,
    compute_distance_km,
)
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
    request: Request,
    district: Optional[str] = Query(None, description="Filter markets by district name"),
    pincode: Optional[str] = Query(None, description="Optional 6-digit Karnataka pincode to compute distance_km"),
    db: Session = Depends(get_db)
):
    """List APMC markets across Karnataka or filtered by district, optionally computing distance_km from pincode."""
    query = db.query(APMCMarket)
    if district:
        query = query.filter(APMCMarket.district_name.ilike(f"%{district}%"))
    markets = query.order_by(APMCMarket.market_name).all()

    if not pincode:
        return markets

    pincode_cache = getattr(request.app.state, "pincode_cache", {})
    distances = get_market_distances_by_pincode(db, pincode, pincode_cache=pincode_cache)
    result = []
    for m in markets:
        result.append({
            "market_id": m.market_id,
            "market_name": m.market_name,
            "district_name": m.district_name,
            "pincode": m.pincode,
            "apmc_address": m.apmc_address,
            "latitude": m.latitude,
            "longitude": m.longitude,
            "distance_km": lookup_market_distance(distances, m.market_name),
        })

    result.sort(key=lambda item: (item["distance_km"] is None, item["distance_km"] or 0.0, item["market_name"]))
    return result

@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard(
    request: Request,
    pincode: Optional[str] = Query(None, description="6-digit Karnataka pincode"),
    market_id: Optional[int] = Query(None, description="Specific market ID"),
    arrival_date: Optional[str] = Query(None, description="Specific arrival date (YYYY-MM-DD)"),
    db: Session = Depends(get_db)
):
    """
    Resolve pincode to closest APMC (or use market_id) and return commodity prices for requested arrival date (or latest).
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
        default_pincode = "563116"
        resolved = resolve_pincode_to_apmc(db, default_pincode, pincode_cache)
        if not resolved:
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

    # Fetch available arrival dates for this market (distinct arrival_dates ordered desc)
    date_query = db.query(MandiPrice.arrival_date).filter(
        MandiPrice.market_name == market_name
    ).distinct().order_by(MandiPrice.arrival_date.desc()).all()

    available_dates = [d[0].isoformat() for d in date_query if d[0]]

    # Query global MIN/MAX arrival_date in PostgreSQL for calendar picker bounds
    min_max_row = db.query(
        func.min(MandiPrice.arrival_date),
        func.max(MandiPrice.arrival_date),
    ).first()
    global_min_date = min_max_row[0] if min_max_row else None
    global_max_date = min_max_row[1] if min_max_row else None

    # Determine target arrival date
    target_date = None
    if arrival_date:
        try:
            target_date = datetime.strptime(arrival_date, "%Y-%m-%d").date()
        except ValueError:
            pass

    if not target_date:
        if available_dates:
            target_date = datetime.strptime(available_dates[0], "%Y-%m-%d").date()
        else:
            target_date = global_max_date if global_max_date else date.today()

    # Query prices for this market on target_date
    prices_query = db.query(MandiPrice).filter(
        MandiPrice.market_name == market_name,
        MandiPrice.arrival_date == target_date
    ).all()

    if not prices_query and not arrival_date and available_dates:
        # Fallback to the first available date if exact target_date has no prices
        try:
            target_date = datetime.strptime(available_dates[0], "%Y-%m-%d").date()
            prices_query = db.query(MandiPrice).filter(
                MandiPrice.market_name == market_name,
                MandiPrice.arrival_date == target_date
            ).all()
        except Exception:
            pass

    prices_list = []
    available_commodities_set = set()

    for p in prices_query:
        available_commodities_set.add(p.commodity)
        prices_list.append({
            "id": p.id,
            "arrival_date": p.arrival_date.isoformat() if p.arrival_date else str(target_date),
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

    target_date_str = (
        target_date.isoformat()
        if isinstance(target_date, (date, datetime))
        else str(target_date)
    )
    earliest_date_str = (
        global_min_date.isoformat()
        if isinstance(global_min_date, (date, datetime))
        else (available_dates[-1] if available_dates else target_date_str)
    )
    latest_date_str = (
        global_max_date.isoformat()
        if isinstance(global_max_date, (date, datetime))
        else (available_dates[0] if available_dates else target_date_str)
    )

    return {
        "resolved_market": resolved_market,
        "arrival_date": target_date_str,
        "earliest_date": earliest_date_str,
        "latest_date": latest_date_str,
        "available_arrival_dates": available_dates,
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
    coords = get_pincode_coordinates(db, pincode, pincode_cache)
    if not coords:
        raise HTTPException(status_code=404, detail=f"Pincode {pincode} not found")
    lat, lon = coords

    # Find latest date for this commodity
    max_date_query = db.query(func.max(MandiPrice.arrival_date)).filter(
        MandiPrice.commodity.ilike(commodity)
    ).scalar()

    if not max_date_query:
        raise HTTPException(status_code=404, detail=f"Price data is currently unavailable for commodity '{commodity}'.")

    start_date = max_date_query - timedelta(days=days - 1)

    # Query prices across markets with distance calculation
    query = text("""
        SELECT m.market_id, m.market_name, m.district_name, m.latitude, m.longitude,
               p.id, p.arrival_date, p.state, p.district, p.commodity, p.variety, p.grade,
               p.min_price, p.max_price, p.modal_price,
               ST_Distance(
                   COALESCE(m.geom, ST_SetSRID(ST_MakePoint(m.longitude, m.latitude), 4326)::geography),
                   ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
               ) / 1000.0 AS distance_km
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
        market_id, market_name, district_name, m_lat, m_lon, p_id, arr_date, state, dist, comm, variety, grade, min_p, max_p, modal_p, dist_km = row
        computed_dist = (
            round(float(dist_km), 2)
            if dist_km is not None
            else (compute_distance_km(lat, lon, m_lat, m_lon) or 0.0)
        )

        price_val = modal_p if modal_p is not None else (max_p if max_p is not None else min_p)

        item = {
            "market_id": market_id,
            "market_name": market_name,
            "district_name": district_name,
            "distance_km": computed_dist,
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

    prices_items.sort(key=lambda item: item["distance_km"])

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
    msg = payload.message or payload.query or ""
    result = run_agent_query(
        query_text=msg,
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


COMMODITY_CATEGORY_ORDER: List[str] = [
    "Vegetables",
    "Fruits",
    "Cereals",
    "Pulses",
    "Oilseeds",
    "Spices",
    "Plantation Crops",
    "Flowers",
    "Others",
]

# Specific multi-word or disambiguating phrases checked before generic keywords.
SPECIFIC_COMMODITY_OVERRIDES: List[Tuple[str, str]] = [
    ("coriander leaves", "Vegetables"),
    ("methi leaves", "Vegetables"),
    ("fenugreek leaves", "Vegetables"),
    ("curry leaves", "Vegetables"),
    ("mint leaves", "Vegetables"),
    ("green chilli", "Vegetables"),
    ("green chillies", "Vegetables"),
    ("dry chillies", "Spices"),
    ("dry chilli", "Spices"),
    ("red chilli", "Spices"),
    ("chilli red", "Spices"),
    ("sweet potato", "Vegetables"),
    ("peas wet", "Vegetables"),
    ("green peas", "Vegetables"),
    ("peas dry", "Pulses"),
    ("field bean", "Pulses"),
    ("baby corn", "Vegetables"),
    ("sweet corn", "Vegetables"),
    ("custard apple", "Fruits"),
    ("wood apple", "Fruits"),
    ("pine apple", "Fruits"),
    ("tender coconut", "Plantation Crops"),
    ("cotton seed", "Oilseeds"),
]

CATEGORY_KEYWORDS: List[Tuple[str, Tuple[str, ...]]] = [
    (
        "Flowers",
        (
            "jasmine", "rose", "marigold", "chrysanthemum", "gerbera", "carnation",
            "gladiolus", "tuberose", "lotus", "lily", "orchid", "crossandra",
            "kakada", "aster", "flower",
        ),
    ),
    (
        "Plantation Crops",
        (
            "arecanut", "betelnut", "coconut", "copra", "coffee", "tea",
            "rubber", "cocoa", "cashewnut", "cashew", "oil palm",
        ),
    ),
    (
        "Spices",
        (
            "turmeric", "ginger", "garlic", "coriander", "cumin", "jeera",
            "pepper", "cardamom", "cloves", "clove", "cinnamon", "fenugreek",
            "methi", "tamarind", "ajwain", "fennel", "nutmeg", "mace",
            "bay leaf", "vanilla", "chilli", "chillies", "paprika", "saffron",
            "asafoetida",
        ),
    ),
    (
        "Oilseeds",
        (
            "groundnut", "peanut", "sunflower", "sesamum", "sesame", "gingelly",
            "soyabean", "soybean", "mustard", "rapeseed", "castor", "safflower",
            "niger", "linseed", "flaxseed", "toria", "taramira",
        ),
    ),
    (
        "Pulses",
        (
            "bengal gram", "red gram", "black gram", "green gram", "horse gram",
            "gram", "chana", "tur", "arhar", "urad", "moong", "lentil",
            "masur", "cowpea", "lobia", "kulthi", "moth", "rajma", "peas",
            "avare", "pigeon pea",
        ),
    ),
    (
        "Cereals",
        (
            "paddy", "rice", "wheat", "maize", "corn", "jowar", "sorghum",
            "bajra", "pearl millet", "ragi", "finger millet", "barley", "oats",
            "millet", "navane", "foxtail", "kodo", "barnyard", "proso",
            "sama", "buckwheat",
        ),
    ),
    (
        "Fruits",
        (
            "mango", "banana", "apple", "orange", "pomegranate", "grape",
            "papaya", "watermelon", "water melon", "muskmelon", "musk melon",
            "melon", "guava", "sapota", "chikoo", "jackfruit", "jack fruit",
            "lemon", "lime", "mosambi", "sweet lime", "amla", "gooseberry",
            "fig", "strawberry", "kiwi", "pear", "plum", "peach", "ber",
            "litchi", "lychee", "pineapple", "avocado", "dragon fruit",
            "passion fruit", "jamun", "dates",
        ),
    ),
    (
        "Vegetables",
        (
            "tomato", "onion", "potato", "brinjal", "eggplant", "cabbage",
            "cauliflower", "bhindi", "lady finger", "ladies finger", "okra",
            "carrot", "beetroot", "radish", "beans", "cluster beans",
            "french beans", "guar", "drumstick", "gourd", "pumpkin",
            "cucumber", "capsicum", "spinach", "palak", "amaranthus",
            "mint", "knol khol", "turnip", "tapioca", "yam", "colocasia",
            "arbi", "chow chow", "chayote", "tinda", "parval", "tondekai",
            "dondakaya", "broccoli", "lettuce", "celery", "mushroom",
            "squash", "zucchini", "leafy",
        ),
    ),
]


def _categorize_commodity(commodity_name: str) -> str:
    """Map an agricultural commodity name into a standard Indian crop category."""
    normalized = re.sub(r"[^a-z0-9]+", " ", commodity_name.lower()).strip()
    if not normalized:
        return "Others"

    for phrase, category in SPECIFIC_COMMODITY_OVERRIDES:
        if phrase in normalized:
            return category

    for category, keywords in CATEGORY_KEYWORDS:
        for kw in keywords:
            if re.search(rf"\b{re.escape(kw)}s?\b", normalized) or (len(kw) >= 5 and kw in normalized):
                return category

    return "Others"


@router.get("/commodities/categories")
def get_commodity_categories(db: Session = Depends(get_db)):
    """
    List distinct commodities available in MandiPrice grouped by standard Indian
    agricultural categories, with commodities sorted alphabetically within each category.
    """
    rows = db.query(MandiPrice.commodity).distinct().all()
    unique_commodities: Dict[str, str] = {}
    for (raw_name,) in rows:
        if not raw_name:
            continue
        cleaned = raw_name.strip()
        if not cleaned:
            continue
        key = cleaned.lower()
        if key not in unique_commodities:
            unique_commodities[key] = cleaned

    grouped: Dict[str, List[str]] = defaultdict(list)
    for name in unique_commodities.values():
        grouped[_categorize_commodity(name)].append(name)

    categories_payload = [
        {
            "category": cat,
            "commodities": sorted(grouped[cat], key=lambda item: (item.lower(), item)),
        }
        for cat in COMMODITY_CATEGORY_ORDER
        if grouped.get(cat)
    ]

    return {
        "categories": categories_payload,
        "total_commodities": len(unique_commodities),
    }


@router.get("/commodities/{commodity}/top-markets")
def get_commodity_top_markets(
    commodity: str,
    request: Request,
    pincode: Optional[str] = Query(None, description="Optional 6-digit Karnataka pincode for nearby best markets"),
    radius_km: float = Query(100.0, gt=0, description="Maximum distance in km from pincode"),
    db: Session = Depends(get_db),
):
    """
    For a given commodity over its last 15 available arrival_dates in the DB,
    rank the top 5 APMC markets (by latest modal_price and reporting frequency)
    and return a chronological 15-day series with modal_price, min_price, and max_price.
    When a valid pincode is provided, also return up to 5 additional APMC markets
    within radius_km (excluding top_markets) in nearby_best_markets.
    """
    clean_comm = commodity.strip()
    if not clean_comm:
        raise HTTPException(status_code=400, detail="Commodity name must not be empty")

    exact_row = db.query(MandiPrice.commodity).filter(
        func.lower(MandiPrice.commodity) == clean_comm.lower()
    ).first()

    if exact_row:
        resolved_commodity = exact_row[0]
        comm_filter = func.lower(MandiPrice.commodity) == clean_comm.lower()
    else:
        like_row = db.query(MandiPrice.commodity).filter(
            MandiPrice.commodity.ilike(f"%{clean_comm}%")
        ).first()
        if not like_row:
            raise HTTPException(
                status_code=404,
                detail=f"Price data is currently unavailable for commodity '{commodity}'.",
            )
        resolved_commodity = like_row[0]
        comm_filter = MandiPrice.commodity.ilike(f"%{clean_comm}%")

    date_rows = (
        db.query(MandiPrice.arrival_date)
        .filter(comm_filter, MandiPrice.arrival_date.isnot(None))
        .distinct()
        .order_by(MandiPrice.arrival_date.desc())
        .limit(15)
        .all()
    )
    target_dates = sorted(r[0] for r in date_rows if r[0] is not None)
    if not target_dates:
        raise HTTPException(
            status_code=404,
            detail=f"Price data is currently unavailable for commodity '{commodity}'.",
        )

    records = (
        db.query(MandiPrice)
        .filter(comm_filter, MandiPrice.arrival_date.in_(target_dates))
        .order_by(MandiPrice.arrival_date.asc(), MandiPrice.market_name.asc())
        .all()
    )

    # Aggregate per market per arrival_date (handles multiple varieties/grades on the same date)
    raw_bucket: Dict[str, Dict[date, Dict[str, List[float]]]] = defaultdict(
        lambda: defaultdict(lambda: {"modal": [], "min": [], "max": []})
    )
    market_districts: Dict[str, str] = {}

    for rec in records:
        if not rec.market_name or not rec.arrival_date:
            continue
        m_name = rec.market_name.strip()
        if not m_name:
            continue
        if m_name not in market_districts and rec.district:
            market_districts[m_name] = rec.district

        bucket = raw_bucket[m_name][rec.arrival_date]
        if rec.modal_price is not None:
            bucket["modal"].append(float(rec.modal_price))
        if rec.min_price is not None:
            bucket["min"].append(float(rec.min_price))
        if rec.max_price is not None:
            bucket["max"].append(float(rec.max_price))

    market_daily: Dict[str, Dict[date, Dict[str, Optional[float]]]] = {}
    market_summaries: List[Dict[str, Any]] = []

    for m_name, date_map in raw_bucket.items():
        daily_agg: Dict[date, Dict[str, Optional[float]]] = {}
        for arr_date, vals in date_map.items():
            modal_val = round(sum(vals["modal"]) / len(vals["modal"]), 2) if vals["modal"] else None
            min_val = round(min(vals["min"]), 2) if vals["min"] else None
            max_val = round(max(vals["max"]), 2) if vals["max"] else None
            daily_agg[arr_date] = {
                "modal_price": modal_val,
                "min_price": min_val,
                "max_price": max_val,
            }

        market_daily[m_name] = daily_agg
        reported_dates = sorted(daily_agg.keys())
        latest_date = reported_dates[-1]
        latest_entry = daily_agg[latest_date]
        rank_modal = latest_entry["modal_price"]
        if rank_modal is None:
            for d in reversed(reported_dates):
                candidate = (
                    daily_agg[d]["modal_price"]
                    or daily_agg[d]["max_price"]
                    or daily_agg[d]["min_price"]
                )
                if candidate is not None:
                    rank_modal = candidate
                    break

        market_summaries.append({
            "market_name": m_name,
            "district": market_districts.get(m_name, ""),
            "latest_modal_price": rank_modal,
            "latest_arrival_date": latest_date.isoformat(),
            "reporting_days": len(reported_dates),
            "_latest_ord": latest_date.toordinal(),
            "_latest_entry": latest_entry,
        })

    market_summaries.sort(
        key=lambda item: (
            -(item["latest_modal_price"] if item["latest_modal_price"] is not None else -1.0),
            -item["reporting_days"],
            -item["_latest_ord"],
            item["market_name"].lower(),
        )
    )

    top_markets = []
    for summary in market_summaries[:5]:
        top_markets.append({
            "market_name": summary["market_name"],
            "district": summary["district"],
            "latest_modal_price": summary["latest_modal_price"],
            "latest_arrival_date": summary["latest_arrival_date"],
            "reporting_days": summary["reporting_days"],
        })

    top_market_names = [m["market_name"] for m in top_markets]
    top_market_names_lower = {name.strip().lower() for name in top_market_names}

    nearby_best_markets: List[Dict[str, Any]] = []
    if pincode and pincode.strip():
        pincode_cache = getattr(request.app.state, "pincode_cache", {})
        distances = get_market_distances_by_pincode(db, pincode.strip(), pincode_cache=pincode_cache)
        if distances:
            nearby_candidates: List[Dict[str, Any]] = []
            for summary in market_summaries:
                m_name = summary["market_name"]
                if m_name.strip().lower() in top_market_names_lower:
                    continue
                dist_km = lookup_market_distance(distances, m_name)
                if dist_km is None or dist_km > radius_km:
                    continue
                latest_entry = summary["_latest_entry"]
                modal_val = latest_entry["modal_price"]
                rank_val = modal_val if modal_val is not None else summary["latest_modal_price"]
                nearby_candidates.append({
                    "market": m_name,
                    "district": summary["district"],
                    "distance_km": round(float(dist_km), 2),
                    "latest_arrival_date": summary["latest_arrival_date"],
                    "min_price": latest_entry["min_price"],
                    "modal_price": modal_val,
                    "max_price": latest_entry["max_price"],
                    "_rank_modal": rank_val if rank_val is not None else -1.0,
                })

            nearby_candidates.sort(
                key=lambda item: (-item["_rank_modal"], item["distance_km"], item["market"].lower())
            )
            for item in nearby_candidates[:5]:
                item.pop("_rank_modal", None)
                nearby_best_markets.append(item)

    series = []
    for arr_date in target_dates:
        markets_for_date: Dict[str, Dict[str, Optional[float]]] = {}
        for m_name in top_market_names:
            day_prices = market_daily.get(m_name, {}).get(arr_date)
            if day_prices is not None:
                markets_for_date[m_name] = day_prices
        series.append({
            "arrival_date": arr_date.isoformat(),
            "markets": markets_for_date,
        })

    return {
        "commodity": resolved_commodity,
        "dates": [d.isoformat() for d in target_dates],
        "top_markets": top_markets,
        "nearby_best_markets": nearby_best_markets,
        "series": series,
    }


ALLOWED_FEEDBACK_CATEGORIES = {
    "Feature Request",
    "UI / Mobile Experience",
    "Mandi / Crop Coverage",
    "Other",
}
FEEDBACK_RATE_LIMIT_MAX = 5
FEEDBACK_RATE_LIMIT_WINDOW_SECONDS = 60.0
_feedback_submission_timestamps: Deque[float] = deque()
_feedback_rate_lock = Lock()

_INDIAN_PHONE_RE = re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)")
_EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")


def _sanitize_feedback_message(message: str) -> str:
    """Redact Indian phone numbers and email addresses before storing feedback."""
    sanitized = _EMAIL_RE.sub("[REDACTED]", message)
    sanitized = _INDIAN_PHONE_RE.sub("[REDACTED]", sanitized)
    return sanitized[:500]


def _check_feedback_rate_limit() -> None:
    """Enforce a zero-PII in-memory sliding-window rate limit without storing client IPs."""
    now = time.monotonic()
    cutoff = now - FEEDBACK_RATE_LIMIT_WINDOW_SECONDS
    with _feedback_rate_lock:
        while _feedback_submission_timestamps and _feedback_submission_timestamps[0] < cutoff:
            _feedback_submission_timestamps.popleft()
        if len(_feedback_submission_timestamps) >= FEEDBACK_RATE_LIMIT_MAX:
            raise HTTPException(
                status_code=429,
                detail="Too many feedback submissions. Please wait a minute before trying again.",
            )
        _feedback_submission_timestamps.append(now)


@router.post("/feedback", response_model=FeedbackResponse)
def post_feedback(payload: FeedbackRequest, db: Session = Depends(get_db)):
    """
    Store anonymous, zero-PII product feedback (only category and up to 500 chars of plain text).
    """
    _check_feedback_rate_limit()

    clean_category = payload.category.strip()
    clean_message = payload.message.strip()

    if clean_category not in ALLOWED_FEEDBACK_CATEGORIES:
        raise HTTPException(
            status_code=422,
            detail=f"Category must be one of: {', '.join(sorted(ALLOWED_FEEDBACK_CATEGORIES))}",
        )
    if not clean_message:
        raise HTTPException(status_code=422, detail="Feedback message must not be empty.")
    if len(clean_message) > 500:
        raise HTTPException(status_code=422, detail="Feedback message must be 500 characters or fewer.")

    sanitized_message = _sanitize_feedback_message(clean_message)

    AppFeedback.__table__.create(bind=db.get_bind(), checkfirst=True)

    entry = AppFeedback(category=clean_category, message=sanitized_message)
    db.add(entry)
    db.commit()
    db.refresh(entry)

    return {
        "id": entry.id,
        "category": entry.category,
        "message": entry.message,
        "created_at": entry.created_at.isoformat() if entry.created_at else datetime.utcnow().isoformat(),
    }

