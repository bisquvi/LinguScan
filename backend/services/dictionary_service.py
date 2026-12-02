import asyncio
import logging
import os
from urllib.parse import quote

import httpx

logger = logging.getLogger(__name__)

FREE_DICT_URL = "https://api.dictionaryapi.dev/api/v2/entries/en/{word}"
TIMEOUT = 8.0


async def _fetch_from_free_dict(word: str) -> dict | None:
    safe_word = quote(word.strip().lower(), safe="")
    if not safe_word:
        return None
    url = FREE_DICT_URL.format(word=safe_word)
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        try:
            resp = await client.get(url)
            if resp.status_code != 200:
                return None

            data = resp.json()
            if not isinstance(data, list) or not data:
                return None

            entry = data[0]
            meanings = entry.get("meanings", [])

            phonetic = entry.get("phonetic") or ""
            audio_url = ""
            for ph in entry.get("phonetics", []):
                if not phonetic and ph.get("text"):
                    phonetic = ph["text"]
                if not audio_url and ph.get("audio"):
                    raw_audio = str(ph["audio"]).strip()
                    if raw_audio.startswith("//"):
                        raw_audio = "https:" + raw_audio
                    if raw_audio.startswith("https://"):
                        audio_url = raw_audio

            meaning_en = ""
            example_text = ""

            for meaning in meanings:
                definitions = meaning.get("definitions", [])
                if not definitions:
                    continue
                for defn in definitions:
                    if not meaning_en and defn.get("definition"):
                        meaning_en = defn["definition"]
                    if not example_text and defn.get("example"):
                        example_text = defn["example"]
                    if meaning_en and example_text:
                        break
                if meaning_en and example_text:
                    break

            if not meaning_en:
                return None

            return {
                "meaning_en": meaning_en,
                "example": example_text or "",
                "phonetic": phonetic or None,
                "audio_url": audio_url or None,
            }

        except Exception as e:
            logger.warning("[DictionaryService] Free Dict API error: %s", e)
            return None


def _translate_meaning(meaning_en: str, target_lang: str = "tr") -> str:
    if target_lang.lower() == "en":
        return meaning_en
    try:
        from deep_translator import GoogleTranslator
        translated = GoogleTranslator(source="en", target=target_lang).translate(meaning_en)
        return translated or meaning_en
    except Exception as e:
        logger.warning("[DictionaryService] Meaning translation error: %s", e)
        return meaning_en


async def _generate_example_with_ollama(word: str) -> str:
    ollama_url = os.getenv("OLLAMA_URL", "http://localhost:11434")
    ollama_model = os.getenv("OLLAMA_MODEL", "llama3")
    safe_word = word.strip()[:80]

    prompt = (
        f"Write one short, simple English example sentence that clearly shows the meaning of the word '{safe_word}'. "
        "Just the sentence, nothing else. End with a period."
    )
    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            resp = await client.post(
                f"{ollama_url}/api/generate",
                json={
                    "model": ollama_model,
                    "prompt": prompt,
                    "stream": False,
                    "options": {"temperature": 0.3, "num_predict": 80},
                },
            )
            resp.raise_for_status()
            sentence = resp.json().get("response", "").strip()
            if (sentence.startswith('"') and sentence.endswith('"')) or (
                sentence.startswith("'") and sentence.endswith("'")
            ):
                sentence = sentence[1:-1].strip()
            return sentence
        except Exception as e:
            logger.warning("[DictionaryService] Ollama example generation error: %s", e)
            return ""


async def get_word_details(
    word: str,
    source_lang: str = "en",
    target_lang: str = "tr",
    use_ollama_fallback: bool = True,
) -> dict:
    cleaned = word.strip()
    is_single_word = len(cleaned.split()) == 1

    if is_single_word and source_lang.lower() == "en":
        dict_result = await _fetch_from_free_dict(cleaned)

        if dict_result:
            meaning_en = dict_result["meaning_en"]
            example = dict_result["example"]

            meaning_translated = await asyncio.to_thread(
                _translate_meaning, meaning_en, target_lang
            )

            if not example and use_ollama_fallback:
                example = await _generate_example_with_ollama(cleaned)

            return {
                "meaning": meaning_translated,
                "example": example,
                "source": "dictionary",
                "phonetic": dict_result.get("phonetic"),
                "audio_url": dict_result.get("audio_url"),
            }

    if use_ollama_fallback:
        from services.ai_service import get_meaning_and_example
        ollama_result = await get_meaning_and_example(cleaned, is_word=is_single_word)
        return {
            **ollama_result,
            "source": "ollama",
            "phonetic": None,
            "audio_url": None,
        }

    return {"meaning": "", "example": "", "source": "none", "phonetic": None, "audio_url": None}
