"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for Telugu Movie Auction."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    host: str = "0.0.0.0"
    port: int = 8000
    environment: str = "development"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Game rules
    initial_budget: int = 25
    movies_per_player: int = 5
    total_movies: int = 10
    min_players: int = 2
    max_players: int = 20
    opening_bid: int = 1
    min_bid_increment: int = 1
    turn_duration_seconds: float = 30.0
    open_bidding_timer_seconds: float = 20.0
    round_transition_seconds: float = 1.6
    coin_toss_seconds: float = 2.2
    fallback_policy: Literal["fewer_movies_then_alternate", "strict_alternate"] = (
        "fewer_movies_then_alternate"
    )

    # Persistence configuration (PostgreSQL-ready for future phases)
    data_backend: Literal["json", "postgres"] = "json"
    database_url: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return origins or ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
