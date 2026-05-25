# LinguScan

Yüklenen görsellerdeki İngilizce metinleri OCR ile algılayan, çeviren ve aralıklı tekrar (spaced repetition) mantığıyla kelime öğrenmeyi destekleyen tam yığın bir uygulamadır.

## Özellikler

- 🔍 **Çift OCR Motoru** — EasyOCR ve PaddleOCR arasında seçim yapılabilir
- 🌐 **Çeviri** — Birden fazla çeviri sağlayıcısı (Google, DeepL, MyMemory, LibreTranslate, Ollama)
- 📚 **Kelime Desteği** — Kelimeleri ve cümleleri farklı destelere kaydet
- 🃏 **Quiz Modu** — Aralıklı tekrar (SRS) sistemi ile quiz
- 📖 **Okuma Modu** — Görselden çıkarılan metni etkileşimli oku
- 📊 **İstatistikler** — Öğrenme grafikleri ve haftalık ilerleme

## OCR Motorları

### EasyOCR
- Python tabanlı, PyTorch destekli OCR kütüphanesi
- Geniş dil desteği (80+ dil); bu projede `en` (İngilizce) kullanılmaktadır
- CPU üzerinde de çalışır; GPU varsa otomatik olarak kullanır
- Referans: [github.com/JaidedAI/EasyOCR](https://github.com/JaidedAI/EasyOCR)

### PaddleOCR
- Baidu tarafından geliştirilen, PaddlePaddle tabanlı OCR çerçevesi
- Açı sınıflandırma (`use_angle_cls=True`) ve ONNX desteği ile esnek yapılandırma
- Özellikle baskılı metinlerde yüksek doğruluk sağlar
- Bu projede `lang='en'` ile İngilizce metinler için yapılandırılmıştır
- Referans: [github.com/PaddlePaddle/PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)

OCR motoru, uygulama içindeki **Ayarlar** ekranından kolayca değiştirilebilir.

## Klasör Yapısı

```
.
├── backend/                  # FastAPI — OCR, çeviri, SRS servisleri
│   ├── routers/              # Endpoint grupları (auth, ocr, cards, ...)
│   ├── services/
│   │   ├── ocr_service.py    # EasyOCR & PaddleOCR entegrasyonu
│   │   └── translation/      # Çeviri sağlayıcıları
│   ├── models.py
│   ├── schemas.py
│   ├── database.py
│   └── requirements.txt
├── frontend/                 # Expo / React Native istemcisi
│   ├── App.tsx
│   └── src/
│       ├── screens/
│       ├── components/
│       └── services/
├── docker-compose.yml        # DB + Backend + Ollama
└── .env.example              # Ortam değişkeni şablonu
```

## Kurulum

### Gereksinimler

- Docker ve Docker Compose
- Node.js 18+ (frontend için)

### 1. Ortam Değişkenlerini Ayarla

```cmd
cp .env.example .env
```

`.env` dosyasını düzenleyerek veritabanı bilgilerini ve isteğe bağlı API anahtarlarını gir.

### 2. Backend (Docker)

Proje kök dizininde:

```cmd
docker compose up -d --build
```

API varsayılan olarak `http://localhost:8000` adresinde açılır.  
Swagger dokümantasyonu: `http://localhost:8000/docs`

#### Ollama (LLM tabanlı çeviri / anlam zenginleştirme)

```cmd
docker compose exec ollama ollama run llama3
```

GPU desteği için `docker-compose.yml` içindeki `deploy` bloklarındaki yorum satırlarını kendi ortamına göre aç.

### 3. Frontend

```cmd
cd frontend
npm install
npm start
```

Tarayıcıda `http://localhost:8081` adresinden erişilebilir.

## OCR Motoru Seçimi

Uygulama içinde **Ayarlar** ekranından motor değiştirilebilir. Alternatif olarak API seviyesinde:

```
POST /api/process-image?engine=easyocr
POST /api/process-image?engine=paddleocr
```

| Motor | Hız | Doğruluk | GPU |
|-------|-----|----------|-----|
| EasyOCR | Orta | Yüksek | Opsiyonel |
| PaddleOCR | Hızlı | Çok Yüksek | Opsiyonel |

## Kimlik Doğrulama

- Deste, cümle destesi, quiz ve kullanıcı ayarları endpoint'leri giriş gerektirir.
- Parolalar **bcrypt** ile hashlenir; eski SHA-256 hash'ler otomatik olarak migrate edilir.
- Token tabanlı kimlik doğrulama kullanılmaktadır.
- Demo kullanıcı varsayılan olarak oluşturulmaz. Yalnızca `SEED_DEMO_USER=true` ile geliştirme ortamında örnek kullanıcı eklenebilir.

## Ortam Değişkenleri

| Değişken | Açıklama | Zorunlu |
|----------|----------|---------|
| `DATABASE_URL` | PostgreSQL bağlantı dizesi | ✅ |
| `OLLAMA_URL` | Ollama API adresi | Önerilen |
| `CORS_ALLOW_ORIGINS` | Virgülle ayrılmış izinli origin listesi | Önerilen |
| `SEED_DEMO_USER` | Geliştirme ortamı demo kullanıcısı (`true`/`false`) | ❌ |
| `GOOGLE_TRANSLATE_API_KEY` | Google Cloud Translate API anahtarı | ❌ |
| `DEEPL_API_KEY` | DeepL API anahtarı | ❌ |
| `YANDEX_TRANSLATE_API_KEY` | Yandex Translate API anahtarı | ❌ |
| `LIBRETRANSLATE_URL` | LibreTranslate sunucu adresi | ❌ |
| `LIBRETRANSLATE_API_KEY` | LibreTranslate API anahtarı | ❌ |

## Kullanım

1. Ana ekranda bir görsel seç; OCR metinleri otomatik olarak algılanır.
2. Kelime kutucuklarına tıklayarak çeviri ve anlam bilgisini görüntüle.
3. Giriş yaptıktan sonra kelime veya cümleleri destelere ekle.
4. **Quiz Modu** ile eklediğin kartları tekrar et.
5. **İstatistikler** ekranından öğrenme grafiklerini takip et.

## Geliştirici Notları

- Backend, uygulama başlarken her iki OCR modelini de bellekte tutar (`preload_models`). Bu ilk yüklemede gecikmeye yol açabilir; sunucu başladıktan sonra `/` endpoint'i `"status": "ok"` dönene kadar bekle.
- `node_modules/` klasörü Git'te izlenmez; `npm install` ile kurulması gerekir.
- `__pycache__/` ve `.venv/` klasörleri `.gitignore` tarafından hariç tutulmuştur.
