from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

class MarketSchema(BaseModel):
    market_id: int
    market_name: str
    district_name: str
    pincode: Optional[str] = None
    apmc_address: Optional[str] = None
    latitude: float
    longitude: float
    distance_km: Optional[float] = None

    class Config:
        from_attributes = True

class MandiPriceSchema(BaseModel):
    id: int
    arrival_date: str
    state: str
    district: str
    market_name: str
    market_id: Optional[int] = None
    commodity: str
    variety: Optional[str] = None
    grade: Optional[str] = None
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    modal_price: Optional[float] = None

    class Config:
        from_attributes = True

class ResolvedMarketSchema(BaseModel):
    market_id: int
    market_name: str
    district_name: str
    pincode: Optional[str] = None
    latitude: float
    longitude: float
    distance_km: float

class DashboardResponse(BaseModel):
    resolved_market: ResolvedMarketSchema
    arrival_date: str
    earliest_date: Optional[str] = None
    latest_date: Optional[str] = None
    available_arrival_dates: List[str] = Field(default_factory=list)
    prices: List[MandiPriceSchema]
    available_commodities: List[str]

class PriceComparisonItem(BaseModel):
    market_id: Optional[int] = None
    market_name: str
    district_name: str
    distance_km: float
    commodity: str
    variety: Optional[str] = None
    grade: Optional[str] = None
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    modal_price: Optional[float] = None
    arrival_date: str

class HighLowPriceRecord(BaseModel):
    market_name: str
    district_name: str
    price: float
    arrival_date: str
    variety: Optional[str] = None

class CommodityComparisonResponse(BaseModel):
    commodity: str
    pincode: str
    prices: List[PriceComparisonItem]
    highest_price: Optional[HighLowPriceRecord] = None
    lowest_price: Optional[HighLowPriceRecord] = None

class AgentQueryRequest(BaseModel):
    message: Optional[str] = None
    query: Optional[str] = None
    language: Optional[str] = "en"
    user_pincode: Optional[str] = "563116"
    history: Optional[List[Dict[str, Any]]] = Field(default_factory=list)

class AgentQueryResponse(BaseModel):
    language: str
    summary_text: str
    display_type: str
    data: dict


class FeedbackRequest(BaseModel):
    category: str = Field(..., min_length=1, max_length=64)
    message: str = Field(..., min_length=1, max_length=500)


class FeedbackResponse(BaseModel):
    id: int
    category: str
    message: str
    created_at: str

