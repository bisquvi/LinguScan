import datetime
import enum
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    ForeignKey,
    DateTime,
    Float,
    Enum as SAEnum,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from database import Base


def utcnow() -> datetime.datetime:
    """Return naive UTC datetime without deprecated datetime.utcnow()."""
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


# Kart öğrenim seviyelerini tanımla
class CardLevel(str, enum.Enum):
    NEW = "NEW"
    LEARNING = "LEARNING"
    REVIEW = "REVIEW"
    MASTERED = "MASTERED"


# Kullanıcı modelini tanımla
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    password = Column(String, nullable=True)
    # Legacy token column retained for seamless migration of active sessions
    token = Column(String, nullable=True, index=True)

    decks = relationship("Deck", back_populates="owner", cascade="all, delete-orphan")
    sentence_decks = relationship("SentenceDeck", back_populates="owner", cascade="all, delete-orphan")
    settings = relationship("UserSettings", back_populates="user", uselist=False, cascade="all, delete-orphan")
    quiz_sessions = relationship("QuizSession", back_populates="user", cascade="all, delete-orphan")
    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")


# Çoklu cihaz ve süreli oturumlar için hash'lenmiş token tablosu
class UserSession(Base):
    __tablename__ = "user_sessions"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False, index=True)

    user = relationship("User", back_populates="sessions")


# Kelime destesi modelini tanımla
class Deck(Base):
    __tablename__ = "decks"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    share_id = Column(String, unique=True, index=True, nullable=True)
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)

    owner = relationship("User", back_populates="decks")
    cards = relationship("Card", back_populates="deck", cascade="all, delete-orphan")
    quiz_sessions = relationship("QuizSession", back_populates="deck", cascade="all, delete-orphan")


# Kelime kartı modelini tanımla
class Card(Base):
    __tablename__ = "cards"
    id = Column(Integer, primary_key=True, index=True)
    deck_id = Column(Integer, ForeignKey("decks.id", ondelete="CASCADE"), index=True)
    front = Column(Text, nullable=False)  # Source word or phrase
    back = Column(Text, nullable=False)   # Target translation
    context = Column(Text, nullable=True) # Context sentence or explanation

    deck = relationship("Deck", back_populates="cards")
    progress = relationship("Progress", back_populates="card", uselist=False, cascade="all, delete-orphan")
    quiz_results = relationship("QuizResult", back_populates="card", cascade="all, delete-orphan")


# Kart öğrenim ilerleme durumunu tanımla
class Progress(Base):
    __tablename__ = "progress"
    id = Column(Integer, primary_key=True, index=True)
    card_id = Column(Integer, ForeignKey("cards.id", ondelete="CASCADE"), unique=True, index=True)

    # SM-2 Algorithm fields
    interval = Column(Integer, default=0)
    repetitions = Column(Integer, default=0)
    ease_factor = Column(Float, default=2.5)
    next_review = Column(DateTime, default=utcnow, index=True)

    # Extended tracking fields
    last_review = Column(DateTime, nullable=True, index=True)
    total_reviews = Column(Integer, default=0)
    correct_reviews = Column(Integer, default=0)
    wrong_reviews = Column(Integer, default=0)
    success_rate = Column(Float, default=0.0)
    difficulty_score = Column(Float, default=0.0, index=True)
    level = Column(SAEnum(CardLevel), default=CardLevel.NEW)
    card = relationship("Card", back_populates="progress")


# Cümle destesi modelini tanımla
class SentenceDeck(Base):
    __tablename__ = "sentence_decks"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True, nullable=False)
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)

    owner = relationship("User", back_populates="sentence_decks")
    cards = relationship("SentenceCard", back_populates="deck", cascade="all, delete-orphan")


# Cümle kartı modelini tanımla
class SentenceCard(Base):
    __tablename__ = "sentence_cards"
    id = Column(Integer, primary_key=True, index=True)
    deck_id = Column(Integer, ForeignKey("sentence_decks.id", ondelete="CASCADE"), index=True)
    front = Column(Text, nullable=False)  # Original sentence
    back = Column(Text, nullable=False)   # Translation

    deck = relationship("SentenceDeck", back_populates="cards")


# Sınav oturumu modelini tanımla
class QuizSession(Base):
    __tablename__ = "quiz_sessions"
    id = Column(Integer, primary_key=True, index=True)
    deck_id = Column(Integer, ForeignKey("decks.id", ondelete="CASCADE"), index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    quiz_type = Column(String, default="recall")  # "recall" or "multiple_choice"
    started_at = Column(DateTime, default=utcnow, index=True)
    finished_at = Column(DateTime, nullable=True)
    total_cards = Column(Integer, default=0)
    correct_answers = Column(Integer, default=0)
    wrong_answers = Column(Integer, default=0)
    accuracy = Column(Float, default=0.0)

    user = relationship("User", back_populates="quiz_sessions")
    deck = relationship("Deck", back_populates="quiz_sessions")
    results = relationship("QuizResult", back_populates="session", cascade="all, delete-orphan")


# Sınav sonucu modelini tanımla
class QuizResult(Base):
    __tablename__ = "quiz_results"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("quiz_sessions.id", ondelete="CASCADE"), index=True)
    card_id = Column(Integer, ForeignKey("cards.id", ondelete="CASCADE"), index=True)
    is_correct = Column(Integer, default=0)  # 1 = correct, 0 = wrong
    rating = Column(String, nullable=True)   # "again", "mid", "good", "easy"
    reviewed_at = Column(DateTime, default=utcnow, nullable=True, index=True)

    session = relationship("QuizSession", back_populates="results")
    card = relationship("Card", back_populates="quiz_results")


# Çeviri önbelleği modelini tanımla
class TranslationCache(Base):
    __tablename__ = "translation_cache"
    __table_args__ = (
        UniqueConstraint("source_text", "source_lang", "target_lang", "provider", name="uq_translation_lookup"),
    )

    id = Column(Integer, primary_key=True, index=True)
    source_text = Column(String, nullable=False, index=True)   # normalized (lowercase, stripped)
    source_lang = Column(String(10), nullable=False)
    target_lang = Column(String(10), nullable=False)
    provider = Column(String(50), nullable=False)
    translation = Column(Text, nullable=False)
    meaning = Column(Text, nullable=True)    # Cached Ollama meaning
    example = Column(Text, nullable=True)    # Cached Ollama example
    created_at = Column(DateTime, default=utcnow)


# Kullanıcı ayarları modelini tanımla
class UserSettings(Base):
    __tablename__ = "user_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    translation_provider = Column(String(50), default="google_free")
    source_lang = Column(String(10), default="en")
    target_lang = Column(String(10), default="tr")
    ocr_engine = Column(String(20), default="easyocr")
    daily_goal = Column(Integer, default=10)

    user = relationship("User", back_populates="settings")
