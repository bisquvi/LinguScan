from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
import models
import schemas
from routers.auth import get_current_user
from services.translation import PROVIDER_REGISTRY

router = APIRouter()
DEFAULT_PROVIDER = "google_free"
SUPPORTED_LANGS = {"en", "tr", "de", "fr", "es", "it", "pt", "ru", "ja", "ko", "ar", "zh"}


def _build_settings_response(settings: models.UserSettings | None) -> schemas.UserSettingsResponse:
    return schemas.UserSettingsResponse(
        translation_provider=(settings.translation_provider if settings and settings.translation_provider else DEFAULT_PROVIDER),
        available_providers=list(PROVIDER_REGISTRY.keys()),
        source_lang=(settings.source_lang if settings and settings.source_lang else "en"),
        target_lang=(settings.target_lang if settings and settings.target_lang else "tr"),
        ocr_engine=(settings.ocr_engine if settings and settings.ocr_engine else "easyocr"),
        daily_goal=(settings.daily_goal if settings and settings.daily_goal else 10),
    )


@router.get("/settings", response_model=schemas.UserSettingsResponse)
def get_settings(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    settings = (
        db.query(models.UserSettings)
        .filter(models.UserSettings.user_id == current_user.id)
        .first()
    )
    return _build_settings_response(settings)


@router.put("/settings", response_model=schemas.UserSettingsResponse)
def update_settings(
    payload: schemas.UserSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if payload.translation_provider is not None and payload.translation_provider not in PROVIDER_REGISTRY:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown provider '{payload.translation_provider}'. Available: {list(PROVIDER_REGISTRY.keys())}",
        )
    if payload.source_lang is not None and payload.source_lang.lower() not in SUPPORTED_LANGS:
        raise HTTPException(status_code=400, detail=f"Unsupported source language: {payload.source_lang}")
    if payload.target_lang is not None and payload.target_lang.lower() not in SUPPORTED_LANGS:
        raise HTTPException(status_code=400, detail=f"Unsupported target language: {payload.target_lang}")

    settings = (
        db.query(models.UserSettings)
        .filter(models.UserSettings.user_id == current_user.id)
        .first()
    )
    if not settings:
        settings = models.UserSettings(
            user_id=current_user.id,
            translation_provider=payload.translation_provider or DEFAULT_PROVIDER,
            source_lang=(payload.source_lang or "en").lower(),
            target_lang=(payload.target_lang or "tr").lower(),
            ocr_engine=payload.ocr_engine or "easyocr",
            daily_goal=payload.daily_goal or 10,
        )
        db.add(settings)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            settings = (
                db.query(models.UserSettings)
                .filter(models.UserSettings.user_id == current_user.id)
                .first()
            )
            if settings:
                if payload.translation_provider is not None:
                    settings.translation_provider = payload.translation_provider
                if payload.source_lang is not None:
                    settings.source_lang = payload.source_lang.lower()
                if payload.target_lang is not None:
                    settings.target_lang = payload.target_lang.lower()
                if payload.ocr_engine is not None:
                    settings.ocr_engine = payload.ocr_engine
                if payload.daily_goal is not None:
                    settings.daily_goal = payload.daily_goal
                db.commit()
    else:
        if payload.translation_provider is not None:
            settings.translation_provider = payload.translation_provider
        if payload.source_lang is not None:
            settings.source_lang = payload.source_lang.lower()
        if payload.target_lang is not None:
            settings.target_lang = payload.target_lang.lower()
        if payload.ocr_engine is not None:
            settings.ocr_engine = payload.ocr_engine
        if payload.daily_goal is not None:
            settings.daily_goal = payload.daily_goal
        db.commit()

    if settings:
        db.refresh(settings)
    return _build_settings_response(settings)
