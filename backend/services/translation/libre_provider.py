import os
import httpx
from .base_provider import TranslationProvider

TIMEOUT = 3.0


class LibreTranslateProvider(TranslationProvider):

    name = "libre"

    def _get_url(self) -> str:
        return os.getenv("LIBRETRANSLATE_URL", "").strip().rstrip("/")

    def _get_api_key(self) -> str:
        return os.getenv("LIBRETRANSLATE_API_KEY", "").strip()

    def is_configured(self) -> bool:
        return bool(self._get_url())

    async def translate(self, text: str, source_lang: str, target_lang: str) -> str:
        url = self._get_url()
        if not url:
            raise RuntimeError("LIBRETRANSLATE_URL is not set")

        payload = {
            "q": text,
            "source": source_lang,
            "target": target_lang,
        }
        api_key = self._get_api_key()
        if api_key:
            payload["api_key"] = api_key

        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(
                f"{url}/translate",
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
            return data["translatedText"]
