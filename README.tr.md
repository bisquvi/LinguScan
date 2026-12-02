# LinguScan

> **English Documentation:** [README.md](./README.md)

**LinguScan**, kitap sayfalarını, ekran görüntülerini, web makalelerini ve yapıştırılan metinleri OCR ile algılayıp çeviren ve **SM-2 aralıklı tekrar (spaced repetition)** sistemiyle kelime öğrenmeyi destekleyen açık kaynaklı full-stack bir uygulamadır.

## Uygulama Görselleri

| OCR Tarama, Anlık Çeviri & IPA Telaffuz | Kelime Destesi, TTS, Anki/CSV Dışa Aktarım & Paylaşım |
| :---: | :---: |
| ![OCR Tarama ve Çeviri](./docs/screenshots/ocr-scan.png) | ![Deste Detayı](./docs/screenshots/deck-detail.png) |

| Aralıklı Tekrar (SM-2) Quiz Ekranı | Haftalık Grafik, Seri (Streak) & İstatistikler |
| :---: | :---: |
| ![Quiz Ekranı](./docs/screenshots/quiz-screen.png) | ![İstatistik Paneli](./docs/screenshots/stats-dashboard.png) |

## Özellikler

- **Çift OCR Motoru** — **EasyOCR** ve **PaddleOCR** arasında seçim; mobilde **kamera taraması**, web'de **`Ctrl+V` ekran görüntüsü yapıştırma** ve tek tıkla **Örnek Görselle Dene** modu.
- **Çoklu Çeviri Sağlayıcısı & Sözlük Zenginleştirme** — Google Translate (ücretsiz), MyMemory, DeepL, Google Cloud, Yandex, LibreTranslate ve yerel **Ollama** desteği ile otomatik yedekleme (fallback).
- **Sesli Telaffuz (TTS) & IPA Fonetik** — Kelime modalında, kart detayında ve quizlerde tek tıkla telaffuz dinleme.
- **Güvenli Okuma Modu (Reading Mode)** — SSRF/XSS korumalı **Temiz Okuma Görünümü (Reader View)** veya doğrudan **Metin Yapıştır** sekmesi ile tıklayarak çeviri.
- **Gerçek SRS Quiz Sistemi** — Recall ve Çoktan Seçmeli modlarda **"Tekrar Zamanı Gelenler (`next_review`)"** kuyruğu.
- **Deste Yönetimi, Paylaşım ve Dışa Aktarım** — Kelime/cümle destesi düzenleme, Excel (`.xlsx`) içe aktarım, **Anki (`.tsv`) / CSV / JSON** dışa aktarım ve paylaşım kodu ile deste kopyalama.
- **Haftalık İstatistikler & Seri (Streak)** — Son 7 gün tekrar grafiği, günlük hedef takibi ve en zorlanılan kelimeler.
- **Çapraz Platform** — Expo / React Native ile **Web**, **Android (APK)** ve **iOS** uyumlu.

## Kurulum

### Gereksinimler

- Docker ve Docker Compose
- Node.js 18+

### 1. Ortam Değişkenleri

```bash
cp .env.example .env
```

`.env` dosyasını düzenleyerek veritabanı parolasını ve isteğe bağlı çeviri API anahtarlarını girin.

### 2. Backend (Docker)

```bash
docker compose up -d --build
```

- API: `http://localhost:8000`
- Swagger dokümantasyonu: `http://localhost:8000/docs`
- Sağlık kontrolü: `http://localhost:8000/health/ready`

### 3. Frontend (Expo)

```bash
cd frontend
npm install
npm start
```

- Web arayüzü: `http://localhost:8081`
- Farklı bir API sunucusuna bağlanmak için `EXPO_PUBLIC_API_URL` ortam değişkenini tanımlayabilirsiniz.

## Testler

```bash
# Backend testleri
cd backend
pytest -v

# Frontend TypeScript kontrolü
cd frontend
npx tsc --noEmit
```

## Lisans

Bu proje [MIT Lisansı](./LICENSE) altında lisanslanmıştır.
