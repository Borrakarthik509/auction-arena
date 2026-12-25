"""Catalogue loading, strict validation, and modular uniform-random pool selection.

Key guarantees:
- Preserves all 62 hero-associated entries across 5 heroes.
- Loads public metadata and secret grades from separate files.
- Validates every grade-to-point mapping, per-hero totals, overall total (3,895),
  and shared canonical movie consistency (e.g. RRR across Jr NTR & Ram Charan).
- Never silently modifies any movie grade or score to force validation to pass.
- Deduplicates shared canonical movies in any combined auction pool so no movie
  can ever appear twice in the same 10-movie match.
"""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Optional

from app.models.schemas import (
    CatalogueValidationReport,
    HeroInfo,
    HeroMovieEntryPublic,
    HeroValidationReport,
    PublicMovie,
)

DEFAULT_DATA_DIR = Path(__file__).resolve().parent.parent / "data"


class CatalogueValidationError(ValueError):
    """Raised when the movie catalogue fails any integrity or scoring check."""

    def __init__(self, report: CatalogueValidationReport) -> None:
        self.report = report
        detail = "; ".join(report.errors) if report.errors else "Catalogue validation failed"
        super().__init__(f"Catalogue validation failed: {detail}")


class MovieCatalogue:
    """Validated in-memory representation of the approved Telugu movie catalogue."""

    def __init__(
        self,
        *,
        public_data: dict,
        grades_data: dict,
        summary_data: dict,
    ) -> None:
        self._public_data = public_data
        self._grades_data = grades_data
        self._summary_data = summary_data

        self.grade_points: dict[str, int] = dict(summary_data["grade_points"])
        self._hero_names: dict[str, str] = {}
        self._hero_entries: dict[str, list[HeroMovieEntryPublic]] = {}
        self._canonical_movies: dict[str, PublicMovie] = {}
        self._secret_grades: dict[str, tuple[str, int]] = {}
        self._shared_movies: dict[str, list[str]] = {}

        self.validation_report = self._load_and_validate()
        if not self.validation_report.passed:
            raise CatalogueValidationError(self.validation_report)

    @classmethod
    def from_directory(cls, data_dir: Path = DEFAULT_DATA_DIR) -> "MovieCatalogue":
        public_path = data_dir / "movies_public.json"
        grades_path = data_dir / "movies_grades.json"
        summary_path = data_dir / "catalogue_summary.json"

        with public_path.open("r", encoding="utf-8") as f:
            public_data = json.load(f)
        with grades_path.open("r", encoding="utf-8") as f:
            grades_data = json.load(f)
        with summary_path.open("r", encoding="utf-8") as f:
            summary_data = json.load(f)

        return cls(
            public_data=public_data,
            grades_data=grades_data,
            summary_data=summary_data,
        )

    def _load_and_validate(self) -> CatalogueValidationReport:
        errors: list[str] = []
        raw_grades: dict[str, dict] = self._grades_data.get("canonical_grades", {})
        expected_heroes: dict[str, dict] = self._summary_data["expected_heroes"]
        expected_total_entries: int = self._summary_data["expected_total_entries"]
        expected_unique_canonical: int = self._summary_data["expected_unique_canonical_movies"]
        expected_total_score: int = self._summary_data["expected_total_score"]
        expected_shared: dict[str, list[str]] = self._summary_data.get(
            "shared_canonical_movies", {}
        )

        # 1. Validate every grade record against official grade-to-point mapping
        for canonical_id, record in raw_grades.items():
            grade = record.get("grade")
            score = record.get("score")
            if grade not in self.grade_points:
                errors.append(f"Invalid grade '{grade}' for canonical movie '{canonical_id}'")
                continue
            expected_score = self.grade_points[grade]
            if score != expected_score:
                errors.append(
                    f"Grade/score mismatch for '{canonical_id}': "
                    f"grade {grade} expects {expected_score}, found {score}"
                )
            self._secret_grades[canonical_id] = (grade, score)

        # 2. Load public hero entries and build canonical movies (detecting duplicates)
        seen_entry_ids: set[str] = set()
        canonical_meta: dict[str, dict] = {}
        hero_reports: list[HeroValidationReport] = []
        total_entries = 0
        total_score = 0

        for hero_block in self._public_data.get("heroes", []):
            hero_id: str = hero_block["id"]
            hero_name: str = hero_block["name"]
            self._hero_names[hero_id] = hero_name
            entries: list[HeroMovieEntryPublic] = []
            hero_score = 0
            seen_canonical_in_hero: set[str] = set()

            for raw_movie in hero_block.get("movies", []):
                # Guard against accidental grade leakage in public dataset
                if "grade" in raw_movie or "score" in raw_movie:
                    errors.append(
                        f"Public movie entry '{raw_movie.get('entry_id')}' must not contain grade or score"
                    )

                entry = HeroMovieEntryPublic(**raw_movie)
                if entry.entry_id in seen_entry_ids:
                    errors.append(f"Duplicate entry_id '{entry.entry_id}'")
                seen_entry_ids.add(entry.entry_id)

                if entry.canonical_id in seen_canonical_in_hero:
                    errors.append(
                        f"Duplicate canonical movie '{entry.canonical_id}' inside hero '{hero_name}'"
                    )
                seen_canonical_in_hero.add(entry.canonical_id)

                if entry.hero_id != hero_id or entry.hero_name != hero_name:
                    errors.append(
                        f"Hero mismatch on entry '{entry.entry_id}': expected {hero_id}/{hero_name}"
                    )

                if entry.canonical_id not in self._secret_grades:
                    errors.append(
                        f"Missing secret grade for canonical movie '{entry.canonical_id}'"
                    )
                else:
                    _, score = self._secret_grades[entry.canonical_id]
                    hero_score += score

                if entry.canonical_id not in canonical_meta:
                    canonical_meta[entry.canonical_id] = {
                        "canonical_id": entry.canonical_id,
                        "title": entry.title,
                        "release_year": entry.release_year,
                        "hero_ids": [hero_id],
                        "hero_names": [hero_name],
                    }
                else:
                    existing = canonical_meta[entry.canonical_id]
                    if (
                        existing["title"] != entry.title
                        or existing["release_year"] != entry.release_year
                    ):
                        errors.append(
                            f"Conflicting metadata for shared canonical movie '{entry.canonical_id}': "
                            f"({existing['title']}, {existing['release_year']}) vs "
                            f"({entry.title}, {entry.release_year})"
                        )
                    existing["hero_ids"].append(hero_id)
                    existing["hero_names"].append(hero_name)

                entries.append(entry)

            self._hero_entries[hero_id] = entries
            entry_count = len(entries)
            total_entries += entry_count
            total_score += hero_score

            if hero_id not in expected_heroes:
                errors.append(f"Unexpected hero '{hero_id}' not in validation constants")
            else:
                exp = expected_heroes[hero_id]
                hero_passed = (
                    entry_count == exp["movie_count"]
                    and hero_score == exp["total_score"]
                    and hero_name == exp["name"]
                )
                if not hero_passed:
                    errors.append(
                        f"{hero_name} validation mismatch: "
                        f"entries {entry_count} (expected {exp['movie_count']}), "
                        f"score {hero_score} (expected {exp['total_score']})"
                    )
                hero_reports.append(
                    HeroValidationReport(
                        hero_id=hero_id,
                        hero_name=hero_name,
                        entry_count=entry_count,
                        expected_entry_count=exp["movie_count"],
                        total_score=hero_score,
                        expected_total_score=exp["total_score"],
                        passed=hero_passed,
                    )
                )

        # Ensure no expected hero is missing
        for exp_hero_id, exp in expected_heroes.items():
            if exp_hero_id not in self._hero_entries:
                errors.append(f"Missing expected hero '{exp['name']}' ({exp_hero_id})")

        # Ensure no orphan secret grade records exist
        orphan_grades = set(raw_grades.keys()) - set(canonical_meta.keys())
        if orphan_grades:
            errors.append(f"Orphan grade entries without public movie: {sorted(orphan_grades)}")

        # Build canonical PublicMovie objects and detect shared entries
        for cid, meta in canonical_meta.items():
            self._canonical_movies[cid] = PublicMovie(**meta)
            if len(meta["hero_ids"]) > 1:
                self._shared_movies[cid] = list(meta["hero_ids"])

        # Validate expected shared canonical movies (RRR across Jr NTR & Ram Charan)
        for cid, expected_hero_ids in expected_shared.items():
            actual_hero_ids = self._shared_movies.get(cid)
            if actual_hero_ids is None or sorted(actual_hero_ids) != sorted(expected_hero_ids):
                errors.append(
                    f"Shared canonical movie '{cid}' mismatch: "
                    f"found {actual_hero_ids}, expected {expected_hero_ids}"
                )

        # Validate global totals
        unique_canonical_count = len(self._canonical_movies)
        if total_entries != expected_total_entries:
            errors.append(
                f"Total hero-associated entries {total_entries} != expected {expected_total_entries}"
            )
        if unique_canonical_count != expected_unique_canonical:
            errors.append(
                f"Unique canonical movies {unique_canonical_count} != expected {expected_unique_canonical}"
            )
        if total_score != expected_total_score:
            errors.append(
                f"Total hero-associated score {total_score} != expected {expected_total_score}"
            )

        return CatalogueValidationReport(
            passed=len(errors) == 0,
            total_entries=total_entries,
            expected_total_entries=expected_total_entries,
            unique_canonical_movies=unique_canonical_count,
            expected_unique_canonical_movies=expected_unique_canonical,
            total_score=total_score,
            expected_total_score=expected_total_score,
            shared_movies=self._shared_movies,
            heroes=hero_reports,
            errors=errors,
        )

    # ------------------------------------------------------------------
    # Public accessors (safe for client APIs)
    # ------------------------------------------------------------------

    def list_heroes(self) -> list[HeroInfo]:
        return [
            HeroInfo(
                id=hero_id,
                name=self._hero_names[hero_id],
                movie_count=len(self._hero_entries[hero_id]),
            )
            for hero_id in self._hero_names
        ]

    def has_hero(self, hero_id: str) -> bool:
        return hero_id in self._hero_entries

    def get_hero_name(self, hero_id: str) -> str:
        if hero_id not in self._hero_names:
            raise KeyError(f"Unknown hero_id: {hero_id}")
        return self._hero_names[hero_id]

    def get_hero_entries(self, hero_id: str) -> list[HeroMovieEntryPublic]:
        if hero_id not in self._hero_entries:
            raise KeyError(f"Unknown hero_id: {hero_id}")
        return list(self._hero_entries[hero_id])

    def get_canonical_movie(self, canonical_id: str) -> PublicMovie:
        if canonical_id not in self._canonical_movies:
            raise KeyError(f"Unknown canonical_id: {canonical_id}")
        return self._canonical_movies[canonical_id]

    def list_canonical_movies(self) -> list[PublicMovie]:
        return list(self._canonical_movies.values())

    # ------------------------------------------------------------------
    # Secret server-only accessor (NEVER expose before game completion)
    # ------------------------------------------------------------------

    def get_secret_grade(self, canonical_id: str) -> tuple[str, int]:
        if canonical_id not in self._secret_grades:
            raise KeyError(f"Unknown canonical_id: {canonical_id}")
        return self._secret_grades[canonical_id]


def build_candidate_pool(
    catalogue: MovieCatalogue,
    hero_ids: list[str],
) -> list[PublicMovie]:
    """Build a deduplicated candidate pool of canonical movies for selected heroes.

    Handles:
    - Same hero selected by both players (no duplicated movies).
    - Cross-hero shared movies such as RRR (2022) (canonical ID appears once).
    """
    seen_canonical_ids: set[str] = set()
    pool: list[PublicMovie] = []

    for hero_id in hero_ids:
        for entry in catalogue.get_hero_entries(hero_id):
            if entry.canonical_id not in seen_canonical_ids:
                seen_canonical_ids.add(entry.canonical_id)
                pool.append(catalogue.get_canonical_movie(entry.canonical_id))

    return pool


def select_auction_movies_from_heroes(
    catalogue: MovieCatalogue,
    hero_ids: list[str],
    count: int = 10,
    rng: Optional[random.Random] = None,
) -> tuple[list[PublicMovie], int]:
    """Uniformly sample `count` unique canonical movies from 1..16 heroes' combined pool.

    Returns (selected_movies, candidate_pool_size).
    """
    unique_hero_ids: list[str] = []
    for hid in hero_ids:
        if hid not in unique_hero_ids:
            unique_hero_ids.append(hid)
    if not unique_hero_ids:
        raise ValueError("At least one hero must be selected")

    pool = build_candidate_pool(catalogue, unique_hero_ids)
    if len(pool) <= count:
        raise ValueError(
            f"Candidate pool has {len(pool)} unique movies; {count // 5} players require "
            f"strictly more than {count} (at least {count + 1}). "
            f"Select more heroes or switch to Multi-Hero mode."
        )

    chooser = rng if rng is not None else random.SystemRandom()
    selected = chooser.sample(pool, count)
    return selected, len(pool)


def select_auction_movies(
    catalogue: MovieCatalogue,
    hero_1_id: str,
    hero_2_id: str,
    count: int = 10,
    rng: Optional[random.Random] = None,
) -> tuple[list[PublicMovie], int]:
    """Backward-compatible two-hero wrapper around `select_auction_movies_from_heroes`."""
    return select_auction_movies_from_heroes(
        catalogue,
        [hero_1_id, hero_2_id],
        count=count,
        rng=rng,
    )
