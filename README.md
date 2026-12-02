# LinguScan

> **Read in Turkish / Türkçe Dokümantasyon:** [README.tr.md](./README.tr.md)

**LinguScan** is an open-source, full-stack language learning platform that turns book pages, screenshots, web articles, and pasted text into interactive vocabulary & spaced-repetition (SM-2) flashcards.

## Screenshots

| OCR Scan, Instant Translation & IPA Pronunciation | Vocabulary Deck, TTS, Export & Sharing |
| :---: | :---: |
| ![OCR Scan & Translation](./docs/screenshots/ocr-scan.png) | ![Deck Detail & Anki/CSV Export](./docs/screenshots/deck-detail.png) |

| Spaced Repetition (SM-2) Quiz Mode | Weekly Progress, Streak & Goal Analytics |
| :---: | :---: |
| ![Multiple-Choice Quiz](./docs/screenshots/quiz-screen.png) | ![Stats Dashboard](./docs/screenshots/stats-dashboard.png) |

## Key Features

- **Dual OCR Engine** — Switch seamlessly between **EasyOCR** and **PaddleOCR**; supports gallery upload, mobile camera scan, Web `Ctrl+V` clipboard paste, and a 1-click Demo Sample.
- **Multi-Provider Translation & Dictionary Enrichment** — Automatic fallback across Google Translate (free), MyMemory, DeepL, Google Cloud, Yandex, LibreTranslate, and local **Ollama** LLMs.
- **Pronunciation Audio & IPA Phonetics** — Listen to native dictionary audio or Text-to-Speech (TTS) directly from translation popups, flashcards, and quizzes.
- **Interactive Reading Mode** — Open web articles in a sanitized, SSRF-protected **Reader View** or paste any text for instant click-to-translate reading.
- **Spaced Repetition (SM-2) Quizzes** — Recall & Multiple-Choice modes with **Due-Card Queue** filtering (`next_review`), duplicate-review protection, and difficulty tracking.
- **Decks, Sharing & Export** — Create, edit, and organize word & sentence decks; import from Excel (`.xlsx`); export to **Anki (`.tsv`)**, **CSV**, or **JSON**; share & clone decks via share codes.
- **Weekly Progress & Streak Analytics** — Track daily goals, study streaks, 7-day review charts, and hardest/best-known words.
- **Cross-Platform Client** — Built with React Native & Expo for **Web**, **Android (APK)**, and **iOS**.

## Architecture

```mermaid
flowchart LR
    Client["Expo Client (Web / Android / iOS)"] -->|REST API + Bearer Auth| API["FastAPI Backend"]
    API --> DB[(PostgreSQL 15)]
    API --> OCR["EasyOCR / PaddleOCR (Threadpool)"]
    API --> Trans["Translation Fallback Chain"]
    API --> Ollama["Ollama Local LLM"]
    API --> Reader["SSRF-Safe HTML Sanitizer (Reading Mode)"]
```

## Project Structure

```text
.
├── backend/
│   ├── routers/              # auth, ocr, cards, sentences, library, settings, reading
│   ├── services/             # ocr_service, srs_service, dictionary_service, rate_limiter, translation/
│   ├── tests/                # pytest unit & integration tests
│   ├── models.py
│   ├── schemas.py
│   ├── database.py
│   └── Dockerfile
├── frontend/                 # Expo / React Native (Web, Android, iOS)
│   ├── App.tsx
│   ├── app.json & eas.json
│   └── src/
│       ├── api/
│       ├── components/
│       ├── context/
│       ├── screens/
│       ├── types/
│       └── utils/
├── .github/workflows/ci.yml  # GitHub Actions CI (pytest + tsc)
├── docker-compose.yml        # PostgreSQL + FastAPI + Ollama
├── schema.sql                # Standalone PostgreSQL schema
└── .env.example
```

## Quick Start

### Prerequisites

- Docker & Docker Compose
- Node.js 18+

### 1. Configure Environment Variables

```bash
cp .env.example .env
```

Edit `.env` to set `POSTGRES_PASSWORD` and any optional translation API keys.

### 2. Start Backend Stack (Docker)

```bash
docker compose up -d --build
```

- API: `http://localhost:8000`
- Swagger UI: `http://localhost:8000/docs`
- Health endpoints: `GET /health/live` and `GET /health/ready`

### 3. Start Frontend (Expo)

```bash
cd frontend
npm install
npm start
```

- Web: `http://localhost:8081`
- To point the frontend at a custom/production backend URL, set `EXPO_PUBLIC_API_URL=https://api.yourdomain.com`.

### Building an Android APK (EAS)

```bash
cd frontend
npx eas build -p android --profile preview
```

## Security Highlights

- **Reading Mode SSRF/XSS Guard:** Validates URL schemes and DNS resolutions (including redirect hops) against private/loopback/internal IP ranges, sanitizes HTML, and renders web pages inside a sandboxed `iframe`.
- **Session & Password Security:** `bcrypt` password hashing, SHA-256 hashed 30-day multi-device session tokens (`user_sessions`), per-session and logout-all revocation, and cascading account deletion.
- **Abuse & Upload Protections:** Sliding-window rate limiting on auth/OCR/translation/reading/import endpoints, strict file-size/magic-byte/pixel-count limits, and non-blocking OCR execution.

See [SECURITY.md](./SECURITY.md) for reporting guidelines and [CONTRIBUTING.md](./CONTRIBUTING.md) to contribute.

## License

Released under the [MIT License](./LICENSE).
