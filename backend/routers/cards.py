import csv
import datetime
import io
import json
import logging
import random
import secrets
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload, selectinload

from database import get_db
import models
import schemas
from routers.auth import get_current_user
from services.rate_limiter import rate_limit
from services.srs_service import process_review

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_EXCEL_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_EXCEL_ROWS = 5000
TR_DAY_LABELS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]


def _attach_due_count(deck: models.Deck, now: datetime.datetime | None = None) -> models.Deck:
    ref = now or models.utcnow()
    due = 0
    for card in deck.cards:
        if not card.progress or not card.progress.next_review or card.progress.next_review <= ref:
            due += 1
    setattr(deck, "due_count", due)
    return deck


def get_deck_or_404(db: Session, deck_id: int, owner_id: int) -> models.Deck:
    deck = (
        db.query(models.Deck)
        .options(selectinload(models.Deck.cards).selectinload(models.Card.progress))
        .filter(models.Deck.id == deck_id, models.Deck.owner_id == owner_id)
        .first()
    )
    if not deck:
        raise HTTPException(status_code=404, detail="Deck not found")
    return _attach_due_count(deck)


def get_card_or_404(db: Session, card_id: int, owner_id: int) -> models.Card:
    card = (
        db.query(models.Card)
        .join(models.Deck, models.Card.deck_id == models.Deck.id)
        .options(selectinload(models.Card.progress))
        .filter(models.Card.id == card_id, models.Deck.owner_id == owner_id)
        .first()
    )
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    return card


def get_progress_or_404(db: Session, card_id: int, owner_id: int) -> models.Progress:
    progress = (
        db.query(models.Progress)
        .join(models.Card, models.Progress.card_id == models.Card.id)
        .join(models.Deck, models.Card.deck_id == models.Deck.id)
        .filter(models.Progress.card_id == card_id, models.Deck.owner_id == owner_id)
        .first()
    )
    if not progress:
        raise HTTPException(status_code=404, detail="Card progress not found")
    return progress


def get_quiz_session_or_404(db: Session, session_id: int, user_id: int) -> models.QuizSession:
    session = (
        db.query(models.QuizSession)
        .filter(models.QuizSession.id == session_id, models.QuizSession.user_id == user_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.post("/decks/", response_model=schemas.Deck)
def create_deck(
    deck: schemas.DeckCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    db_deck = models.Deck(name=deck.name.strip(), owner_id=current_user.id)
    db.add(db_deck)
    db.commit()
    db.refresh(db_deck)
    return _attach_due_count(db_deck)


@router.get("/decks/", response_model=List[schemas.Deck])
def read_decks(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    decks = (
        db.query(models.Deck)
        .options(selectinload(models.Deck.cards).selectinload(models.Card.progress))
        .filter(models.Deck.owner_id == current_user.id)
        .all()
    )
    now = models.utcnow()
    return [_attach_due_count(deck, now) for deck in decks]


@router.get("/decks/shared/{share_id}", response_model=schemas.SharedDeckPreview)
def preview_shared_deck(share_id: str, db: Session = Depends(get_db)):
    deck = (
        db.query(models.Deck)
        .options(selectinload(models.Deck.cards), joinedload(models.Deck.owner))
        .filter(models.Deck.share_id == share_id.strip())
        .first()
    )
    if not deck:
        raise HTTPException(status_code=404, detail="Paylaşılan deste bulunamadı.")

    sample = [
        schemas.CardBase(front=c.front, back=c.back, context=c.context)
        for c in deck.cards[:10]
    ]
    return schemas.SharedDeckPreview(
        name=deck.name,
        share_id=deck.share_id,
        owner_username=deck.owner.username if deck.owner else None,
        card_count=len(deck.cards),
        sample_cards=sample,
    )


@router.post("/decks/shared/{share_id}/clone", response_model=schemas.Deck)
def clone_shared_deck(
    share_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    source_deck = (
        db.query(models.Deck)
        .options(selectinload(models.Deck.cards))
        .filter(models.Deck.share_id == share_id.strip())
        .first()
    )
    if not source_deck:
        raise HTTPException(status_code=404, detail="Paylaşılan deste bulunamadı.")

    new_deck = models.Deck(name=source_deck.name, owner_id=current_user.id)
    db.add(new_deck)
    db.flush()

    new_cards = [
        models.Card(front=c.front, back=c.back, context=c.context, deck_id=new_deck.id)
        for c in source_deck.cards
    ]
    db.add_all(new_cards)
    db.flush()
    db.add_all([models.Progress(card_id=c.id) for c in new_cards])
    db.commit()

    return get_deck_or_404(db, new_deck.id, current_user.id)


@router.get("/decks/{deck_id}", response_model=schemas.Deck)
def read_deck(
    deck_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return get_deck_or_404(db, deck_id, current_user.id)


@router.put("/decks/{deck_id}", response_model=schemas.Deck)
def update_deck(
    deck_id: int,
    payload: schemas.DeckUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    deck = get_deck_or_404(db, deck_id, current_user.id)
    deck.name = payload.name.strip()
    db.commit()
    return get_deck_or_404(db, deck_id, current_user.id)


@router.post("/decks/{deck_id}/share")
def share_deck(
    deck_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    deck = get_deck_or_404(db, deck_id, current_user.id)
    if not deck.share_id:
        deck.share_id = secrets.token_urlsafe(8)
        db.commit()
        db.refresh(deck)
    return {"deck_id": deck.id, "share_id": deck.share_id}


@router.get("/decks/{deck_id}/due", response_model=List[schemas.Card])
def get_due_cards(
    deck_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    deck = get_deck_or_404(db, deck_id, current_user.id)
    now = models.utcnow()
    return [
        card
        for card in deck.cards
        if not card.progress or not card.progress.next_review or card.progress.next_review <= now
    ]


@router.get("/decks/{deck_id}/export")
def export_deck(
    deck_id: int,
    format: str = Query("csv", pattern="^(csv|anki|json)$"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    deck = get_deck_or_404(db, deck_id, current_user.id)
    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in deck.name).strip("_") or f"deck_{deck.id}"

    if format == "json":
        payload = {
            "name": deck.name,
            "exported_at": models.utcnow().isoformat() + "Z",
            "cards": [
                {"front": c.front, "back": c.back, "context": c.context or ""}
                for c in deck.cards
            ],
        }
        return Response(
            content=json.dumps(payload, ensure_ascii=False, indent=2),
            media_type="application/json; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.json"'},
        )

    if format == "anki":
        buf = io.StringIO()
        buf.write("#separator:tab\n#html:false\n")
        for c in deck.cards:
            front = c.front.replace("\t", " ").replace("\n", " ")
            back = c.back.replace("\t", " ").replace("\n", " ")
            context = (c.context or "").replace("\t", " ").replace("\n", " ")
            if context:
                back = f"{back} ({context})"
            buf.write(f"{front}\t{back}\n")
        return Response(
            content=buf.getvalue().encode("utf-8"),
            media_type="text/tab-separated-values; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}_anki.tsv"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Word", "Translation", "Context"])
    for c in deck.cards:
        writer.writerow([c.front, c.back, c.context or ""])
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.csv"'},
    )


@router.delete("/decks/{deck_id}", status_code=204)
def delete_deck(
    deck_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    deck = get_deck_or_404(db, deck_id, current_user.id)

    sessions_query = db.query(models.QuizSession.id).filter(models.QuizSession.deck_id == deck_id)
    db.query(models.QuizResult).filter(models.QuizResult.session_id.in_(sessions_query)).delete(synchronize_session=False)
    db.query(models.QuizSession).filter(models.QuizSession.deck_id == deck_id).delete(synchronize_session=False)

    db.delete(deck)
    db.commit()


@router.post("/decks/{deck_id}/cards", response_model=schemas.Card)
def create_card(
    deck_id: int,
    card: schemas.CardCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    get_deck_or_404(db, deck_id, current_user.id)

    db_card = models.Card(
        front=card.front.strip(),
        back=card.back.strip(),
        context=card.context.strip() if card.context else None,
        deck_id=deck_id,
    )
    db.add(db_card)
    db.flush()

    db_progress = models.Progress(card_id=db_card.id)
    db.add(db_progress)
    db.commit()
    db.refresh(db_card)
    return db_card


@router.put("/cards/{card_id}", response_model=schemas.Card)
def update_card(
    card_id: int,
    payload: schemas.CardUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    card = get_card_or_404(db, card_id, current_user.id)
    if payload.front is not None:
        card.front = payload.front.strip()
    if payload.back is not None:
        card.back = payload.back.strip()
    if payload.context is not None:
        card.context = payload.context.strip() or None
    db.commit()
    db.refresh(card)
    return card


@router.post(
    "/decks/{deck_id}/import-excel",
    dependencies=[Depends(rate_limit("import_excel", limit=10, window_seconds=60))],
)
def import_excel(
    deck_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    get_deck_or_404(db, deck_id, current_user.id)

    if not file.filename:
        raise HTTPException(status_code=400, detail="Dosya seçilmedi.")

    extension = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ""
    if extension != "xlsx":
        raise HTTPException(status_code=400, detail="Yalnızca .xlsx dosyaları desteklenir.")

    contents = file.file.read(MAX_EXCEL_BYTES + 1)
    if len(contents) > MAX_EXCEL_BYTES:
        raise HTTPException(status_code=413, detail="Excel dosyası en fazla 5 MB olabilir.")
    if not contents or not contents.startswith(b"PK"):
        raise HTTPException(status_code=400, detail="Geçersiz .xlsx dosyası.")

    workbook = None
    try:
        from openpyxl import load_workbook

        workbook = load_workbook(filename=io.BytesIO(contents), read_only=True, data_only=True)
        worksheet = workbook.active

        new_cards = []
        skipped_header = False
        row_count = 0

        for row in worksheet.iter_rows(min_row=1, values_only=True):
            row_count += 1
            if row_count > MAX_EXCEL_ROWS:
                raise HTTPException(
                    status_code=400,
                    detail=f"Excel dosyası en fazla {MAX_EXCEL_ROWS} satır içerebilir.",
                )

            if not row or len(row) < 2:
                continue

            front = str(row[0]).strip()[:500] if row[0] else ""
            back = str(row[1]).strip()[:1000] if row[1] else ""
            context = str(row[2]).strip()[:2000] if len(row) > 2 and row[2] else None

            if not front or not back:
                continue

            if not skipped_header:
                skipped_header = True
                lower_front = front.lower()
                lower_back = back.lower()
                header_keywords = ["kelime", "word", "sözcük", "front", "ingilizce", "english"]
                back_keywords = ["anlam", "çeviri", "translation", "meaning", "back", "türkçe", "turkish"]
                if any(k in lower_front for k in header_keywords) or any(k in lower_back for k in back_keywords):
                    continue

            new_cards.append(models.Card(front=front, back=back, context=context, deck_id=deck_id))

        if new_cards:
            db.add_all(new_cards)
            db.flush()
            db.add_all([models.Progress(card_id=c.id) for c in new_cards])
            db.commit()

        return {"imported": len(new_cards), "deck_id": deck_id}
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        logger.warning("Excel import failed: %s", exc)
        raise HTTPException(status_code=400, detail="Excel dosyası okunamadı. Dosya formatını kontrol edin.")
    finally:
        if workbook is not None:
            workbook.close()


@router.delete("/cards/{card_id}", status_code=204)
def delete_card(
    card_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    card = get_card_or_404(db, card_id, current_user.id)
    db.query(models.QuizResult).filter(models.QuizResult.card_id == card_id).delete(synchronize_session=False)
    db.delete(card)
    db.commit()


@router.post("/cards/{card_id}/review")
def review_card_legacy(
    card_id: int,
    quality: int = Query(..., ge=0, le=5),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    progress = get_progress_or_404(db, card_id, current_user.id)
    rating_map = {0: "again", 1: "again", 2: "mid", 3: "mid", 4: "good", 5: "easy"}
    rating = rating_map.get(quality, "mid")
    updates = process_review(progress, rating, is_correct=(quality >= 3))

    for key, value in updates.items():
        setattr(progress, key, value)

    db.commit()
    db.refresh(progress)
    return progress


@router.post("/quiz/session/start")
def start_quiz_session(
    payload: schemas.QuizSessionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    deck = get_deck_or_404(db, payload.deck_id, current_user.id)
    if not deck.cards:
        raise HTTPException(status_code=400, detail="Bu destede henüz kart yok.")

    now = models.utcnow()
    cards = list(deck.cards)
    if payload.only_due:
        cards = [
            c for c in cards
            if not c.progress or not c.progress.next_review or c.progress.next_review <= now
        ]
        if not cards:
            raise HTTPException(
                status_code=400,
                detail="Bu destede şu an tekrar zamanı gelmiş kart yok. Tüm desteyi çalışabilirsiniz.",
            )
    else:
        # Prioritize due cards first, then remaining cards
        cards.sort(
            key=lambda c: (
                0 if (not c.progress or not c.progress.next_review or c.progress.next_review <= now) else 1,
                c.progress.next_review if (c.progress and c.progress.next_review) else datetime.datetime.min,
            )
        )

    session = models.QuizSession(
        deck_id=payload.deck_id,
        user_id=current_user.id,
        quiz_type=payload.quiz_type,
        total_cards=len(cards),
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    if payload.quiz_type == "multiple_choice":
        back_rows = (
            db.query(models.Card.back)
            .join(models.Deck, models.Card.deck_id == models.Deck.id)
            .filter(models.Deck.owner_id == current_user.id)
            .distinct()
            .limit(200)
            .all()
        )
        all_backs = [row[0] for row in back_rows]

        quiz_cards = []
        for card in cards:
            distractors = [back for back in all_backs if back != card.back]
            chosen = (
                random.sample(distractors, 3)
                if len(distractors) >= 3
                else distractors + ["—"] * (3 - len(distractors))
            )
            options = chosen + [card.back]
            random.shuffle(options)

            quiz_cards.append(
                {
                    "card_id": card.id,
                    "question": card.front,
                    "options": options,
                    "correct_index": options.index(card.back),
                }
            )

        return {"session_id": session.id, "quiz_type": "multiple_choice", "cards": quiz_cards}

    quiz_cards = [{"card_id": card.id, "prompt": card.front, "answer": card.back} for card in cards]
    return {"session_id": session.id, "quiz_type": "recall", "cards": quiz_cards}


@router.post("/quiz/session/{session_id}/review/{card_id}")
def review_quiz_card(
    session_id: int,
    card_id: int,
    payload: schemas.QuizReviewRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    session = get_quiz_session_or_404(db, session_id, current_user.id)
    if session.finished_at is not None:
        raise HTTPException(status_code=400, detail="Bu sınav oturumu zaten tamamlandı.")

    card = db.query(models.Card).filter(models.Card.id == card_id, models.Card.deck_id == session.deck_id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Card not found in this quiz session")

    progress = db.query(models.Progress).filter(models.Progress.card_id == card_id).first()
    if not progress:
        raise HTTPException(status_code=404, detail="Card progress not found")

    # Guard against accidental duplicate review of the same card within the same session
    existing_result = (
        db.query(models.QuizResult)
        .filter(models.QuizResult.session_id == session_id, models.QuizResult.card_id == card_id)
        .first()
    )
    if existing_result:
        return {
            "status": "already_reviewed",
            "level": progress.level,
            "next_review": progress.next_review,
        }

    updates = process_review(progress, payload.rating, payload.is_correct)
    for key, value in updates.items():
        setattr(progress, key, value)

    db.add(
        models.QuizResult(
            session_id=session_id,
            card_id=card_id,
            is_correct=1 if payload.is_correct else 0,
            rating=payload.rating,
            reviewed_at=models.utcnow(),
        )
    )
    db.commit()

    return {"status": "ok", "level": updates["level"], "next_review": updates["next_review"]}


@router.post("/quiz/session/{session_id}/finish")
def finish_quiz_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    session = get_quiz_session_or_404(db, session_id, current_user.id)
    results = db.query(models.QuizResult).filter(models.QuizResult.session_id == session_id).all()

    correct = sum(result.is_correct for result in results)
    wrong = len(results) - correct
    accuracy = round(correct / len(results) * 100, 1) if results else 0.0

    if session.finished_at is None:
        session.finished_at = models.utcnow()
        session.correct_answers = correct
        session.wrong_answers = wrong
        session.accuracy = accuracy
        db.commit()

    reviewed_card_ids = [result.card_id for result in results]
    if reviewed_card_ids:
        hardest_progresses = (
            db.query(models.Progress)
            .options(joinedload(models.Progress.card))
            .filter(models.Progress.card_id.in_(reviewed_card_ids))
            .order_by(models.Progress.difficulty_score.desc())
            .limit(3)
            .all()
        )
        easiest_progresses = (
            db.query(models.Progress)
            .options(joinedload(models.Progress.card))
            .filter(models.Progress.card_id.in_(reviewed_card_ids))
            .order_by(models.Progress.difficulty_score.asc())
            .limit(3)
            .all()
        )
    else:
        hardest_progresses = []
        easiest_progresses = []

    return {
        "session_id": session_id,
        "deck_id": session.deck_id,
        "quiz_type": session.quiz_type,
        "total_cards": session.total_cards,
        "correct_answers": session.correct_answers,
        "wrong_answers": session.wrong_answers,
        "accuracy": session.accuracy,
        "hardest_cards": [
            {"id": p.card.id, "front": p.card.front, "back": p.card.back}
            for p in hardest_progresses
            if p.card
        ],
        "easiest_cards": [
            {"id": p.card.id, "front": p.card.front, "back": p.card.back}
            for p in easiest_progresses
            if p.card
        ],
    }


@router.get("/dashboard")
def get_dashboard(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    now = models.utcnow()
    all_progresses = (
        db.query(models.Progress)
        .join(models.Card, models.Progress.card_id == models.Card.id)
        .join(models.Deck, models.Card.deck_id == models.Deck.id)
        .filter(models.Deck.owner_id == current_user.id)
        .all()
    )

    total_cards = len(all_progresses)
    new_cards = sum(1 for p in all_progresses if p.level == "NEW" or p.level == models.CardLevel.NEW)
    learning_cards = sum(1 for p in all_progresses if p.level == "LEARNING" or p.level == models.CardLevel.LEARNING)
    review_cards = sum(1 for p in all_progresses if p.level == "REVIEW" or p.level == models.CardLevel.REVIEW)
    mastered_cards = sum(1 for p in all_progresses if p.level == "MASTERED" or p.level == models.CardLevel.MASTERED)
    due_cards = sum(1 for p in all_progresses if not p.next_review or p.next_review <= now)

    total_quizzes = db.query(models.QuizSession).filter(models.QuizSession.user_id == current_user.id).count()
    rates = [p.success_rate for p in all_progresses if p.total_reviews > 0]
    overall_success_rate = round(sum(rates) / len(rates) * 100, 1) if rates else 0.0

    # Weekly progress (last 7 days) + streak calculation
    today = now.date()
    seven_days_ago = datetime.datetime.combine(today - datetime.timedelta(days=6), datetime.time.min)
    recent_results = (
        db.query(models.QuizResult, models.QuizSession.started_at)
        .join(models.QuizSession, models.QuizResult.session_id == models.QuizSession.id)
        .filter(models.QuizSession.user_id == current_user.id)
        .all()
    )

    daily_buckets = {}
    active_dates = set()
    for result, session_started in recent_results:
        ts = result.reviewed_at or session_started
        if not ts:
            continue
        day = ts.date()
        active_dates.add(day)
        if ts >= seven_days_ago:
            bucket = daily_buckets.setdefault(day, {"reviews": 0, "correct": 0})
            bucket["reviews"] += 1
            bucket["correct"] += 1 if result.is_correct else 0

    daily_progress = []
    for offset in range(6, -1, -1):
        d = today - datetime.timedelta(days=offset)
        bucket = daily_buckets.get(d, {"reviews": 0, "correct": 0})
        daily_progress.append(
            {
                "date": d.isoformat(),
                "label": TR_DAY_LABELS[d.weekday()],
                "reviews": bucket["reviews"],
                "correct": bucket["correct"],
            }
        )

    today_reviews = daily_buckets.get(today, {"reviews": 0})["reviews"]

    streak_days = 0
    cursor = today if today in active_dates else (today - datetime.timedelta(days=1))
    while cursor in active_dates:
        streak_days += 1
        cursor -= datetime.timedelta(days=1)

    settings = (
        db.query(models.UserSettings)
        .filter(models.UserSettings.user_id == current_user.id)
        .first()
    )
    daily_goal = settings.daily_goal if (settings and settings.daily_goal) else 10

    difficult = (
        db.query(models.Progress)
        .options(joinedload(models.Progress.card))
        .join(models.Card, models.Progress.card_id == models.Card.id)
        .join(models.Deck, models.Card.deck_id == models.Deck.id)
        .filter(models.Progress.total_reviews > 0, models.Deck.owner_id == current_user.id)
        .order_by(models.Progress.difficulty_score.desc())
        .limit(5)
        .all()
    )
    easiest = (
        db.query(models.Progress)
        .options(joinedload(models.Progress.card))
        .join(models.Card, models.Progress.card_id == models.Card.id)
        .join(models.Deck, models.Card.deck_id == models.Deck.id)
        .filter(models.Progress.total_reviews > 0, models.Deck.owner_id == current_user.id)
        .order_by(models.Progress.difficulty_score.asc())
        .limit(5)
        .all()
    )

    difficult_cards = [
        {"id": p.card.id, "front": p.card.front, "back": p.card.back}
        for p in difficult
        if p.card
    ]
    easiest_cards = [
        {"id": p.card.id, "front": p.card.front, "back": p.card.back}
        for p in easiest
        if p.card
    ]

    return {
        "total_cards": total_cards,
        "new_cards": new_cards,
        "learning_cards": learning_cards,
        "review_cards": review_cards,
        "mastered_cards": mastered_cards,
        "due_cards": due_cards,
        "total_quizzes": total_quizzes,
        "overall_success_rate": overall_success_rate,
        "streak_days": streak_days,
        "today_reviews": today_reviews,
        "daily_goal": daily_goal,
        "daily_progress": daily_progress,
        "most_difficult_cards": difficult_cards,
        "best_known_cards": easiest_cards,
    }
