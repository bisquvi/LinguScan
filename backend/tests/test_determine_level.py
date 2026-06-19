import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from services.srs_service import determine_level


class TestDetermineLevel:

    def test_yeni_kart(self):
        level = determine_level(repetitions=0, interval=0, success_rate=0.0)
        assert level == "NEW"

    def test_ogreniliyor_seviyesi(self):
        level = determine_level(repetitions=2, interval=3, success_rate=0.5)
        assert level == "LEARNING"

    def test_tekrar_seviyesi(self):
        level = determine_level(repetitions=5, interval=14, success_rate=0.7)
        assert level == "REVIEW"

    def test_mastered_seviyesi(self):
        level = determine_level(repetitions=10, interval=30, success_rate=0.90)
        assert level == "MASTERED"

    def test_mastered_sinir_degeri(self):
        level = determine_level(repetitions=5, interval=21, success_rate=0.85)
        assert level == "MASTERED"
