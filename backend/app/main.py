from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.api import analytics_reports, auth, devices_audit, evidence_lab, samples_tests, sensors_ai
from app.core.config import get_settings
from app.database.session import Base, SessionLocal, engine
from app.security.rate_limit import RateLimitMiddleware
from app.services.seed_service import ensure_roles_and_users, seed_demo_dataset

settings = get_settings()


def _ensure_schema_columns() -> None:
    """Safely add newly introduced columns on existing dev databases."""
    inspector = inspect(engine)
    if "devices" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("devices")}
        with engine.begin() as conn:
            if "connection_type" not in cols:
                conn.execute(text("ALTER TABLE devices ADD COLUMN connection_type VARCHAR(32) NOT NULL DEFAULT 'Wi-Fi / REST'"))
            if "connection_address" not in cols:
                conn.execute(text("ALTER TABLE devices ADD COLUMN connection_address VARCHAR(120)"))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns()
    db = SessionLocal()
    try:
        ensure_roles_and_users(db)
        if settings.DEMO_MODE_ENABLED:
            seed_demo_dataset(db)
        else:
            db.commit()
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "D-SCAN AI-Powered Portable Synthetic Drug Detection & Forensic Evidence Management API. "
        "Note: Screening predictions are preliminary indicators only and never replace accredited laboratory confirmation."
    ),
    lifespan=lifespan,
)


app.add_middleware(
    RateLimitMiddleware,
    max_requests_per_minute=settings.RATE_LIMIT_REQUESTS_PER_MINUTE,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(samples_tests.router)
app.include_router(sensors_ai.router)
app.include_router(evidence_lab.router)
app.include_router(analytics_reports.router)
app.include_router(devices_audit.router)


@app.get("/health", tags=["System"])
def health_check():
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "demo_mode": settings.DEMO_MODE_ENABLED,
    }
