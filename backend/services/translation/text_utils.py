import re
import unicodedata


# Metni küçük harfe çevir ve boşlukları temizle
def normalize_text(text: str) -> str:
    text = unicodedata.normalize("NFC", text).strip().lower()
    if " " not in text:
        text = re.sub(r"^[^\w]+|[^\w]+$", "", text)
    return text
