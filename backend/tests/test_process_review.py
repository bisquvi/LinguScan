import sys
import os
import datetime

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from services.srs_service import process_review


class FakeProgress:
    def __init__(self, repetitions=0, ease_factor=2.5, interval=0,
                 total_reviews=0, correct_reviews=0, wrong_reviews=0):
        self.repetitions = repetitions
        self.ease_factor = ease_factor
        self.interval = interval
        self.total_reviews = total_reviews
        self.correct_reviews = correct_reviews
        self.wrong_reviews = wrong_reviews


class TestProcessReview:

    def test_ilk_dogru_review(self):
        progress = FakeProgress()
        result = process_review(progress, rating="good", is_correct=True)

        assert result["repetitions"] == 1
        assert result["interval"] == 1
        assert result["total_reviews"] == 1
        assert result["correct_reviews"] == 1
        assert result["wrong_reviews"] == 0
        assert result["success_rate"] == 1.0
        assert result["level"] == "LEARNING"
        assert isinstance(result["next_review"], datetime.datetime)
        assert result["next_review"] > datetime.datetime.utcnow()

    def test_yanlis_cevap_tekrar_sifirlar(self):
        progress = FakeProgress(repetitions=3, ease_factor=2.5, interval=10,
                                total_reviews=5, correct_reviews=4, wrong_reviews=1)
        result = process_review(progress, rating="again", is_correct=False)

        assert result["repetitions"] == 0
        assert result["interval"] == 1
        assert result["wrong_reviews"] == 2
        assert result["total_reviews"] == 6
        assert result["success_rate"] < 1.0
