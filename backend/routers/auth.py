import datetime
import hashlib
import logging
import re
import secrets
from typing import Optional

import bcrypt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from passlib.hash import pbkdf2_sha256
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
import models
import schemas
from services.rate_limiter import rate_limit

logger = logging.getLogger(__name__)
router = APIRouter()

SESSION_TTL_DAYS = 30
bearer_scheme = HTTPBearer(auto_error=False)
legacy_sha256_pattern = re.compile(r"^[a-f0-9]{64}$")


def _bcrypt_secret_bytes(password: str) -> bytes:
    """Encode password safely for bcrypt (handles >72 byte passwords without truncation)."""
    raw = password.encode("utf-8")
    if len(raw) > 72:
        return hashlib.sha256(raw).hexdigest().encode("ascii")
    return raw


def hash_password(password: str) -> str:
    """Hash password using bcrypt directly (avoids passlib/bcrypt>=4.1 incompatibility)."""
    try:
        hashed = bcrypt.hashpw(_bcrypt_secret_bytes(password), bcrypt.gensalt(rounds=12))
        return hashed.decode("utf-8")
    except Exception as exc:
        logger.warning("bcrypt hash failed, falling back to pbkdf2_sha256: %s", exc)
        return pbkdf2_sha256.hash(password)


def is_legacy_sha256_hash(password_hash: Optional[str]) -> bool:
    return bool(password_hash and legacy_sha256_pattern.fullmatch(password_hash))


def needs_password_rehash(password_hash: Optional[str]) -> bool:
    if not password_hash:
        return True
    if is_legacy_sha256_hash(password_hash):
        return True
    return password_hash.startswith("$pbkdf2-sha256$")


def verify_password(password: str, password_hash: Optional[str]) -> bool:
    if not password_hash:
        return False

    if is_legacy_sha256_hash(password_hash):
        legacy_hash = hashlib.sha256(password.encode("utf-8")).hexdigest()
        return secrets.compare_digest(legacy_hash, password_hash)

    if password_hash.startswith(("$2a$", "$2b$", "$2y$")):
        try:
            # Try exact utf-8 first (for hashes created before >72-byte normalization), then normalized
            raw = password.encode("utf-8")
            if len(raw) <= 72:
                return bcrypt.checkpw(raw, password_hash.encode("utf-8"))
            return bcrypt.checkpw(_bcrypt_secret_bytes(password), password_hash.encode("utf-8"))
        except Exception:
            return False

    if password_hash.startswith("$pbkdf2-sha256$"):
        try:
            return pbkdf2_sha256.verify(password, password_hash)
        except Exception:
            return False

    return False


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_user_session(db: Session, user: models.User) -> str:
    raw_token = secrets.token_urlsafe(48)
    token_hash = hash_session_token(raw_token)
    expires_at = models.utcnow() + datetime.timedelta(days=SESSION_TTL_DAYS)
    session = models.UserSession(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=expires_at,
    )
    db.add(session)
    db.commit()
    return raw_token


def _resolve_user_from_token(db: Session, raw_token: str) -> Optional[models.User]:
    now = models.utcnow()
    token_hash = hash_session_token(raw_token)

    session = (
        db.query(models.UserSession)
        .filter(models.UserSession.token_hash == token_hash)
        .first()
    )
    if session:
        if session.expires_at < now:
            db.delete(session)
            db.commit()
            return None
        return session.user

    # Seamless one-time migration for any active legacy plaintext User.token
    legacy_user = db.query(models.User).filter(models.User.token == raw_token).first()
    if legacy_user:
        migrated_session = models.UserSession(
            user_id=legacy_user.id,
            token_hash=token_hash,
            expires_at=now + datetime.timedelta(days=SESSION_TTL_DAYS),
        )
        legacy_user.token = None
        db.add(migrated_session)
        db.commit()
        return legacy_user

    return None


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> models.User:
    if not credentials or credentials.scheme != "Bearer" or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    user = _resolve_user_from_token(db, credentials.credentials)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    return user


def get_optional_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[models.User]:
    if not credentials or credentials.scheme != "Bearer" or not credentials.credentials:
        return None
    return _resolve_user_from_token(db, credentials.credentials)


@router.post(
    "/register",
    response_model=schemas.UserResponse,
    dependencies=[Depends(rate_limit("auth_register", limit=5, window_seconds=60))],
)
def register(user_data: schemas.UserRegister, db: Session = Depends(get_db)):
    existing_user = db.query(models.User).filter(models.User.username == user_data.username).first()
    if existing_user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bu kullanıcı adı zaten kayıtlı.")

    new_user = models.User(
        username=user_data.username,
        password=hash_password(user_data.password),
        token=None,
    )
    db.add(new_user)
    try:
        db.commit()
        db.refresh(new_user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bu kullanıcı adı zaten kayıtlı.")

    raw_token = create_user_session(db, new_user)
    return schemas.UserResponse(id=new_user.id, username=new_user.username, token=raw_token)


@router.post(
    "/login",
    response_model=schemas.UserResponse,
    dependencies=[Depends(rate_limit("auth_login", limit=10, window_seconds=60))],
)
def login(user_data: schemas.UserLogin, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == user_data.username.strip()).first()
    if not user or not verify_password(user_data.password, user.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Kullanıcı adı veya parola hatalı.",
        )

    if needs_password_rehash(user.password):
        user.password = hash_password(user_data.password)
        db.commit()

    raw_token = create_user_session(db, user)
    return schemas.UserResponse(id=user.id, username=user.username, token=raw_token)


@router.post("/logout")
def logout(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if credentials and credentials.credentials:
        token_hash = hash_session_token(credentials.credentials)
        db.query(models.UserSession).filter(
            models.UserSession.user_id == current_user.id,
            models.UserSession.token_hash == token_hash,
        ).delete()
    current_user.token = None
    db.commit()
    return {"message": "Logged out successfully"}


@router.post("/logout-all")
def logout_all(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(models.UserSession).filter(models.UserSession.user_id == current_user.id).delete()
    current_user.token = None
    db.commit()
    return {"message": "All sessions revoked"}


@router.get("/me", response_model=schemas.UserPublicResponse)
def get_me(current_user: models.User = Depends(get_current_user)):
    return current_user


@router.put("/me", response_model=schemas.UserPublicResponse)
def update_me(
    user_update: schemas.UserUpdate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user_update.username != current_user.username:
        existing_user = db.query(models.User).filter(models.User.username == user_update.username).first()
        if existing_user:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bu kullanıcı adı zaten alınmış.")

        current_user.username = user_update.username
        try:
            db.commit()
            db.refresh(current_user)
        except IntegrityError:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bu kullanıcı adı zaten alınmış.")

    return current_user


@router.put("/password")
def change_password(
    payload: schemas.PasswordChangeRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mevcut parola hatalı.")

    current_user.password = hash_password(payload.new_password)
    db.commit()
    return {"message": "Parola başarıyla güncellendi."}


@router.delete("/me")
def delete_me(current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(current_user)
    db.commit()
    return {"message": "Account deleted successfully"}
