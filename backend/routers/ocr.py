import asyncio
import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from database import get_db
import models
from routers.auth import get_optional_current_user
from schemas import (
    EnrichResponse,
    OCRResult,
    QuickTranslationResponse,
    TranslationRequest,
    TranslationResponse,
)
from services.ai_service import get_meaning_and_example, get_translation_and_meaning
from services.dictionary_service import get_word_details
from services.ocr_service import process_image_for_ocr
from services.rate_limiter import rate_limit
from services.translation.text_utils import normalize_text
from services.translation.translation_service import TranslationService

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
PAID_PROVIDERS = {"google", "deepl", "yandex"}
_ocr_semaphore = asyncio.Semaphore(2)


def _is_supported_image_header(data: bytes) -> bool:
    if len(data) < 12:
        return False
    if data.startswith(b"\xff\xd8\xff"):  # JPEG
        return True
    if data.startswith(b"\x89PNG\r\n\x1a\n"):  # PNG
        return True
    if data.startswith((b"GIF87a", b"GIF89a")):  # GIF
        return True
    if data.startswith(b"BM"):  # BMP
        return True
    if data.startswith((b"II*\x00", b"MM\x00*")):  # TIFF
        return True
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":  # WEBP
        return True
    return False


def _resolve_provider_key(
    req: TranslationRequest,
    db: Session,
    current_user: Optional[models.User],
) -> str:
    provider_key = req.provider
    if provider_key:
        if provider_key in PAID_PROVIDERS and not current_user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Ücretli çeviri sağlayıcılarını kullanmak için giriş yapmalısınız.",
            )
        return provider_key

    if current_user:
        settings = (
            db.query(models.UserSettings)
            .filter(models.UserSettings.user_id == current_user.id)
            .first()
        )
        return settings.translation_provider if settings else "google_free"

    return "google_free"


@router.post(
    "/translate/quick",
    response_model=QuickTranslationResponse,
    dependencies=[Depends(rate_limit("translate_quick", limit=60, window_seconds=60))],
)
async def translate_quick(
    req: TranslationRequest,
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_optional_current_user),
):
    provider_key = _resolve_provider_key(req, db, current_user)
    try:
        translated_text, provider_used = await TranslationService.translate(
            text=req.text,
            source_lang=req.source_lang,
            target_lang=req.target_lang,
            provider_key=provider_key,
            db=db,
        )
    except RuntimeError as exc:
        logger.warning("Quick translation failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Çeviri servisine şu anda ulaşılamıyor. Lütfen tekrar deneyin.",
        )

    return QuickTranslationResponse(translation=translated_text, provider_used=provider_used)


@router.post(
    "/translate/enrich",
    response_model=EnrichResponse,
    dependencies=[Depends(rate_limit("translate_enrich", limit=30, window_seconds=60))],
)
async def translate_enrich(req: TranslationRequest):
    result = await get_word_details(
        req.text,
        source_lang=req.source_lang,
        target_lang=req.target_lang,
        use_ollama_fallback=True,
    )
    return EnrichResponse(
        meaning=result.get("meaning", ""),
        example=result.get("example", ""),
        source=result.get("source", "none"),
        phonetic=result.get("phonetic"),
        audio_url=result.get("audio_url"),
    )


@router.post(
    "/process-image",
    response_model=List[OCRResult],
    dependencies=[Depends(rate_limit("process_image", limit=15, window_seconds=60))],
)
async def upload_image(
    file: UploadFile = File(...),
    engine: str = Query("easyocr", pattern="^(easyocr|paddleocr)$", description="OCR engine (easyocr or paddleocr)"),
):
    chunks = []
    total = 0
    while True:
        chunk = await file.read(65536)
        if not chunk:
            break
        total += len(chunk)
        if total > MAX_IMAGE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Görsel boyutu en fazla 10 MB olabilir.",
            )
        chunks.append(chunk)

    contents = b"".join(chunks)
    if not contents or not _is_supported_image_header(contents):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz görsel dosyası. Lütfen JPEG, PNG veya WEBP formatında bir görsel yükleyin.",
        )

    try:
        async with _ocr_semaphore:
            return await run_in_threadpool(process_image_for_ocr, contents, engine)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    except Exception as exc:
        logger.exception("OCR processing error: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Görsel işlenirken beklenmeyen bir hata oluştu.",
        )


@router.post(
    "/translate",
    response_model=TranslationResponse,
    dependencies=[Depends(rate_limit("translate_full", limit=30, window_seconds=60))],
)
async def translate_text(
    req: TranslationRequest,
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_optional_current_user),
):
    provider_key = _resolve_provider_key(req, db, current_user)
    normalized = normalize_text(req.text)
    use_cache = len(normalized) <= 1500

    if use_cache:
        cached = (
            db.query(models.TranslationCache)
            .filter(
                models.TranslationCache.source_text == normalized,
                models.TranslationCache.source_lang == req.source_lang,
                models.TranslationCache.target_lang == req.target_lang,
                models.TranslationCache.provider == provider_key,
            )
            .first()
        )
        if cached and cached.meaning:
            return TranslationResponse(
                translation=cached.translation,
                meaning=cached.meaning,
                example=cached.example or "",
                provider_used=cached.provider,
            )

    translation_coro = TranslationService.translate(
        text=req.text,
        source_lang=req.source_lang,
        target_lang=req.target_lang,
        provider_key=provider_key,
        db=db,
    )
    meaning_coro = get_meaning_and_example(req.text, req.is_word)

    try:
        (translated_text, provider_used), ai_result = await asyncio.gather(translation_coro, meaning_coro)
    except Exception as exc:
        logger.warning("[translate] Primary pipeline failed, trying Ollama fallback: %s", exc)
        ai_result = await get_translation_and_meaning(req.text, req.is_word)
        translated_text = ai_result.get("translation", req.text)
        provider_used = "ollama-fallback"

    if use_cache:
        cached = (
            db.query(models.TranslationCache)
            .filter(
                models.TranslationCache.source_text == normalized,
                models.TranslationCache.source_lang == req.source_lang,
                models.TranslationCache.target_lang == req.target_lang,
                models.TranslationCache.provider == provider_used,
            )
            .first()
        )
        if cached:
            cached.meaning = ai_result.get("meaning", "")
            cached.example = ai_result.get("example", "")
            db.commit()

    return TranslationResponse(
        translation=translated_text,
        meaning=ai_result.get("meaning", ""),
        example=ai_result.get("example", ""),
        provider_used=provider_used,
    )
