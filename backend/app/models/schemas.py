"""Public and internal Pydantic models for Telugu Movie Auction.

Supports 2 to 20 players in Single-Hero or Multi-Hero mode.

Security invariant: No model used during setup, waiting, coin_toss, or bidding
contains `grade` or `score` fields. Only `RevealedMovie` (embedded strictly in
`GameResults` once phase == "completed") exposes secret grade/score data.
"""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

Grade = Literal["E", "D", "C", "B", "A", "S"]
GamePhase = Literal["waiting", "coin_toss", "bidding", "round_transition", "completed"]
GameMode = Literal["local", "online"]
AuctionMode = Literal["classic", "open_auction"]
HeroMode = Literal["single", "multi"]
CoinSide = Literal["heads", "tails"]
PlayerSlot = str


# ---------------------------------------------------------------------------
# Catalogue schemas
# ---------------------------------------------------------------------------


class HeroInfo(BaseModel):
    id: str
    name: str
    movie_count: int


class HeroMovieEntryPublic(BaseModel):
    entry_id: str
    canonical_id: str
    title: str
    release_year: Optional[int] = None
    hero_id: str
    hero_name: str


class PublicMovie(BaseModel):
    """Canonical movie representation safe to send to clients during an auction."""

    canonical_id: str
    title: str
    release_year: Optional[int] = None
    hero_ids: list[str]
    hero_names: list[str]

    @property
    def hero_display(self) -> str:
        return " & ".join(self.hero_names)


class RevealedMovie(BaseModel):
    """Completed-game movie disclosure including secret grade and score."""

    canonical_id: str
    title: str
    release_year: Optional[int] = None
    hero_ids: list[str]
    hero_names: list[str]
    grade: Grade
    score: int
    acquisition_price: int
    is_free: bool
    allocation_reason: str
    round_number: int


class HeroValidationReport(BaseModel):
    hero_id: str
    hero_name: str
    entry_count: int
    expected_entry_count: int
    total_score: int
    expected_total_score: int
    passed: bool


class CatalogueValidationReport(BaseModel):
    passed: bool
    total_entries: int
    expected_total_entries: int
    unique_canonical_movies: int
    expected_unique_canonical_movies: int
    total_score: int
    expected_total_score: int
    shared_movies: dict[str, list[str]]
    heroes: list[HeroValidationReport]
    errors: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Live auction public schemas (STRICTLY NO grades or scores)
# ---------------------------------------------------------------------------


class OwnedMoviePublic(BaseModel):
    canonical_id: str
    title: str
    release_year: Optional[int] = None
    hero_names: list[str]
    acquisition_price: int
    is_free: bool
    allocation_reason: str
    round_number: int


class PlayerPublicState(BaseModel):
    player_id: PlayerSlot
    name: str
    hero_id: str
    hero_name: str
    budget: int
    movies: list[OwnedMoviePublic]
    movies_count: int
    empty_slots: int
    is_full: bool
    is_frozen: bool = False
    is_eliminated: bool = False
    passed_this_round: bool = False
    is_host: bool = False
    connected: bool = True
    ready: bool = False


class CoinTossState(BaseModel):
    result: CoinSide
    starting_player_id: PlayerSlot
    starting_player_name: str


class AuctionEvent(BaseModel):
    event_id: int
    round_number: int
    kind: Literal[
        "round_started",
        "opening_bid",
        "bid",
        "pass",
        "timeout",
        "round_won",
        "movie_unsold",
        "auto_allocated",
        "fallback_allocated",
        "auction_paused",
        "auction_resumed",
    ]
    player_id: Optional[PlayerSlot] = None
    player_name: Optional[str] = None
    amount: Optional[int] = None
    movie_title: Optional[str] = None
    message: str
    timestamp_ms: int


class RoundSummary(BaseModel):
    round_number: int
    movie: PublicMovie
    winner_id: Optional[PlayerSlot] = None
    winner_name: Optional[str] = None
    final_price: int
    is_free: bool
    is_unsold: bool = False
    allocation_reason: Literal[
        "auction_won",
        "uncontested_opening",
        "opponent_passed",
        "opponent_timeout",
        "opponent_full_free",
        "fallback_free",
        "starter_zero_budget",
        "solo_take",
        "solo_pass_free",
        "unsold_no_bids",
        "unsold_all_passed",
    ]


class AuctionPublicState(BaseModel):
    """Complete client-safe snapshot of a game at any point prior to or after completion."""

    game_id: str
    mode: GameMode
    auction_mode: AuctionMode = "classic"
    room_code: Optional[str] = None
    hero_mode: HeroMode = "single"
    selected_hero_ids: list[str] = Field(default_factory=list)
    selected_hero_names: list[str] = Field(default_factory=list)
    max_players: int = 20
    phase: GamePhase
    round_number: int
    total_rounds: int
    initial_budget: int
    movies_per_player: int
    min_bid_increment: int
    turn_duration_seconds: float
    turn_seq: int
    turn_deadline_epoch_ms: Optional[int] = None
    is_paused: bool = False
    paused_remaining_ms: Optional[int] = None
    paused_by_name: Optional[str] = None
    server_now_epoch_ms: int
    player_order: list[PlayerSlot] = Field(default_factory=list)
    players: dict[PlayerSlot, PlayerPublicState]
    coin_toss: Optional[CoinTossState] = None
    current_movie: Optional[PublicMovie] = None
    starting_player_id: Optional[PlayerSlot] = None
    current_bid: int = 0
    leading_player_id: Optional[PlayerSlot] = None
    current_turn_player_id: Optional[PlayerSlot] = None
    min_next_bid: int = 1
    current_turn_can_bid: bool = False
    open_bidding: bool = False
    solo_offer_active: bool = False
    active_bidders_count: int = 0
    last_round_result: Optional[RoundSummary] = None
    history: list[AuctionEvent] = Field(default_factory=list)
    completed_rounds: list[RoundSummary] = Field(default_factory=list)
    unsold_movies: list[RoundSummary] = Field(default_factory=list)
    pool_size: int = 0
    unique_movies_selected: int = 10
    results_available: bool = False


# ---------------------------------------------------------------------------
# Completed game results schema (grades revealed ONLY here)
# ---------------------------------------------------------------------------


class PlayerResult(BaseModel):
    player_id: PlayerSlot
    name: str
    hero_id: str
    hero_name: str
    rank: int = 1
    movies: list[RevealedMovie]
    total_score: int
    total_spent: int
    remaining_budget: int
    free_movies_count: int


class GameResults(BaseModel):
    game_id: str
    mode: GameMode
    auction_mode: AuctionMode = "classic"
    room_code: Optional[str] = None
    hero_mode: HeroMode = "single"
    selected_hero_names: list[str] = Field(default_factory=list)
    max_possible_score: int
    standings: list[PlayerSlot] = Field(default_factory=list)
    players: dict[PlayerSlot, PlayerResult]
    unsold_movies: list[RoundSummary] = Field(default_factory=list)
    winner_id: Optional[PlayerSlot] = None
    winner_ids: list[PlayerSlot] = Field(default_factory=list)
    winner_name: Optional[str] = None
    is_draw: bool
    tie_break_reason: Literal["score", "remaining_budget", "draw"]
    summary_text: str


# ---------------------------------------------------------------------------
# REST request/response models
# ---------------------------------------------------------------------------


class LocalPlayerInput(BaseModel):
    name: str = Field(..., min_length=1, max_length=32)


class LocalGameCreateRequest(BaseModel):
    # Backward-compatible 2-player fields
    player_1_name: Optional[str] = Field(default=None, min_length=1, max_length=32)
    player_1_hero_id: Optional[str] = None
    player_2_name: Optional[str] = Field(default=None, min_length=1, max_length=32)
    player_2_hero_id: Optional[str] = None
    # N-player (2..20) & Multi-Hero fields
    players: Optional[list[LocalPlayerInput]] = None
    hero_mode: HeroMode = "single"
    selected_hero_ids: Optional[list[str]] = None
    auction_mode: AuctionMode = "classic"


class LocalBidRequest(BaseModel):
    player_id: PlayerSlot
    amount: int = Field(..., ge=1)
    round_number: Optional[int] = None
    turn_seq: Optional[int] = None
    bid_id: Optional[str] = None


class LocalPassRequest(BaseModel):
    player_id: PlayerSlot
    round_number: Optional[int] = None
    turn_seq: Optional[int] = None


class LocalTakeRequest(BaseModel):
    player_id: PlayerSlot
    round_number: Optional[int] = None
    turn_seq: Optional[int] = None


class LocalTimeoutRequest(BaseModel):
    round_number: Optional[int] = None
    turn_seq: Optional[int] = None


class OnlineCreateRoomRequest(BaseModel):
    player_name: str = Field(..., min_length=1, max_length=32)
    hero_id: Optional[str] = None
    hero_mode: HeroMode = "single"
    selected_hero_ids: Optional[list[str]] = None
    auction_mode: AuctionMode = "classic"


class OnlineJoinRoomRequest(BaseModel):
    player_name: str = Field(..., min_length=1, max_length=32)
    hero_id: Optional[str] = None


class OnlineRoomSeatResponse(BaseModel):
    room_code: str
    game_id: str
    player_id: PlayerSlot
    player_token: str
    state: AuctionPublicState
