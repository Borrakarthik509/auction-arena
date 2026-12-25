"""Repository interfaces designed for seamless PostgreSQL migration in later phases.

Phase 1 uses the JSON catalogue files and in-memory match storage. Future phases
can plug in a SQLAlchemy/asyncpg implementation without changing the auction engine.
"""

from __future__ import annotations

from typing import Protocol

from app.models.schemas import HeroMovieEntryPublic, PublicMovie


class CatalogueRepository(Protocol):
    """Read-only interface for movie catalogue access (public vs secret grades)."""

    def list_heroes(self) -> list[dict[str, str]]:
        ...

    def get_hero_entries(self, hero_id: str) -> list[HeroMovieEntryPublic]:
        ...

    def get_canonical_movie(self, canonical_id: str) -> PublicMovie:
        ...

    def get_secret_grade(self, canonical_id: str) -> tuple[str, int]:
        """Server-only lookup returning (grade, score)."""
        ...
