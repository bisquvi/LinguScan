from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProgressBase(BaseModel):
    interval: int
    repetitions: int
    ease_factor: float
    next_review: datetime


class Progress(ProgressBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    card_id: int
    last_review: Optional[datetime] = None
    total_reviews: int = 0
    correct_reviews: int = 0
    wrong_reviews: int = 0
    success_rate: float = 0.0
    difficulty_score: float = 0.0
    level: str = "NEW"


class CardBase(BaseModel):
    front: str = Field(..., min_length=1, max_length=500)
    back: str = Field(..., min_length=1, max_length=1000)
    context: Optional[str] = Field(default=None, max_length=2000)


class CardCreate(CardBase):
    pass


class CardUpdate(BaseModel):
    front: Optional[str] = Field(default=None, min_length=1, max_length=500)
    back: Optional[str] = Field(default=None, min_length=1, max_length=1000)
    context: Optional[str] = Field(default=None, max_length=2000)


class Card(CardBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    deck_id: int
    progress: Optional[Progress] = None


class DeckBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)


class DeckCreate(DeckBase):
    pass


class DeckUpdate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)


class Deck(DeckBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    share_id: Optional[str] = None
    due_count: int = 0
    cards: List[Card] = []


class SharedDeckPreview(BaseModel):
    name: str
    share_id: str
    owner_username: Optional[str] = None
    card_count: int
    sample_cards: List[CardBase] = []


class SentenceCardBase(BaseModel):
    front: str = Field(..., min_length=1, max_length=2000)
    back: str = Field(..., min_length=1, max_length=2000)


class SentenceCardCreate(SentenceCardBase):
    pass


class SentenceCardUpdate(BaseModel):
    front: Optional[str] = Field(default=None, min_length=1, max_length=2000)
    back: Optional[str] = Field(default=None, min_length=1, max_length=2000)


class SentenceCard(SentenceCardBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    deck_id: int


class SentenceDeckBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)


class SentenceDeckCreate(SentenceDeckBase):
    pass


class SentenceDeckUpdate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)


class SentenceDeck(SentenceDeckBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    cards: List[SentenceCard] = []


class BoundingBox(BaseModel):
    x: int
    y: int
    width: int
    height: int


class WordResult(BaseModel):
    text: str
    box: BoundingBox


class OCRResult(BaseModel):
    text: str
    box: BoundingBox
    words: List["WordResult"] = []


class TranslationRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    is_word: bool = False
    source_lang: str = Field(default="en", min_length=2, max_length=10)
    target_lang: str = Field(default="tr", min_length=2, max_length=10)
    provider: Optional[str] = Field(default=None, max_length=50)


class TranslationResponse(BaseModel):
    translation: str
    meaning: Optional[str] = None
    example: Optional[str] = None
    provider_used: Optional[str] = None


class QuickTranslationResponse(BaseModel):
    """Sadece çeviriyi döner — hızlı ilk yanıt için."""
    translation: str
    provider_used: Optional[str] = None


class EnrichResponse(BaseModel):
    """Anlam, örnek cümle, telaffuz ve kaynağı döner — ikinci yanıt için."""
    meaning: str
    example: str
    source: str  # 'dictionary' | 'ollama' | 'none'
    phonetic: Optional[str] = None
    audio_url: Optional[str] = None


class UserSettingsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    translation_provider: str
    available_providers: List[str]
    source_lang: str = "en"
    target_lang: str = "tr"
    ocr_engine: str = "easyocr"
    daily_goal: int = 10


class UserSettingsUpdate(BaseModel):
    translation_provider: Optional[str] = Field(default=None, max_length=50)
    source_lang: Optional[str] = Field(default=None, min_length=2, max_length=10)
    target_lang: Optional[str] = Field(default=None, min_length=2, max_length=10)
    ocr_engine: Optional[Literal["easyocr", "paddleocr"]] = None
    daily_goal: Optional[int] = Field(default=None, ge=1, le=500)


class QuizReviewRequest(BaseModel):
    rating: Literal["again", "mid", "good", "easy"]
    is_correct: bool


class UserRegister(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned or len(cleaned) < 3:
            raise ValueError("Kullanıcı adı en az 3 karakter olmalıdır.")
        if not all(c.isalnum() or c in "_-." for c in cleaned):
            raise ValueError("Kullanıcı adı yalnızca harf, rakam ve '_', '-', '.' içerebilir.")
        return cleaned


class UserUpdate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned or len(cleaned) < 3:
            raise ValueError("Kullanıcı adı en az 3 karakter olmalıdır.")
        if not all(c.isalnum() or c in "_-." for c in cleaned):
            raise ValueError("Kullanıcı adı yalnızca harf, rakam ve '_', '-', '.' içerebilir.")
        return cleaned


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)


class UserLogin(BaseModel):
    username: str = Field(..., min_length=1, max_length=50)
    password: str = Field(..., min_length=1, max_length=128)


class UserPublicResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str


class UserResponse(UserPublicResponse):
    token: Optional[str] = None


class MultipleChoiceCard(BaseModel):
    card_id: int
    question: str
    options: List[str]
    correct_index: int


class RecallCard(BaseModel):
    card_id: int
    prompt: str
    answer: str


class QuizSessionCreate(BaseModel):
    deck_id: int
    quiz_type: Literal["recall", "multiple_choice"]
    only_due: bool = False


class QuizSessionResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    session_id: int
    deck_id: int
    quiz_type: str
    total_cards: int
    correct_answers: int
    wrong_answers: int
    accuracy: float
    hardest_cards: List[Card] = []
    easiest_cards: List[Card] = []


class DailyProgressPoint(BaseModel):
    date: str       # YYYY-MM-DD
    label: str      # e.g. "Pzt"
    reviews: int
    correct: int


class DashboardStats(BaseModel):
    total_cards: int
    new_cards: int
    learning_cards: int
    review_cards: int
    mastered_cards: int
    due_cards: int = 0
    total_quizzes: int
    overall_success_rate: float
    streak_days: int = 0
    today_reviews: int = 0
    daily_goal: int = 10
    daily_progress: List[DailyProgressPoint] = []
    most_difficult_cards: List[Card] = []
    best_known_cards: List[Card] = []
