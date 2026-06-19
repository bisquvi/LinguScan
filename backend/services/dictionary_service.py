import asyncio
import httpx

FREE_DICT_URL = "https://api.dictionaryapi.dev/api/v2/entries/en/{word}"
TIMEOUT = 8.0


# Kelimeyi Free Dictionary API üzerinden getir
async def _fetch_from_free_dict(word: str) -> dict | None:

    url = FREE_DICT_URL.format(word=word.strip().lower())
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

            meaning_en = ""
            example_text = ""

            for meaning in meanings:
                definitions = meaning.get("definitions", [])
                if not definitions:
                    continue
                defn = definitions[0]
                if not meaning_en and defn.get("definition"):
                    meaning_en = defn["definition"]
                if not example_text and defn.get("example"):
                    example_text = defn["example"]
                if meaning_en and example_text:
                    break

            if not meaning_en:
                return None

            return {"meaning_en": meaning_en, "example": example_text or ""}

        except Exception as e:
            print(f"[DictionaryService] Free Dict API error: {e}")
            return None


def _translate_meaning_to_turkish(meaning_en: str) -> str:
    try:
        from deep_translator import GoogleTranslator
        translated = GoogleTranslator(source="en", target="tr").translate(meaning_en)
        return translated or meaning_en
    except Exception as e:
        print(f"[DictionaryService] Meaning translation error: {e}")
        return meaning_en


async def _generate_example_with_ollama(word: str) -> str:
    import os
    import httpx as _httpx

    OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
    OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3")

    prompt = (
        f"Write one short, simple English example sentence that clearly shows the meaning of the word '{word}'. "
        "Just the sentence, nothing else. End with a period."
    )
    async with _httpx.AsyncClient(timeout=30.0) as client:
        try:
            resp = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={
                    "model": OLLAMA_MODEL,
                    "prompt": prompt,
                    "stream": False,
                    "options": {"temperature": 0.3, "num_predict": 80},
                },
            )
            resp.raise_for_status()
            sentence = resp.json().get("response", "").strip()
            # Tırnak işaretlerini temizle
            if (sentence.startswith('"') and sentence.endswith('"')) or \
               (sentence.startswith("'") and sentence.endswith("'")):
                sentence = sentence[1:-1].strip()
            return sentence
        except Exception as e:
            print(f"[DictionaryService] Ollama example generation error: {e}")
            return ""


# Kelimenin detaylarını sözlük veya yapay zeka aracılığıyla getir
async def get_word_details(word: str, use_ollama_fallback: bool = True) -> dict:

    is_single_word = len(word.strip().split()) == 1

    if is_single_word:
        dict_result = await _fetch_from_free_dict(word)

        if dict_result:
            meaning_en = dict_result["meaning_en"]
            example = dict_result["example"]

            # Anlamı Türkçeye çevir (executor'da çalıştır — senkron kütüphane)
            loop = asyncio.get_event_loop()
            meaning_tr = await loop.run_in_executor(
                None, _translate_meaning_to_turkish, meaning_en
            )

            # Örnek cümle yoksa Ollama'dan üret
            if not example and use_ollama_fallback:
                print(f"[DictionaryService] '{word}' → örnek cümle yok, Ollama üretiyor...")
                example = await _generate_example_with_ollama(word)

            print(f"[DictionaryService] '{word}' → Dictionary ✓ | anlam Türkçeye çevrildi | örnek: {'✓' if example else '✗'}")
            return {"meaning": meaning_tr, "example": example, "source": "dictionary"}

        else:
            print(f"[DictionaryService] '{word}' → Dictionary MISS → Ollama")

    #kelime dictionary apide bulunamadı veya çok kelimeli ifade
    if use_ollama_fallback:
        from services.ai_service import get_meaning_and_example
        ollama_result = await get_meaning_and_example(word, is_word=is_single_word)
        return {**ollama_result, "source": "ollama"}

    return {"meaning": "", "example": "", "source": "none"}
