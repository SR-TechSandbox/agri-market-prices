# Karnataka APMC Mandi Price & Voice Analytics Platform

## 1. Overview & License
- **Goal:** An open-source web application for farmers, traders, and researchers to explore Karnataka APMC commodity prices by pincode or market, compare nearby mandis, and ask natural-language questions via voice (Kannada, Telugu, English).
- **License:** MIT License.
- **Data Attribution (include in README):** data.gov.in (GODL-India), AGMARKNET, OpenStreetMap (ODbL), India Post.
- **Pricing Unit:** Standard wholesale prices are in **₹/Quintal (100 kg)**; display both ₹/Quintal and derived ₹/kg where helpful.

## 2. Tech Stack (100% OSS Core + Free-Tier Gemini API)
- **Database:** PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.4`)
- **Backend:** FastAPI (Python 3.11+), SQLAlchemy 2.0, Alembic, `google-genai` SDK
- **Scheduler:** APScheduler (dedicated worker service in Docker Compose)
- **Frontend:** React (Vite) + Tailwind CSS + Recharts
- **Voice Input:** Browser-native Web Speech API (`en-IN`, `kn-IN`, `te-IN`)
- **Deployment:** Docker Compose (local dev + Oracle Cloud VM)
- **Secrets:** Managed strictly via `.env` (gitignored). Provide `.env.example` with `DATA_GOV_API_KEY`, `GEMINI_API_KEY`, `DATABASE_URL`.

## 3. Database Schema (PostGIS)
1. **`apmc_markets`**
   - `market_id` (INT PK), `market_name` (TEXT, canonical e.g. `Kolar APMC`), `district_name` (TEXT), `pincode` (VARCHAR(6)), `apmc_address` (TEXT), `latitude` (DOUBLE PRECISION), `longitude` (DOUBLE PRECISION), `geom` (`GEOGRAPHY(Point, 4326)` with GIST index).
   - Seeded once from `data/karnataka_apmc_geocoded_v3.csv`.
2. **`karnataka_pincodes`**
   - `pincode` (VARCHAR(6) PK), `office_name` (TEXT), `district` (TEXT), `latitude` (DOUBLE PRECISION), `longitude` (DOUBLE PRECISION), `geom` (`GEOGRAPHY(Point, 4326)` with GIST index).
   - One-time seed from an open Karnataka India Post pincode CSV/JSON; also cached in-memory in FastAPI on startup for fast lookups.
3. **`mandi_prices`**
   - `id` (BIGSERIAL PK), `arrival_date` (DATE, indexed), `state` (TEXT), `district` (TEXT), `market_name` (TEXT, indexed), `market_id` (INT FK nullable -> `apmc_markets.market_id`), `commodity` (TEXT, indexed), `variety` (TEXT), `grade` (TEXT), `min_price` (NUMERIC), `max_price` (NUMERIC), `modal_price` (NUMERIC).
   - Unique constraint on `(arrival_date, district, market_name, commodity, variety, grade)` for idempotent upserts.
   - Seeded once from `data/karnataka_mandi.csv` (6 months of historical data).
4. **`ingestion_state`**
   - `target_date` (DATE PK), `status` (`PENDING | SUCCESS | FAILED`), `attempts` (INT), `records_fetched` (INT), `last_attempt_at` (TIMESTAMPTZ), `error_message` (TEXT).

## 4. Daily Data Ingestion Worker
- Reuse the `data.gov.in` resource (`35985678-0d79-46b4-9ed6-6f13308a1d24`) pagination logic from `mandi_fetch.py`.
- **Schedule:** Runs daily at **08:00 AM IST**.
- **Target Dates:** Previous day (`today - 1`) PLUS any dates in `ingestion_state` with `status = 'FAILED'` from the last 14 days.
- **Retry Policy:** If a date fails or returns 0 records, retry every **5 minutes for up to 2 hours** (24 attempts max). If still unsuccessful, mark `FAILED` and exit cleanly so the next day's run retries it.

## 5. Backend API Endpoints (FastAPI)
- `GET /api/districts` — List Karnataka districts.
- `GET /api/markets?district=<name>` — List APMCs in a district.
- `GET /api/dashboard?pincode=<6-digit>&market_id=<optional>`
  - Resolves pincode -> closest APMC via PostGIS `<->` KNN if no APMC exists in that exact pincode.
  - Returns resolved APMC info, distance (km), latest available date (default previous day), all commodity prices at that APMC, and list of available commodities.
- `GET /api/commodity-comparison?commodity=<name>&pincode=<6-digit>&days=1`
  - Returns prices of `<commodity>` across Karnataka APMCs ordered **nearest to farthest** from `<pincode>` (with distance in km), plus the **highest** and **lowest** price records and their APMC names.
- `POST /api/agent/query`
  - Input: `{ "query": "...", "language": "en|kn|te", "user_pincode": "563116" }`
  - Uses Gemini API (`gemini-2.5-flash`) with typed function-calling tools:
    1. `get_nearest_apmcs(pincode: str, limit: int = 5)`
    2. `get_commodity_prices(commodity: str, market_names: list[str], days: int = 7)`
    3. `get_price_range_and_comparison(commodity: str, pincode: str, days: int = 60)`
    4. `list_available_commodities(pincode: str, days: int = 1)`
  - Output JSON envelope:
    ```json
    {
      "language": "en",
      "summary_text": "...",
      "display_type": "line_chart | comparison_table | range_card",
      "data": {}
    }
    ```

## 6. Frontend UI (React + Tailwind + Recharts)
1. **Top Filter Bar:** Pincode input (6-digit Karnataka) OR cascading **District → APMC Market** selector.
2. **Main Dashboard (2-column layout):**
   - **Left/Main:** Previous day's commodity prices for the selected/nearest APMC (showing distance if resolved from pincode).
   - **Right Sidebar:** List of available commodities as clickable links.
3. **Commodity Drilldown View (on clicking a commodity):**
   - **Left/Main:** Table of prices for that commodity ordered **nearest APMC → farthest APMC** (with distance in km).
   - **Right Panel:** Highlight cards for **Highest Price** and **Lowest Price** + the APMC market where each occurred.
4. **Voice Assistant Panel (Kannada, Telugu, English):**
   - Language selector (`English`, `ಕನ್ನಡ`, `తెలుగు`) + Mic button using Web Speech API.
   - **Mandatory Confirmation Step:** After speech ends, show the transcribed/rephrased query in an editable box with **Confirm & Search**, **Edit**, and **Re-record** buttons. Never call `/api/agent/query` until the user confirms.
   - Renders the AI agent's response dynamically as a Recharts line chart, comparison table, or min/max range card based on `display_type`.