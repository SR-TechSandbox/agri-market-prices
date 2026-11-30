"""initial schema

Revision ID: 001_initial
Revises: 
Create Date: 2026-02-28 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import geoalchemy2


# revision identifiers, used by Alembic.
revision: str = '001_initial'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis;")
    
    op.create_table(
        'apmc_markets',
        sa.Column('market_id', sa.Integer(), nullable=False),
        sa.Column('market_name', sa.Text(), nullable=False),
        sa.Column('district_name', sa.Text(), nullable=False),
        sa.Column('pincode', sa.String(length=6), nullable=True),
        sa.Column('apmc_address', sa.Text(), nullable=True),
        sa.Column('latitude', sa.Float(), nullable=False),
        sa.Column('longitude', sa.Float(), nullable=False),
        sa.Column('geom', geoalchemy2.types.Geography(geometry_type='POINT', srid=4326, dimension=2, spatial_index=True), nullable=False),
        sa.PrimaryKeyConstraint('market_id')
    )
    op.create_index(op.f('ix_apmc_markets_district_name'), 'apmc_markets', ['district_name'], unique=False)
    op.create_index(op.f('ix_apmc_markets_market_id'), 'apmc_markets', ['market_id'], unique=False)
    op.create_index(op.f('ix_apmc_markets_market_name'), 'apmc_markets', ['market_name'], unique=False)

    op.create_table(
        'karnataka_pincodes',
        sa.Column('pincode', sa.String(length=6), nullable=False),
        sa.Column('office_name', sa.Text(), nullable=False),
        sa.Column('district', sa.Text(), nullable=False),
        sa.Column('latitude', sa.Float(), nullable=False),
        sa.Column('longitude', sa.Float(), nullable=False),
        sa.Column('geom', geoalchemy2.types.Geography(geometry_type='POINT', srid=4326, dimension=2, spatial_index=True), nullable=False),
        sa.PrimaryKeyConstraint('pincode')
    )
    op.create_index(op.f('ix_karnataka_pincodes_district'), 'karnataka_pincodes', ['district'], unique=False)
    op.create_index(op.f('ix_karnataka_pincodes_pincode'), 'karnataka_pincodes', ['pincode'], unique=False)

    op.create_table(
        'ingestion_state',
        sa.Column('target_date', sa.Date(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
        sa.Column('records_fetched', sa.Integer(), nullable=False),
        sa.Column('last_attempt_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint('target_date')
    )

    op.create_table(
        'mandi_prices',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('arrival_date', sa.Date(), nullable=False),
        sa.Column('state', sa.Text(), nullable=False),
        sa.Column('district', sa.Text(), nullable=False),
        sa.Column('market_name', sa.Text(), nullable=False),
        sa.Column('market_id', sa.Integer(), nullable=True),
        sa.Column('commodity', sa.Text(), nullable=False),
        sa.Column('variety', sa.Text(), nullable=True),
        sa.Column('grade', sa.Text(), nullable=True),
        sa.Column('min_price', sa.Numeric(), nullable=True),
        sa.Column('max_price', sa.Numeric(), nullable=True),
        sa.Column('modal_price', sa.Numeric(), nullable=True),
        sa.ForeignKeyConstraint(['market_id'], ['apmc_markets.market_id'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('arrival_date', 'district', 'market_name', 'commodity', 'variety', 'grade', name='uq_mandi_price_record')
    )
    op.create_index(op.f('ix_mandi_prices_arrival_date'), 'mandi_prices', ['arrival_date'], unique=False)
    op.create_index(op.f('ix_mandi_prices_commodity'), 'mandi_prices', ['commodity'], unique=False)
    op.create_index(op.f('ix_mandi_prices_district'), 'mandi_prices', ['district'], unique=False)
    op.create_index(op.f('ix_mandi_prices_market_name'), 'mandi_prices', ['market_name'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_mandi_prices_market_name'), table_name='mandi_prices')
    op.drop_index(op.f('ix_mandi_prices_district'), table_name='mandi_prices')
    op.drop_index(op.f('ix_mandi_prices_commodity'), table_name='mandi_prices')
    op.drop_index(op.f('ix_mandi_prices_arrival_date'), table_name='mandi_prices')
    op.drop_table('mandi_prices')
    op.drop_table('ingestion_state')
    op.drop_index(op.f('ix_karnataka_pincodes_pincode'), table_name='karnataka_pincodes')
    op.drop_index(op.f('ix_karnataka_pincodes_district'), table_name='karnataka_pincodes')
    op.drop_table('karnataka_pincodes')
    op.drop_index(op.f('ix_apmc_markets_market_name'), table_name='apmc_markets')
    op.drop_index(op.f('ix_apmc_markets_market_id'), table_name='apmc_markets')
    op.drop_index(op.f('ix_apmc_markets_district_name'), table_name='apmc_markets')
    op.drop_table('apmc_markets')
