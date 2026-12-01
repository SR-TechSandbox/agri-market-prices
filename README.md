# Karnataka APMC Mandi Price & Voice Analytics Platform

An open-source web application for farmers, traders, and researchers to explore daily Karnataka APMC commodity prices by pincode or market, compare nearby mandis, analyze 15-day commodity trends, and ask natural-language questions via voice (Kannada, Telugu, English).

## License
MIT License - see [LICENSE](LICENSE) for details.

## Data Attributions & Disclaimer
- **Market Prices & Daily Ingestion:** AGMARKNET daily mandi arrivals via [data.gov.in](https://data.gov.in/) (Resource ID: `35985678-0d79-46b4-9ed6-6f13308a1d24`), published under the **Government Open Data License – India (GODL-India)**.
- **Geospatial & Pincodes:** OpenStreetMap (ODbL), India Post.
- **Non-Endorsement Disclaimer:** This is an independent, community open-source project. It is not affiliated with, sponsored by, or endorsed by the Government of India, NIC, data.gov.in, or AGMARKNET. Price data is provided as reported on data.gov.in for informational purposes only.

## Tech Stack
- **Database:** PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.4`)
- **Backend:** FastAPI (Python 3.11+), SQLAlchemy 2.0, Alembic, `google-genai` SDK (Gemini AI Agent with 4 typed PostGIS/database tools)
- **Scheduler:** APScheduler (dedicated worker service running daily full-Karnataka AGMARKNET ingestion)
- **Frontend:** React (Vite with API proxy configuration) + Tailwind CSS + Recharts + Live Market Metrics Banner
- **Voice & Speech:**
  - **AI Assistant:** Browser audio recording + Gemini transcription (`en`, `kn`, `te`) and conversational analytics with multi-APMC line charts, distance-enriched comparison tables, and price range cards.
  - **Feedback Modal:** Browser-local Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) transcription directly into text without uploading audio.

## Key Features
- **3-Tab Mobile-First Navigation:**
  1. **AI Assistant** (default landing tab): Multi-turn voice/text assistant in English, Kannada, and Telugu with chronological multi-APMC price trend charts (`Min` / `Modal` / `Max` toggles, top-5 nearest defaults, interactive filter chips/legend, and `distance_km` tooltips) and distance-populated comparison tables.
  2. **APMC Mandi market**: Pincode or District/APMC lookup via PostGIS KNN spatial resolution, bounded HTML5 calendar date picker (`MIN(arrival_date)` to `MAX(arrival_date)` in PostgreSQL with friendly no-data handling), mobile-prioritized `Modal Price` column ordering, and statewide multi-APMC price comparison with an **Add APMC to compare** selector, removable chips, and multi-series chart.
  3. **Commodities**: Compact **Category** and **Commodity** selector bar backed by `/api/commodities/categories`, 15-day top-5 APMC price trend chart (`/api/commodities/{commodity}/top-markets`), and **Best Selling Prices Within 100 km (Next Up to 5 APMCs)** discovery using PostGIS `ST_Distance` with Haversine fallback.
- **PostGIS & Haversine 100 km Nearby Market Discovery:** Computes `distance_km` from the user's 6-digit Karnataka pincode to APMC markets using PostGIS `ST_Distance` on `geography` points (with Haversine fallback on `latitude`/`longitude`), surfacing up to 5 additional best-selling APMC markets within `100 km` alongside statewide top markets.
- **Daily Full-Karnataka AGMARKNET Ingestion:** Automated daily worker fetching commodity arrivals across Karnataka APMCs from data.gov.in resource `35985678-0d79-46b4-9ed6-6f13308a1d24` with backfill and retry handling.
- **Zero-PII Feedback Pipeline:** Accessible from **Share Feedback** in the header and footer (`app_feedback` table storing only `category`, sanitized `message` up to 500 chars, and `created_at`):
  - Rate-limited `POST /api/feedback` endpoint (in-memory sliding window without storing client IPs).
  - Client-side inline contact warning when a 10-digit number or email is detected, plus server-side regex redaction of Indian phone numbers and email addresses to `[REDACTED]` prior to persistence.
  - Optional browser-local Web Speech API dictation (`Speak Feedback`) with zero audio upload or storage.

## API Endpoints Overview
- `GET /api/districts` & `GET /api/markets`: List Karnataka districts and APMC markets (with optional `pincode` for `distance_km` calculation).
- `GET /api/dashboard`: Resolve pincode or `market_id` to an APMC market and return prices for `arrival_date`, plus PostgreSQL `earliest_date` and `latest_date` bounds.
- `GET /api/commodity-comparison`: Statewide nearest-to-farthest price comparison and historical window for a commodity from a pincode.
- `GET /api/commodities/categories`: Distinct `MandiPrice` commodities grouped into standard Indian agricultural categories (`Vegetables`, `Fruits`, `Cereals`, `Pulses`, `Oilseeds`, `Spices`, `Plantation Crops`, `Flowers`, `Others`), sorted alphabetically.
- `GET /api/commodities/{commodity}/top-markets`: Chronological 15-day series for the top 5 statewide APMC markets, plus optional `pincode` and `radius_km` (default `100.0`) returning `nearby_best_markets`.
- `POST /api/agent/query` & `POST /api/agent/transcribe`: Multilingual Gemini AI market analytics and audio transcription.
- `POST /api/feedback`: Zero-PII, rate-limited feedback submission with server-side phone/email redaction.
- `POST /api/metrics/visit` & `GET /api/metrics`: Page hit, request, and unique visitor counters.

## Getting Started

1. Copy `.env.example` to `.env` and fill in your API keys (`DATA_GOV_API_KEY`, `GEMINI_API_KEY`).
2. Start services with Docker Compose:
   ```bash
   docker compose up --build -d
   ```
3. Run database migrations and seeders:
   ```bash
   docker compose exec backend python -m app.seed
   ```
4. Access the frontend at `http://localhost:5173` and FastAPI Swagger docs at `http://localhost:8000/docs`.
