from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from app.database import SessionLocal
from app.models import KarnatakaPincode
from app.routers import api

app = FastAPI(
    title="Karnataka APMC Mandi Price & Voice Analytics Platform",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def site_metrics_middleware(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/metrics") and request.method != "OPTIONS":
        db = SessionLocal()
        try:
            db.execute(text("INSERT INTO site_metrics (key, value) VALUES ('requests_served', 1) ON CONFLICT (key) DO UPDATE SET value = site_metrics.value + 1"))
            db.commit()
        except Exception:
            pass
        finally:
            db.close()
    return response

@app.on_event("startup")
def startup_event():
    app.state.pincode_cache = {}
    db = SessionLocal()
    try:
        pincodes = db.query(KarnatakaPincode).all()
        for p in pincodes:
            app.state.pincode_cache[p.pincode] = {
                "office_name": p.office_name,
                "district": p.district,
                "latitude": p.latitude,
                "longitude": p.longitude
            }
        print(f"Startup: Loaded {len(pincodes)} Karnataka pincodes into memory cache.")
    except Exception as e:
        print(f"Startup error loading pincode cache: {e}")
    finally:
        db.close()

app.include_router(api.router)

@app.get("/")
def read_root():
    return {
        "status": "healthy",
        "message": "Karnataka APMC Mandi Price API is running."
    }
