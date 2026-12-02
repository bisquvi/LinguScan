# Contributing to LinguScan

Thank you for your interest in contributing to **LinguScan**!

## Development Setup

1. Fork and clone the repository.
2. Copy `.env.example` to `.env` and fill in your local credentials.
3. Start the backend stack:
   ```bash
   docker compose up -d --build
   ```
4. Start the Expo frontend:
   ```bash
   cd frontend
   npm install
   npm start
   ```

## Running Tests & Checks

### Backend (`pytest`)
```bash
cd backend
pytest
```

### Frontend (`TypeScript`)
```bash
cd frontend
npx tsc --noEmit
```

## Pull Request Guidelines

- Keep PRs focused on a single feature or bug fix.
- Add or update tests in `backend/tests/` for any backend API or security change.
- Verify both Web (`http://localhost:8081`) and React Native compatibility (avoid web-only DOM elements or `Alert.alert` directly; use `frontend/src/utils/alert.ts`).
- Do not commit `.env` files, secrets, or generated build artifacts.
