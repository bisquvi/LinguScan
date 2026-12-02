import os
import httpx
from .base_provider import TranslationProvider

TIMEOUT = 30.0  # Ollama can be slow on CPU; generous timeout as last-resort fallback


class OllamaTranslateProvider(TranslationProvider):

    name = "ollama"

    def _get_url(self) -> str:
        return os.getenv("OLLAMA_URL", "http://localhost:11434").strip().rstrip("/")

    def _get_model(self) -> str:
        return os.getenv("OLLAMA_MODEL", "llama3").strip() or "llama3"

    def is_configured(self) -> bool:
        return bool(self._get_url())

    async def translate(self, text: str, source_lang: str, target_lang: str) -> str:
        prompt = (
            f"Translate the following word or sentence from {source_lang} to {target_lang}. "
            "Return only the translation, nothing else.\n\n"
            f"{text}"
        )

        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.post(
                f"{self._get_url()}/api/generate",
                json={
                    "model": self._get_model(),
                    "prompt": prompt,
                    "stream": False,
                    "options": {
                        "temperature": 0.1,
                        "top_p": 0.9,
                    },
                },
            )
            response.raise_for_status()
            data = response.json()
            result = data.get("response", "").strip()
            if not result:
                raise RuntimeError("Ollama returned empty translation")

            if (result.startswith('"') and result.endswith('"')) or (
                result.startswith("'") and result.endswith("'")
            ):
                result = result[1:-1].strip()

            return result
