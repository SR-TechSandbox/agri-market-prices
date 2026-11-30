# Karnataka APMC Mandi Price & Voice Analytics Platform

An open-source web application for farmers, traders, and researchers to explore Karnataka APMC commodity prices by pincode or market, compare nearby mandis, and ask natural-language questions via voice (Kannada, Telugu, English).

## License
MIT License - see [LICENSE](LICENSE) for details.

## Data Attributions
- **Market Prices & Ingestion:** data.gov.in (GODL-India), AGMARKNET
- **Geospatial & Pincodes:** OpenStreetMap (ODbL), India Post

## Tech Stack
- **Database:** PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.4`)
- **Backend:** FastAPI (Python 3.11+), SQLAlchemy 2.0, Alembic, `google-genai` SDK (Gemini AI Agent with 4 typed database tools)
- **Scheduler:** APScheduler (dedicated worker service)
- **Frontend:** React (Vite with API proxy configuration) + Tailwind CSS + Recharts + Live Market Metrics Ticker
- **Voice Input & Assistant:** Browser-native Web Speech API (`en-IN`, `kn-IN`, `te-IN`) with auto-detect transcription, confirmation gate, and dynamic visualizations (line charts, comparison tables, price range cards)

## Key Features (v1.0)
- **Pincode & Market Explorer:** Resolves any Karnataka pincode to the nearest APMC market via PostGIS KNN spatial queries.
- **Commodity Comparison:** Drill down into any commodity across Karnataka APMCs ordered nearest to farthest, highlighting highest and lowest prices.
- **Voice Analytics Agent:** Natural-language voice queries in English, Kannada, and Telugu backed by Gemini AI function calling.
- **Automated Ingestion:** Daily APScheduler worker fetching from data.gov.in with automatic backfill and retry policies.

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
