# Build Milestones

Execute one milestone at a time. Verify each milestone works before moving to the next.

## Milestone 1: Project Skeleton, Docker & PostGIS Schema
- [ ] Add MIT `LICENSE`, `.gitignore` (ignore `.env`, `*.pyc`, `node_modules`), `.env.example`, and `README.md` with data attributions.
- [ ] Create `docker-compose.yml` with `db` (PostGIS 16), `backend` (FastAPI), `worker` (APScheduler), and `frontend` (Vite/React).
- [ ] Set up FastAPI + SQLAlchemy + Alembic migrations for `apmc_markets`, `karnataka_pincodes`, `mandi_prices`, and `ingestion_state`.
- [ ] Build idempotent CLI seed scripts to load `data/karnataka_apmc_geocoded_v3.csv`, `data/karnataka_mandi.csv`, and Karnataka pincodes.
- [ ] **Verify:** `docker compose up -d db`, run migrations & seeders, confirm row counts and a sample PostGIS nearest-APMC query.

## Milestone 2: Stateful Daily Ingestion Worker
- [x] Port `mandi_fetch.py` into `backend/app/services/ingestion.py` using `DATA_GOV_API_KEY` from `.env`.
- [x] Implement APScheduler job at 08:00 AM IST with 5-minute retries for up to 2 hours, `ingestion_state` tracking, and automatic backfill of prior `FAILED` dates.
- [x] Add a manual CLI trigger (`python -m app.worker --run-now`) for testing.
- [x] **Verify:** Trigger a single-day fetch and confirm `mandi_prices` upsert + `ingestion_state` update.

## Milestone 3: Core Dashboard & Geospatial REST APIs
- [x] Implement `/api/districts`, `/api/markets`, `/api/dashboard`, and `/api/commodity-comparison`.
- [x] Cache `karnataka_pincodes` in memory on FastAPI startup with PostGIS fallback.
- [x] **Verify:** Test with `563116` (pincode without APMC -> resolves closest APMC) and a commodity drilldown via `/docs`.

## Milestone 4: React Dashboard UI
- [x] Build the Pincode + District/APMC cascading selector.
- [x] Build the 2-column dashboard (previous day prices + right-side clickable commodity list).
- [x] Build the commodity drilldown (nearest-to-farthest APMC table + right-side highest/lowest price cards).
- [x] **Verify:** End-to-end flow in browser against live FastAPI backend.

## Milestone 5: Voice Assistant & Gemini AI Agent
- [ ] Implement `POST /api/agent/query` with Gemini API (`google-genai`) and the 4 typed DB tools returning `{ language, summary_text, display_type, data }`.
- [ ] Build the React Voice Assistant with Web Speech API (`en-IN`, `kn-IN`, `te-IN`), the **Confirm / Edit / Re-record** gate, and dynamic Recharts/table/range-card rendering.
- [ ] **Verify:** Test all 3 target queries (Tomato 7-day by pincode `563116`, Jasmine vs 3 nearby markets, Apple 2-month range vs pincode) in English, Kannada, and Telugu.