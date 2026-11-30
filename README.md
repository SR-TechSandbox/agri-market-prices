# Karnataka APMC Mandi Price & Voice Analytics Platform

An open-source web application for farmers, traders, and researchers to explore Karnataka APMC commodity prices by pincode or market, compare nearby mandis, and ask natural-language questions via voice (Kannada, Telugu, English).

## License
MIT License - see [LICENSE](LICENSE) for details.

## Data Attributions
- **Market Prices & Ingestion:** data.gov.in (GODL-India), AGMARKNET
- **Geospatial & Pincodes:** OpenStreetMap (ODbL), India Post

## Tech Stack
- **Database:** PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.4`)
- **Backend:** FastAPI (Python 3.11+), SQLAlchemy 2.0, Alembic, `google-genai` SDK
- **Scheduler:** APScheduler (dedicated worker service)
- **Frontend:** React (Vite) + Tailwind CSS + Recharts
- **Voice Input:** Browser-native Web Speech API (`en-IN`, `kn-IN`, `te-IN`)
- **Deployment:** Docker Compose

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
