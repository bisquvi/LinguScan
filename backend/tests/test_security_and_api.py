import datetime
import hashlib
import os
import sys

# Configure isolated test environment BEFORE importing app modules
os.environ["DATABASE_URL"] = "sqlite:///./test_linguscan.db"
os.environ["DISABLE_OCR_PRELOAD"] = "true"
os.environ["SEED_DEMO_USER"] = "false"

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import pytest
from bs4 import BeautifulSoup
from fastapi.testclient import TestClient

from database import Base, SessionLocal, engine
from main import app
import models
from routers.reading import _sanitize_soup, _transform_html, validate_public_url
from services.rate_limiter import rate_limiter


@pytest.fixture(autouse=True)
def clean_state():
    rate_limiter.reset()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    rate_limiter.reset()


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def _register_and_headers(client: TestClient, username: str = "alice", password: str = "Secret123!"):
    resp = client.post("/api/auth/register", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["token"]
    assert token
    return {"Authorization": f"Bearer {token}"}, token


def test_health_endpoints(client):
    assert client.get("/").status_code == 200
    assert client.get("/health/live").json() == {"status": "alive"}
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] is True


def test_security_headers_present(client):
    resp = client.get("/health/live")
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"


def test_auth_validation_and_token_privacy(client):
    # Reject empty/short credentials
    assert client.post("/api/auth/register", json={"username": "", "password": ""}).status_code == 422
    assert client.post("/api/auth/register", json={"username": "ab", "password": "123"}).status_code == 422

    headers, token1 = _register_and_headers(client, "bob_user", "StrongPass1!")

    # /me must NOT expose bearer token
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert "token" not in me.json()
    assert me.json()["username"] == "bob_user"

    # Wrong password returns 401
    bad_login = client.post("/api/auth/login", json={"username": "bob_user", "password": "WrongPassword"})
    assert bad_login.status_code == 401

    # Multi-device login must NOT invalidate first session
    login2 = client.post("/api/auth/login", json={"username": "bob_user", "password": "StrongPass1!"})
    assert login2.status_code == 200
    token2 = login2.json()["token"]
    assert token2 != token1
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token2}"}).status_code == 200

    # Logout revokes only current session
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token2}"}).status_code == 200

    # Password change works
    pw = client.put(
        "/api/auth/password",
        json={"current_password": "StrongPass1!", "new_password": "NewStrongPass2!"},
        headers={"Authorization": f"Bearer {token2}"},
    )
    assert pw.status_code == 200
    assert client.post("/api/auth/login", json={"username": "bob_user", "password": "NewStrongPass2!"}).status_code == 200


def test_legacy_sha256_password_migrates_on_login(client):
    db = SessionLocal()
    try:
        legacy_hash = hashlib.sha256(b"OldPass123").hexdigest()
        db.add(models.User(username="legacy_u", password=legacy_hash))
        db.commit()
    finally:
        db.close()

    resp = client.post("/api/auth/login", json={"username": "legacy_u", "password": "OldPass123"})
    assert resp.status_code == 200

    db = SessionLocal()
    try:
        u = db.query(models.User).filter(models.User.username == "legacy_u").first()
        assert u is not None
        assert u.password != legacy_hash
        assert u.password.startswith(("$2b$", "$pbkdf2-sha256$"))
    finally:
        db.close()


def test_account_deletion_cascades_user_data(client):
    headers, _ = _register_and_headers(client, "delete_me_u", "DeletePass1!")
    deck = client.post("/api/decks/", json={"name": "Private Deck"}, headers=headers).json()
    client.post(f"/api/decks/{deck['id']}/cards", json={"front": "Hello", "back": "Merhaba"}, headers=headers)

    res = client.delete("/api/auth/me", headers=headers)
    assert res.status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401

    db = SessionLocal()
    try:
        assert db.query(models.Deck).count() == 0
        assert db.query(models.Card).count() == 0
        assert db.query(models.UserSession).count() == 0
    finally:
        db.close()


def test_ssrf_protection_blocks_internal_targets():
    for bad_url in [
        "http://127.0.0.1:8000",
        "http://localhost:5430",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/admin",
        "file:///etc/passwd",
        "ftp://example.com/test",
    ]:
        with pytest.raises(Exception):
            validate_public_url(bad_url)


def test_reading_html_sanitization_blocks_xss():
    malicious = (
        "<html><body>"
        "<script>alert('xss')</script>"
        "<iframe src='https://evil.test'></iframe>"
        "<a href='javascript:alert(1)' onclick='steal()'>Click me</a>"
        "<p>Hello world &lt;img src=x onerror=alert(1)&gt;</p>"
        "</body></html>"
    )
    result = _transform_html(malicious, "https://example.com/article", mode="reader")
    soup = BeautifulSoup(result, "html.parser")
    assert "alert('xss')" not in result
    assert "steal()" not in result
    assert "javascript:" not in result
    assert soup.find("iframe") is None
    assert soup.find("img", attrs={"onerror": True}) is None
    assert len(soup.find_all("span", class_="linguscan-word")) >= 2


def test_ocr_rejects_invalid_image_and_anonymous_paid_provider(client):
    resp = client.post("/api/process-image", files={"file": ("fake.jpg", b"not-an-image", "image/jpeg")})
    assert resp.status_code == 400

    paid_resp = client.post(
        "/api/translate/quick",
        json={"text": "Hello", "provider": "deepl"},
    )
    assert paid_resp.status_code == 401


def test_decks_crud_due_queue_export_and_share_clone(client):
    headers_a, _ = _register_and_headers(client, "owner_a", "OwnerPass1!")
    headers_b, _ = _register_and_headers(client, "owner_b", "OwnerPass2!")

    deck = client.post("/api/decks/", json={"name": "Core Vocab"}, headers=headers_a).json()
    did = deck["id"]

    # Rename deck
    renamed = client.put(f"/api/decks/{did}", json={"name": "Core English"}, headers=headers_a)
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Core English"

    # Add & edit card
    card = client.post(
        f"/api/decks/{did}/cards",
        json={"front": "Resilient", "back": "Dayanıklı", "context": "She is very resilient."},
        headers=headers_a,
    ).json()
    edited = client.put(f"/api/cards/{card['id']}", json={"back": "Dirençli"}, headers=headers_a)
    assert edited.status_code == 200
    assert edited.json()["back"] == "Dirençli"

    # Export in CSV, Anki TSV, JSON
    assert client.get(f"/api/decks/{did}/export?format=csv", headers=headers_a).status_code == 200
    anki = client.get(f"/api/decks/{did}/export?format=anki", headers=headers_a)
    assert anki.status_code == 200
    assert "#separator:tab" in anki.text
    assert "Resilient\tDirençli" in anki.text
    assert client.get(f"/api/decks/{did}/export?format=json", headers=headers_a).json()["name"] == "Core English"

    # Share & clone by another user
    share_id = client.post(f"/api/decks/{did}/share", headers=headers_a).json()["share_id"]
    preview = client.get(f"/api/decks/shared/{share_id}")
    assert preview.status_code == 200
    assert preview.json()["card_count"] == 1

    cloned = client.post(f"/api/decks/shared/{share_id}/clone", headers=headers_b)
    assert cloned.status_code == 200
    assert len(cloned.json()["cards"]) == 1

    # Quiz due-card flow + duplicate review idempotency + dashboard weekly progress
    start = client.post("/api/quiz/session/start", json={"deck_id": did, "quiz_type": "recall", "only_due": True}, headers=headers_a)
    assert start.status_code == 200
    sid = start.json()["session_id"]

    r1 = client.post(f"/api/quiz/session/{sid}/review/{card['id']}", json={"rating": "good", "is_correct": True}, headers=headers_a)
    assert r1.status_code == 200
    assert r1.json()["status"] == "ok"

    # Duplicate review of same card in same session must be idempotent
    r2 = client.post(f"/api/quiz/session/{sid}/review/{card['id']}", json={"rating": "again", "is_correct": False}, headers=headers_a)
    assert r2.status_code == 200
    assert r2.json()["status"] == "already_reviewed"

    fin = client.post(f"/api/quiz/session/{sid}/finish", headers=headers_a)
    assert fin.status_code == 200
    assert fin.json()["correct_answers"] == 1

    # Card is now scheduled in the future -> due count is 0
    due_now = client.get(f"/api/decks/{did}/due", headers=headers_a).json()
    assert len(due_now) == 0

    dash = client.get("/api/dashboard", headers=headers_a).json()
    assert dash["today_reviews"] == 1
    assert dash["streak_days"] == 1
    assert len(dash["daily_progress"]) == 7


def test_settings_language_and_daily_goal(client):
    headers, _ = _register_and_headers(client, "settings_u", "SettingsPass1!")
    upd = client.put(
        "/api/settings",
        json={"translation_provider": "mymemory", "source_lang": "de", "target_lang": "tr", "daily_goal": 20},
        headers=headers,
    )
    assert upd.status_code == 200
    data = upd.json()
    assert data["translation_provider"] == "mymemory"
    assert data["source_lang"] == "de"
    assert data["daily_goal"] == 20


def test_rate_limiter_enforces_429(client):
    for _ in range(10):
        resp = client.post("/api/auth/login", json={"username": "nobody", "password": "wrong"})
        assert resp.status_code == 401
    blocked = client.post("/api/auth/login", json={"username": "nobody", "password": "wrong"})
    assert blocked.status_code == 429
