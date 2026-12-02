from typing import List, Optional

from sqlalchemy.orm import Session

from .base_provider import TranslationProvider
from . import PROVIDER_REGISTRY, DEFAULT_FALLBACK_CHAIN
from .text_utils import normalize_text


# İlgili sağlayıcı sınıfını bul ve örneğini oluştur
def _get_provider_instance(provider_key: str) -> Optional[TranslationProvider]:
    cls = PROVIDER_REGISTRY.get(provider_key)
    if cls is None:
        return None
    return cls()


# Yedekleme (fallback) zincirini oluştur
def _build_fallback_chain(selected: str) -> List[str]:
    chain = [selected]
    for key in DEFAULT_FALLBACK_CHAIN:
        if key not in chain:
            chain.append(key)
    return chain


# Çeviri servisini tanımla
class TranslationService:

    @staticmethod
    async def translate(
        text: str,
        source_lang: str,
        target_lang: str,
        provider_key: str,
        db: Session,
    ) -> tuple[str, str]:
    
        from models import TranslationCache  # avoid circular import

        normalized = normalize_text(text)
        can_cache = len(normalized) <= 1500

        # 1. Cache lookup (skip oversized inputs that exceed Postgres B-tree index limit)
        if can_cache:
            cached = (
                db.query(TranslationCache)
                .filter(
                    TranslationCache.source_text == normalized,
                    TranslationCache.source_lang == source_lang,
                    TranslationCache.target_lang == target_lang,
                    TranslationCache.provider == provider_key,
                )
                .first()
            )
            if cached:
                print(f"[TranslationService] Cache HIT for '{normalized[:60]}' ({cached.provider})")
                return cached.translation, cached.provider

        # 2. Call providers with fallback 
        chain = _build_fallback_chain(provider_key)
        last_error = None

        for key in chain:
            provider = _get_provider_instance(key)
            if provider is None:
                continue

            # Skip providers that are not configured (missing API key)
            if hasattr(provider, "is_configured") and not provider.is_configured():
                print(f"[TranslationService] Skipping '{key}': not configured")
                continue

            try:
                print(f"[TranslationService] Trying provider '{key}' for '{normalized[:60]}'")
                result = await provider.translate(text, source_lang, target_lang)

                # 3. Cache write
                if can_cache:
                    cache_entry = TranslationCache(
                        source_text=normalized,
                        source_lang=source_lang,
                        target_lang=target_lang,
                        provider=key,
                        translation=result,
                    )
                    db.add(cache_entry)
                    try:
                        db.commit()
                    except Exception:
                        db.rollback()  # duplicate key race condition

                return result, key

            except Exception as e:
                last_error = e
                print(f"[TranslationService] Provider '{key}' failed: {e}")
                continue

        # All providers exhausted
        raise RuntimeError(
            f"All translation providers failed for '{text}'. Last error: {last_error}"
        )
