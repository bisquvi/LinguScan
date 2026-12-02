import logging
import os
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from database import Base, SessionLocal, engine
import models
from routers import auth, cards, library, ocr, reading, sentences, settings
from services.ocr_service import get_ocr_status, preload_models

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def ensure_schema_migrations():
    """Idempotent startup column/index migrations for existing PostgreSQL databases."""
    Base.metadata.create_all(bind=engine)
    dialect = engine.dialect.name
    if dialect != "postgresql":
        return

    statements = [
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS password VARCHAR",
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS token VARCHAR",
        "ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS source_lang VARCHAR(10) DEFAULT 'en'",
        "ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS target_lang VARCHAR(10) DEFAULT 'tr'",
        "ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS ocr_engine VARCHAR(20) DEFAULT 'easyocr'",
        "ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS daily_goal INTEGER DEFAULT 10",
        "ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP WITHOUT TIME ZONE",
        "CREATE INDEX IF NOT EXISTS ix_decks_owner_id ON decks (owner_id)",
        "CREATE INDEX IF NOT EXISTS ix_cards_deck_id ON cards (deck_id)",
        "CREATE INDEX IF NOT EXISTS ix_sentence_decks_owner_id ON sentence_decks (owner_id)",
        "CREATE INDEX IF NOT EXISTS ix_sentence_cards_deck_id ON sentence_cards (deck_id)",
        "CREATE INDEX IF NOT EXISTS ix_progress_next_review ON progress (next_review)",
        "CREATE INDEX IF NOT EXISTS ix_progress_difficulty_score ON progress (difficulty_score)",
        "CREATE INDEX IF NOT EXISTS ix_quiz_sessions_user_id ON quiz_sessions (user_id)",
        "CREATE INDEX IF NOT EXISTS ix_quiz_sessions_deck_id ON quiz_sessions (deck_id)",
        "CREATE INDEX IF NOT EXISTS ix_quiz_results_session_id ON quiz_results (session_id)",
        "CREATE INDEX IF NOT EXISTS ix_quiz_results_card_id ON quiz_results (card_id)",
    ]
    db = SessionLocal()
    try:
        for stmt in statements:
            db.execute(text(stmt))
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning("Startup schema migration warning: %s", exc)
    finally:
        db.close()


def seed_demo_user_if_enabled():
    if os.getenv("SEED_DEMO_USER", "").lower() != "true":
        return

    from routers.auth import hash_password

    demo_password = os.getenv("DEMO_USER_PASSWORD", "DemoPass123!")
    db = SessionLocal()
    try:
        user = db.query(models.User).filter(models.User.username == "test_user").first()
        if user:
            return

        user = models.User(username="test_user", password=hash_password(demo_password))
        db.add(user)
        db.commit()
    finally:
        db.close()


def get_allowed_origins():
    configured_origins = os.getenv("CORS_ALLOW_ORIGINS")
    if configured_origins:
        origins = [origin.strip() for origin in configured_origins.split(",") if origin.strip()]
        if origins:
            return origins

    return [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:19006",
        "http://127.0.0.1:19006",
    ]


ensure_schema_migrations()
seed_demo_user_if_enabled()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("DISABLE_OCR_PRELOAD", "").lower() != "true":
        logger.info("[Startup] OCR modelleri arka planda yükleniyor...")
        threading.Thread(target=preload_models, daemon=True).start()
    yield


enable_docs = os.getenv("ENABLE_API_DOCS", "true").lower() == "true"

app = FastAPI(
    title="LinguScan API",
    description="OCR, translation, interactive reading mode, and spaced repetition flashcard API",
    version="1.1.0",
    lifespan=lifespan,
    docs_url="/docs" if enable_docs else None,
    redoc_url="/redoc" if enable_docs else None,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    # Allow /api/reading/fetch to be framed if embedded directly, protect all other endpoints
    if not request.url.path.startswith("/api/reading/fetch"):
        response.headers.setdefault("X-Frame-Options", "DENY")
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)

app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(ocr.router, prefix="/api", tags=["OCR & AI"])
app.include_router(cards.router, prefix="/api", tags=["Cards & SRS"])
app.include_router(sentences.router, prefix="/api/sentences", tags=["Sentences"])
app.include_router(library.router, prefix="/api/library", tags=["Library"])
app.include_router(settings.router, prefix="/api", tags=["Settings"])
app.include_router(reading.router, prefix="/api", tags=["Reading Mode"])


@app.get("/")
def read_root():
    return {"status": "ok", "message": "Backend is running"}


@app.get("/health/live")
def health_live():
    return {"status": "alive"}


@app.get("/health/ready")
def health_ready():
    db_ok = False
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    finally:
        db.close()

    ocr_status = get_ocr_status()
    return {
        "status": "ready" if db_ok else "degraded",
        "database": db_ok,
        "ocr": ocr_status,
    }
