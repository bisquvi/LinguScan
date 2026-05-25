from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Dict, Any

from database import get_db
import models
from routers.auth import get_current_user

router = APIRouter()

@router.get("/all-items")
def get_all_library_items(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Kullanıcının tüm kelime ve cümle kartlarını tek bir liste olarak döner.
    """
    # 1. Kelimeleri Çek
    word_cards = (
        db.query(models.Card, models.Deck, models.Progress)
        .join(models.Deck, models.Card.deck_id == models.Deck.id)
        .outerjoin(models.Progress, models.Card.id == models.Progress.card_id)
        .filter(models.Deck.owner_id == current_user.id)
        .all()
    )

    # 2. Cümleleri Çek
    sentence_cards = (
        db.query(models.SentenceCard, models.SentenceDeck)
        .join(models.SentenceDeck, models.SentenceCard.deck_id == models.SentenceDeck.id)
        .filter(models.SentenceDeck.owner_id == current_user.id)
        .all()
    )

    items = []

    # Kelimeleri listeye ekle
    for card, deck, progress in word_cards:
        level = progress.level.value if progress and progress.level else "NEW"
        items.append({
            "id": f"word_{card.id}",
            "original_id": card.id,
            "type": "word",
            "front": card.front,
            "back": card.back,
            "context": card.context,
            "deck_name": deck.name,
            "deck_id": deck.id,
            "level": level,
        })

    # Cümleleri listeye ekle
    for scard, sdeck in sentence_cards:
        items.append({
            "id": f"sentence_{scard.id}",
            "original_id": scard.id,
            "type": "sentence",
            "front": scard.front,
            "back": scard.back,
            "context": None,
            "deck_name": sdeck.name,
            "deck_id": sdeck.id,
            "level": None,  # Cümlelerde henüz SRS level sistemi yok
        })

    # Alfabetik veya front kısmına göre sırala
    items.sort(key=lambda x: x["front"].lower())

    return items
