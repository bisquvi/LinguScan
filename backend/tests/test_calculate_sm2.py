import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from services.srs_service import calculate_sm2


class TestCalculateSM2:

    def test_ilk_dogru_cevap_interval_1_olmali(self):
        reps, ef, interval = calculate_sm2(quality=4, repetitions=0, ease_factor=2.5, interval=0)
        assert interval == 1
        assert reps == 1

    def test_ikinci_dogru_cevap_interval_6_olmali(self):
        reps, ef, interval = calculate_sm2(quality=4, repetitions=1, ease_factor=2.5, interval=1)
        assert interval == 6
        assert reps == 2

    def test_yanlis_cevap_sifirlama(self):
        reps, ef, interval = calculate_sm2(quality=1, repetitions=5, ease_factor=2.5, interval=30)
        assert reps == 0
        assert interval == 1

    def test_ease_factor_minimum_1_3(self):
        reps, ef, interval = calculate_sm2(quality=0, repetitions=0, ease_factor=1.3, interval=0)
        assert ef >= 1.3

    def test_ucuncu_cevap_ease_factor_ile_carpilmali(self):
        reps, ef, interval = calculate_sm2(quality=5, repetitions=2, ease_factor=2.5, interval=6)
        assert interval == 15
        assert reps == 3
