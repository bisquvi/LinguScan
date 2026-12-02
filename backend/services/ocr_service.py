import os
os.environ["FLAGS_enable_pir_api"] = "0"
os.environ["FLAGS_use_mkldnn"] = "0"

import easyocr
import cv2
import numpy as np
import re

_PUNCT_ONLY = re.compile(r'^[\W_]+$')

_easyocr_reader = None
_paddleocr_reader = None


# EasyOCR motorunu getir
def _get_easyocr_reader():
    return _easyocr_reader


# PaddleOCR motorunu getir
def _get_paddleocr_reader():
    return _paddleocr_reader


# OCR motorlarının hazır olma durumunu getir
def get_ocr_status() -> dict:
    return {
        "easyocr_ready": _easyocr_reader is not None,
        "paddleocr_ready": _paddleocr_reader is not None,
    }


# OCR modellerini önceden yükle
def preload_models():
    """Her iki OCR modelini uygulama başlarken yükler (eager load)."""
    global _easyocr_reader, _paddleocr_reader

    try:
        print("[OCR] EasyOCR modeli yükleniyor...")
        _easyocr_reader = easyocr.Reader(['en'])
        print("[OCR] EasyOCR modeli hazır.")
    except Exception as exc:
        print(f"[OCR] EasyOCR yüklenemedi: {exc}")

    try:
        print("[OCR] PaddleOCR modeli yükleniyor...")
        from paddleocr import PaddleOCR
        _paddleocr_reader = PaddleOCR(use_angle_cls=True, lang='en', use_onnx=False)
        print("[OCR] PaddleOCR modeli hazır.")
    except Exception as exc:
        print(f"[OCR] PaddleOCR yüklenemedi: {exc}")

    print("[OCR] Model ön yükleme tamamlandı.")


# Bounding box formatını dikdörtgen koordinatlarına çevir
def _bbox_to_rect(bbox):
    top_left = bbox[0]
    bottom_right = bbox[2]
    x = int(top_left[0])
    y = int(top_left[1])
    w = int(bottom_right[0] - top_left[0])
    h = int(bottom_right[1] - top_left[1])
    return x, y, w, h


# Cümle kutusunu kelime kutularına böl
def _split_word_boxes(text: str, x: int, y: int, w: int, h: int):
    
    tokens = text.split()
    if not tokens:
        return []

    total_chars = sum(len(t) for t in tokens)
    if total_chars == 0:
        return []

    result = []
    cursor_x = x
    for token in tokens:
        ratio = len(token) / total_chars
        token_w = max(4, int(w * ratio))

        clean = token.strip('.,;:!?"\'()[]{}&%@#')
        if not _PUNCT_ONLY.match(token) and clean:
            result.append({
                "text": clean,
                "box": {
                    "x": cursor_x,
                    "y": y,
                    "width": token_w,
                    "height": h,
                }
            })
        cursor_x += token_w

    return result


# Kelimenin cümle sınırları içinde olup olmadığını kontrol et
def _is_inside(word_box: dict, sx: int, sy: int, sw: int, sh: int, tolerance: int = 8) -> bool:
    wx = word_box["box"]["x"] + word_box["box"]["width"] / 2
    wy = word_box["box"]["y"] + word_box["box"]["height"] / 2
    return (sx - tolerance <= wx <= sx + sw + tolerance and
            sy - tolerance <= wy <= sy + sh + tolerance)


# Görüntüyü EasyOCR ile işle
def _process_with_easyocr(image):
    reader = _get_easyocr_reader()
    if reader is None:
        raise RuntimeError("EasyOCR modeli hâlâ yükleniyor, lütfen birkaç saniye sonra tekrar deneyin.")
    #Pass 1: sentence / paragraph level 
    sentence_results = reader.readtext(image, paragraph=True)

    #Pass 2: segment level (EasyOCR groups roughly by word/phrase)
    segment_results = reader.readtext(image, paragraph=False, width_ths=0.3, min_size=8)

    all_words = []
    for (bbox, text, _prob) in segment_results:
        x, y, w, h = _bbox_to_rect(bbox)
        if w <= 0 or h <= 0:
            continue
        all_words.extend(_split_word_boxes(text, x, y, w, h))

    # Cümle bitiş işareti (. ! ?) ile bitmeyen paragrafları birleştir
    merged_results = []
    for row in sentence_results:
        bbox, text = row[0], row[1]
        text_clean = text.strip()
        if not text_clean:
            continue
        
        # Eğer önceki paragraf cümleyi sonlandıran bir noktalama ile bitmediyse, şimdikiyle birleştir
        if merged_results and merged_results[-1][1].strip() and merged_results[-1][1].strip()[-1] not in {'.', '!', '?'}:
            prev_bbox, prev_text = merged_results[-1]
            p_xs = [prev_bbox[0][0], prev_bbox[1][0], prev_bbox[2][0], prev_bbox[3][0], bbox[0][0], bbox[1][0], bbox[2][0], bbox[3][0]]
            p_ys = [prev_bbox[0][1], prev_bbox[1][1], prev_bbox[2][1], prev_bbox[3][1], bbox[0][1], bbox[1][1], bbox[2][1], bbox[3][1]]
            min_x, max_x = min(p_xs), max(p_xs)
            min_y, max_y = min(p_ys), max(p_ys)
            combined_bbox = [[min_x, min_y], [max_x, min_y], [max_x, max_y], [min_x, max_y]]
            merged_results[-1] = (combined_bbox, prev_text + " " + text)
        else:
            merged_results.append((bbox, text))

    ocr_data = []
    for row in merged_results:
        bbox, paragraph_text = row[0], row[1]
        sx, sy, sw, sh = _bbox_to_rect(bbox)
        if sw <= 0 or sh <= 0:
            continue

        matched = [w for w in all_words if _is_inside(w, sx, sy, sw, sh)]

        seen = set()
        unique_words = []
        for w in matched:
            key = (w["text"].lower(), w["box"]["x"])
            if key not in seen:
                seen.add(key)
                unique_words.append(w)

        # Cümleleri . ! ? işaretlerine göre ayır
        raw_sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s*', paragraph_text) if s.strip()]

        word_index = 0
        for s_text in raw_sentences:
            s_clean_tokens = []
            for token in s_text.split():
                clean = token.strip('.,;:!?"\'()[]{}&%@#')
                if not _PUNCT_ONLY.match(token) and clean:
                    s_clean_tokens.append(clean)
            
            scount = len(s_clean_tokens)
            s_words = unique_words[word_index:word_index+scount]
            word_index += scount

            if s_words:
                min_x = min(w["box"]["x"] for w in s_words)
                min_y = min(w["box"]["y"] for w in s_words)
                max_r = max(w["box"]["x"] + w["box"]["width"] for w in s_words)
                max_b = max(w["box"]["y"] + w["box"]["height"] for w in s_words)
                
                padding = 4
                s_box = {
                    "x": max(0, min_x - padding),
                    "y": max(0, min_y - padding),
                    "width": (max_r - min_x) + padding * 2,
                    "height": (max_b - min_y) + padding * 2
                }
            else:
                # Fallback
                s_box = {"x": sx, "y": sy, "width": sw, "height": sh}

            ocr_data.append({
                "text": s_text,
                "box": s_box,
                "words": s_words,
            })

    return ocr_data


# Görüntüyü PaddleOCR ile işle
def _process_with_paddleocr(image):
    ocr = _get_paddleocr_reader()
    if ocr is None:
        raise RuntimeError("PaddleOCR modeli hâlâ yükleniyor, lütfen birkaç saniye sonra tekrar deneyin veya Ayarlar'dan EasyOCR seçin.")
    result = ocr.ocr(image)
    
    if not result or not result[0]:
        return []
        
    lines = result[0]
    
    # Extract line data
    line_data = []
    for line in lines:
        box = line[0]
        text = line[1][0]
        
        xs = [pt[0] for pt in box]
        ys = [pt[1] for pt in box]
        min_x = int(min(xs))
        min_y = int(min(ys))
        max_x = int(max(xs))
        max_y = int(max(ys))
        
        w = max_x - min_x
        h = max_y - min_y
        
        line_data.append({
            "text": text,
            "x": min_x,
            "y": min_y,
            "w": w,
            "h": h,
            "center_y": min_y + h / 2
        })
        
    if not line_data:
        return []
        
    # Sort lines by y then x
    line_data.sort(key=lambda item: (item["center_y"], item["x"]))
    
    # Calculate average line height
    avg_height = sum(item["h"] for item in line_data) / len(line_data)
    vertical_threshold = avg_height * 1.5
    
    # Group lines into paragraphs based on proximity
    groups = []
    current_group = [line_data[0]]
    
    for i in range(1, len(line_data)):
        prev_line = current_group[-1]
        curr_line = line_data[i]
        
        # Check vertical distance
        if abs(curr_line["center_y"] - prev_line["center_y"]) <= vertical_threshold:
            current_group.append(curr_line)
        else:
            groups.append(current_group)
            current_group = [curr_line]
            
    if current_group:
        groups.append(current_group)

    # Nokta, ünlem veya soru işaretiyle bitmeyen satır gruplarını birleştir
    merged_groups = []
    for group in groups:
        group_text = " ".join(item["text"] for item in group)
        if not group_text.strip():
            continue
            
        if merged_groups and merged_groups[-1]["text"].strip() and merged_groups[-1]["text"].strip()[-1] not in {'.', '!', '?'}:
            merged_groups[-1]["lines"].extend(group)
            merged_groups[-1]["text"] += " " + group_text
        else:
            merged_groups.append({
                "lines": group,
                "text": group_text
            })
        
    ocr_data = []
    
    # Grupları cümlelere dönüştür (EasyOCR formatında)
    for m_group in merged_groups:
        paragraph_text = m_group["text"]
        group = m_group["lines"]
        
        # EasyOCR'daki kelime toplama fonksiyonunun aynısını kullan
        all_words = []
        for item in group:
            all_words.extend(_split_word_boxes(item["text"], item["x"], item["y"], item["w"], item["h"]))
            
        # Cümleleri . ! ? işaretlerine göre ayır
        raw_sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s*', paragraph_text) if s.strip()]
        
        word_index = 0
        for s_text in raw_sentences:
            s_clean_tokens = []
            for token in s_text.split():
                clean = token.strip('.,;:!?"\'()[]{}&%@#')
                if not _PUNCT_ONLY.match(token) and clean:
                    s_clean_tokens.append(clean)
            
            scount = len(s_clean_tokens)
            s_words = all_words[word_index:word_index+scount]
            word_index += scount
            
            if s_words:
                min_x = min(w["box"]["x"] for w in s_words)
                min_y = min(w["box"]["y"] for w in s_words)
                max_r = max(w["box"]["x"] + w["box"]["width"] for w in s_words)
                max_b = max(w["box"]["y"] + w["box"]["height"] for w in s_words)
                
                padding = 4
                s_box = {
                    "x": max(0, min_x - padding),
                    "y": max(0, min_y - padding),
                    "width": (max_r - min_x) + padding * 2,
                    "height": (max_b - min_y) + padding * 2
                }
            else:
                # Fallback to group bounding box
                min_x = min(item["x"] for item in group)
                min_y = min(item["y"] for item in group)
                max_r = max(item["x"] + item["w"] for item in group)
                max_b = max(item["y"] + item["h"] for item in group)
                s_box = {"x": min_x, "y": min_y, "width": max_r - min_x, "height": max_b - min_y}
                
            ocr_data.append({
                "text": s_text,
                "box": s_box,
                "words": s_words,
            })
            
    return ocr_data


# Görüntüyü OCR öncesinde iyileştir
def preprocess_image(image):

    if image is None:
        return None, 1.0

    h, w = image.shape[:2]

    # 1) Akıllı Yeniden Boyutlandırma (Smart Resizing)
    # Büyük kamera fotoğrafları hızı aşırı düşürür, çok küçük resimler ise okunamaz.
    max_dim = 1800
    min_dim = 600
    scale = 1.0

    if max(h, w) > max_dim:
        scale = max_dim / max(h, w)
        image = cv2.resize(image, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    elif min(h, w) < min_dim:
        scale = min_dim / min(h, w)
        image = cv2.resize(image, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)

    # 2) YCrCb Renk Uzayında Yerel Kontrast İyileştirme (CLAHE)
    # Sert siyah-beyaz binarization (threshold) derin öğrenme modellerinin (EasyOCR/PaddleOCR)
    # doğruluk oranını düşürür. Bunun yerine renkler korunur ve sadece parlaklık (Y) dengelenir.
    ycrcb = cv2.cvtColor(image, cv2.COLOR_BGR2YCrCb)
    y, cr, cb = cv2.split(ycrcb)
    
    # clipLimit=1.5 ile parlamayı ve gürültü artışını önler.
    clahe = cv2.createCLAHE(clipLimit=1.5, tileGridSize=(8, 8))
    y_enhanced = clahe.apply(y)
    
    ycrcb_enhanced = cv2.merge([y_enhanced, cr, cb])
    enhanced = cv2.cvtColor(ycrcb_enhanced, cv2.COLOR_YCrCb2BGR)

    # 3) Kenar Koruyucu Yumuşatma (Bilateral Filter)
    # Standart medyan/gaussian filtreler harf kenarlarını yuvarlatarak OCR'ı zorlaştırır.
    # Bilateral filtre ise düz zeminlerdeki gürültüyü silerken metin sınırlarını keskin tutar.
    processed = cv2.bilateralFilter(enhanced, d=5, sigmaColor=50, sigmaSpace=50)

    return processed, scale


MAX_IMAGE_PIXELS = 25_000_000  # Prevent decompression bombs (~5000x5000)


# Görüntüyü OCR işleminden geçir ve sonuçları getir
def process_image_for_ocr(image_bytes: bytes, engine: str = "easyocr"):
    if not image_bytes:
        raise ValueError("Boş görsel dosyası gönderildi.")

    image = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Geçersiz veya bozuk görsel dosyası.")

    h, w = image.shape[:2]
    if h <= 0 or w <= 0 or (h * w) > MAX_IMAGE_PIXELS:
        raise ValueError("Görsel çözünürlüğü izin verilen sınırı aşıyor (en fazla 25 MP).")

    processed, scale = preprocess_image(image)

    if engine.lower() == "paddleocr":
        ocr_data = _process_with_paddleocr(processed)
    else:
        ocr_data = _process_with_easyocr(processed)

    # Ölçeklendirmeyi geri alarak kutucuk koordinatlarını orijinal resme hizalanır
    if scale != 1.0:
        inv_scale = 1.0 / scale
        for item in ocr_data:
            item["box"]["x"] = int(item["box"]["x"] * inv_scale)
            item["box"]["y"] = int(item["box"]["y"] * inv_scale)
            item["box"]["width"] = int(item["box"]["width"] * inv_scale)
            item["box"]["height"] = int(item["box"]["height"] * inv_scale)
            
            for w_box in item.get("words", []):
                w_box["box"]["x"] = int(w_box["box"]["x"] * inv_scale)
                w_box["box"]["y"] = int(w_box["box"]["y"] * inv_scale)
                w_box["box"]["width"] = int(w_box["box"]["width"] * inv_scale)
                w_box["box"]["height"] = int(w_box["box"]["height"] * inv_scale)

    return ocr_data
