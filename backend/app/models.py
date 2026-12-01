from sqlalchemy import Column, Integer, String, Float, Date, Numeric, DateTime, ForeignKey, UniqueConstraint, Text
from sqlalchemy.sql import func
from geoalchemy2 import Geography
from app.database import Base

class APMCMarket(Base):
    __tablename__ = "apmc_markets"

    market_id = Column(Integer, primary_key=True, index=True)
    market_name = Column(Text, nullable=False, index=True)
    district_name = Column(Text, nullable=False, index=True)
    pincode = Column(String(6), nullable=True)
    apmc_address = Column(Text, nullable=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    geom = Column(Geography(geometry_type="POINT", srid=4326), nullable=False)

class KarnatakaPincode(Base):
    __tablename__ = "karnataka_pincodes"

    pincode = Column(String(6), primary_key=True, index=True)
    office_name = Column(Text, nullable=False)
    district = Column(Text, nullable=False, index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    geom = Column(Geography(geometry_type="POINT", srid=4326), nullable=False)

class MandiPrice(Base):
    __tablename__ = "mandi_prices"

    id = Column(Integer, primary_key=True, autoincrement=True)
    arrival_date = Column(Date, nullable=False, index=True)
    state = Column(Text, nullable=False)
    district = Column(Text, nullable=False, index=True)
    market_name = Column(Text, nullable=False, index=True)
    market_id = Column(Integer, ForeignKey("apmc_markets.market_id"), nullable=True)
    commodity = Column(Text, nullable=False, index=True)
    variety = Column(Text, nullable=True)
    grade = Column(Text, nullable=True)
    min_price = Column(Numeric, nullable=True)
    max_price = Column(Numeric, nullable=True)
    modal_price = Column(Numeric, nullable=True)

    __table_args__ = (
        UniqueConstraint(
            'arrival_date', 'district', 'market_name', 'commodity', 'variety', 'grade',
            name='uq_mandi_price_record'
        ),
    )

class IngestionState(Base):
    __tablename__ = "ingestion_state"

    target_date = Column(Date, primary_key=True)
    status = Column(String(20), nullable=False, default="PENDING") # PENDING | SUCCESS | FAILED
    attempts = Column(Integer, nullable=False, default=0)
    records_fetched = Column(Integer, nullable=False, default=0)
    last_attempt_at = Column(DateTime(timezone=True), nullable=True)
    error_message = Column(Text, nullable=True)


class AppFeedback(Base):
    __tablename__ = "app_feedback"

    id = Column(Integer, primary_key=True, autoincrement=True)
    category = Column(String(64), nullable=False)
    message = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
