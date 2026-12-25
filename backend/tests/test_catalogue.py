"""Catalogue validation tests verifying all 16 heroes, 310 entries, grades, totals, and dedup."""

from __future__ import annotations

import copy
import json
import random

import pytest

from app.engine.catalogue import (
    DEFAULT_DATA_DIR,
    CatalogueValidationError,
    MovieCatalogue,
    build_candidate_pool,
    select_auction_movies,
)


@pytest.fixture
def catalogue() -> MovieCatalogue:
    return MovieCatalogue.from_directory()


def test_loads_all_310_entries_and_303_canonical_movies(catalogue: MovieCatalogue) -> None:
    report = catalogue.validation_report
    assert report.passed is True
    assert report.errors == []
    assert report.total_entries == 310
    assert report.unique_canonical_movies == 303
    assert report.total_score == 19360


def test_exact_hero_totals_for_all_16_heroes(catalogue: MovieCatalogue) -> None:
    expected = {
        "prabhas": ("Prabhas", 20, 1260),
        "allu-arjun": ("Allu Arjun", 20, 1260),
        "jr-ntr": ("Jr NTR", 20, 1325),
        "ram-charan": ("Ram Charan", 15, 875),
        "mahesh-babu": ("Mahesh Babu", 20, 1315),
        "pawan-kalyan": ("Pawan Kalyan", 20, 1200),
        "chiranjeevi": ("Chiranjeevi", 20, 1395),
        "nandamuri-balakrishna": ("Nandamuri Balakrishna", 20, 1300),
        "nani": ("Nani", 20, 1290),
        "vijay-deverakonda": ("Vijay Deverakonda", 15, 805),
        "ravi-teja": ("Ravi Teja", 20, 1315),
        "venkatesh": ("Venkatesh", 20, 1415),
        "nagarjuna": ("Nagarjuna", 20, 1415),
        "ram-pothineni": ("Ram Pothineni", 20, 1035),
        "naga-chaitanya": ("Naga Chaitanya", 20, 1055),
        "gopichand": ("Gopichand", 20, 1100),
    }
    report_by_id = {h.hero_id: h for h in catalogue.validation_report.heroes}
    assert set(report_by_id.keys()) == set(expected.keys())

    for hero_id, (name, count, total_score) in expected.items():
        h = report_by_id[hero_id]
        assert h.hero_name == name
        assert h.entry_count == count
        assert h.total_score == total_score
        assert h.passed is True


def test_exact_grade_to_point_mapping_and_distribution(catalogue: MovieCatalogue) -> None:
    grade_points = {"E": 10, "D": 25, "C": 40, "B": 60, "A": 80, "S": 100}
    counts = {g: 0 for g in grade_points}
    total_hero_score = 0

    for hero in catalogue.list_heroes():
        for entry in catalogue.get_hero_entries(hero.id):
            grade, score = catalogue.get_secret_grade(entry.canonical_id)
            assert grade in grade_points
            assert score == grade_points[grade]
            counts[grade] += 1
            total_hero_score += score

    assert total_hero_score == 19360
    assert counts == {"S": 43, "A": 87, "B": 90, "C": 42, "D": 36, "E": 12}


def test_distinct_same_title_films_keep_separate_grades(catalogue: MovieCatalogue) -> None:
    # Kushi: Pawan Kalyan (S/100) vs Vijay Deverakonda (B/60)
    pk_kushi = [e for e in catalogue.get_hero_entries("pawan-kalyan") if e.title == "Kushi"]
    vd_kushi = [e for e in catalogue.get_hero_entries("vijay-deverakonda") if e.title == "Kushi"]
    assert len(pk_kushi) == 1 and len(vd_kushi) == 1
    assert pk_kushi[0].canonical_id != vd_kushi[0].canonical_id
    assert catalogue.get_secret_grade(pk_kushi[0].canonical_id) == ("S", 100)
    assert catalogue.get_secret_grade(vd_kushi[0].canonical_id) == ("B", 60)

    # Gang Leader: Chiranjeevi (A/80) vs Nani (C/40)
    ch_gl = [e for e in catalogue.get_hero_entries("chiranjeevi") if e.title == "Gang Leader"]
    nn_gl = [e for e in catalogue.get_hero_entries("nani") if e.title == "Gang Leader"]
    assert len(ch_gl) == 1 and len(nn_gl) == 1
    assert ch_gl[0].canonical_id != nn_gl[0].canonical_id
    assert catalogue.get_secret_grade(ch_gl[0].canonical_id) == ("A", 80)
    assert catalogue.get_secret_grade(nn_gl[0].canonical_id) == ("C", 40)


def test_public_movie_file_has_no_grades_or_scores() -> None:
    public_raw = (DEFAULT_DATA_DIR / "movies_public.json").read_text(encoding="utf-8")
    data = json.loads(public_raw)
    for hero in data["heroes"]:
        for movie in hero["movies"]:
            assert "grade" not in movie
            assert "score" not in movie


def test_shared_canonical_movies_deduplicated_in_combined_pools(
    catalogue: MovieCatalogue,
) -> None:
    # RRR shared across Jr NTR (20) & Ram Charan (15) -> 34 unique
    pool = build_candidate_pool(catalogue, ["jr-ntr", "ram-charan"])
    assert len(pool) == 34
    assert len([m for m in pool if m.canonical_id == "rrr"]) == 1

    # Manam & Bangarraju shared across Nagarjuna (20) & Naga Chaitanya (20) -> 38 unique
    nag_pool = build_candidate_pool(catalogue, ["nagarjuna", "naga-chaitanya"])
    assert len(nag_pool) == 38

    rng = random.Random(42)
    for _ in range(100):
        selected, pool_size = select_auction_movies(
            catalogue, "jr-ntr", "ram-charan", count=10, rng=rng
        )
        assert pool_size == 34
        assert len(selected) == 10
        assert len({m.canonical_id for m in selected}) == 10


def test_same_hero_selection_produces_no_duplicates(catalogue: MovieCatalogue) -> None:
    rng = random.Random(7)
    for hero in catalogue.list_heroes():
        selected, pool_size = select_auction_movies(
            catalogue, hero.id, hero.id, count=10, rng=rng
        )
        assert pool_size == hero.movie_count
        assert len(selected) == 10
        assert len({m.canonical_id for m in selected}) == 10


def test_validator_rejects_tampered_grade_without_silent_fix() -> None:
    public_data = json.loads((DEFAULT_DATA_DIR / "movies_public.json").read_text(encoding="utf-8"))
    grades_data = json.loads((DEFAULT_DATA_DIR / "movies_grades.json").read_text(encoding="utf-8"))
    summary_data = json.loads(
        (DEFAULT_DATA_DIR / "catalogue_summary.json").read_text(encoding="utf-8")
    )

    tampered = copy.deepcopy(grades_data)
    tampered["canonical_grades"]["pokiri"]["grade"] = "B"
    tampered["canonical_grades"]["pokiri"]["score"] = 60

    with pytest.raises(CatalogueValidationError) as exc_info:
        MovieCatalogue(public_data=public_data, grades_data=tampered, summary_data=summary_data)

    assert "Mahesh Babu" in str(exc_info.value)


def test_validator_rejects_mismatched_grade_and_score() -> None:
    public_data = json.loads((DEFAULT_DATA_DIR / "movies_public.json").read_text(encoding="utf-8"))
    grades_data = json.loads((DEFAULT_DATA_DIR / "movies_grades.json").read_text(encoding="utf-8"))
    summary_data = json.loads(
        (DEFAULT_DATA_DIR / "catalogue_summary.json").read_text(encoding="utf-8")
    )

    tampered = copy.deepcopy(grades_data)
    tampered["canonical_grades"]["pokiri"]["score"] = 99

    with pytest.raises(CatalogueValidationError, match="Grade/score mismatch"):
        MovieCatalogue(public_data=public_data, grades_data=tampered, summary_data=summary_data)
