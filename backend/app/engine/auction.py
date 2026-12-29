"""Server-authoritative Telugu Movie Auction state machine (2 to 20 players).

Supports:
- Single-Hero mode: 1 shared hero catalogue (requires pool >= 5 * player_count).
- Multi-Hero mode: 2 to 16 heroes combined & deduplicated (up to 303 unique films,
  enough for 20 players * 5 movies = 100 films).

Rules enforced:
- 2 to 20 players, 25 starting points each, 5 movies max each, 5 * N unique movies.
- Coin toss (2 players) or random draw (3–20 players) decides who starts Movie 1.
- Starting player rotates clockwise each round, skipping players who already own 5 movies.
- Opening bid is 1 point; remaining non-full contenders take turns raising or passing.
- Minimum increment is 1 point; larger raises allowed up to remaining budget.
- In 3+ player games, contenders who cannot afford `current_bid + 1` are automatically
  passed out so rounds stay fast and snappy; in 2-player games they stay on turn with
  `current_turn_can_bid = False` (`must pass`).
- 2-player mode:
  - When only 1 player has empty slots left, all remaining movies are allocated FREE to them.
  - When only 1 non-full player has >= 1 pt, they must choose TAKE (1 pt) or PASS (FREE to
    the zero-budget opponent).
  - When neither player can afford the opening bid, the isolated fallback policy allocates
    remaining movies FREE so both players finish with exactly 5 movies.
- 3–20 player mode:
  - TAKE/PASS solo offers and fallback allocations are completely disabled.
  - If a player reaches 0 pts before collecting 5 movies, their collection is permanently
    frozen (cannot bid, pass, receive free movies, or participate further).
  - Only players who reach 5 movies leave the auction because their collection is full.
  - If no eligible (non-full, budget >= 1) player remains, the auction ends immediately;
    incomplete collections are valid in final results.
  - When only 1 non-full player remains (all others reached 5/5) and they are eligible,
    remaining movies go FREE to that player.
- Free movies retain full original grade and score.
- Secret grades are NEVER included in `to_public_state()`; they are computed ONLY in
  `get_results()` after `phase == "completed"`.
"""

from __future__ import annotations

import random
import time
import uuid
from dataclasses import dataclass, field
from typing import Literal, Optional

from app.engine.catalogue import (
    MovieCatalogue,
    build_candidate_pool,
    select_auction_movies_from_heroes,
)
from app.engine.fallback import (
    FallbackPolicyName,
    allocate_remaining_movies_fallback,
    choose_fallback_recipient,
)
from app.models.schemas import (
    AuctionEvent,
    AuctionMode,
    AuctionPublicState,
    CoinSide,
    CoinTossState,
    GameMode,
    GamePhase,
    GameResults,
    HeroMode,
    OwnedMoviePublic,
    PlayerPublicState,
    PlayerResult,
    PlayerSlot,
    PublicMovie,
    RevealedMovie,
    RoundSummary,
)


class AuctionError(ValueError):
    """Structured domain error raised on invalid bids, passes, or state transitions."""

    def __init__(self, code: str, message: str) -> None:
        self.code = code
        self.message = message
        super().__init__(message)


def _now_epoch_ms() -> int:
    return int(time.time() * 1000)


@dataclass
class _OwnedMovieRecord:
    movie: PublicMovie
    acquisition_price: int
    is_free: bool
    allocation_reason: str
    round_number: int

    def to_public(self) -> OwnedMoviePublic:
        return OwnedMoviePublic(
            canonical_id=self.movie.canonical_id,
            title=self.movie.title,
            release_year=self.movie.release_year,
            hero_names=self.movie.hero_names,
            acquisition_price=self.acquisition_price,
            is_free=self.is_free,
            allocation_reason=self.allocation_reason,
            round_number=self.round_number,
        )


@dataclass
class _PlayerRecord:
    player_id: PlayerSlot
    name: str
    hero_id: str
    hero_name: str
    budget: int
    movies: list[_OwnedMovieRecord] = field(default_factory=list)
    is_host: bool = False
    connected: bool = True
    ready: bool = False


class AuctionEngine:
    """Pure, deterministic (with injectable RNG & clock) auction engine for 2–20 players."""

    def __init__(
        self,
        *,
        catalogue: MovieCatalogue,
        # Modern N-player interface
        player_specs: Optional[list[tuple[PlayerSlot, str]]] = None,
        hero_mode: HeroMode = "single",
        selected_hero_ids: Optional[list[str]] = None,
        # Backward-compatible 2-player interface
        player_1_name: Optional[str] = None,
        player_1_hero_id: Optional[str] = None,
        player_2_name: Optional[str] = None,
        player_2_hero_id: Optional[str] = None,
        mode: GameMode = "local",
        auction_mode: AuctionMode = "classic",
        game_id: Optional[str] = None,
        room_code: Optional[str] = None,
        initial_budget: int = 25,
        movies_per_player: int = 5,
        total_movies: Optional[int] = None,
        max_players: int = 20,
        opening_bid: int = 1,
        min_bid_increment: int = 1,
        turn_duration_seconds: float = 30.0,
        open_bidding_timer_seconds: float = 20.0,
        fallback_policy: FallbackPolicyName = "fewer_movies_then_alternate",
        rng: Optional[random.Random] = None,
        selected_movies: Optional[list[PublicMovie]] = None,
    ) -> None:
        self.catalogue = catalogue
        self.max_players = max_players

        # Build player list (modern or legacy 2-player kwargs)
        if player_specs is not None:
            raw_specs = player_specs
        else:
            if player_1_name is None or player_2_name is None:
                raise AuctionError("INVALID_NAME", "Player names cannot be empty")
            raw_specs = [("player_1", player_1_name), ("player_2", player_2_name)]

        if len(raw_specs) < 2:
            raise AuctionError("NOT_ENOUGH_PLAYERS", "At least 2 players are required to start.")
        if len(raw_specs) > max_players:
            raise AuctionError("ROOM_FULL", f"Maximum {max_players} players are allowed per game.")

        # Resolve hero selection & validate single vs multi hero rules
        if selected_hero_ids is not None:
            dedup_heroes: list[str] = []
            for hid in selected_hero_ids:
                if hid not in dedup_heroes:
                    dedup_heroes.append(hid)
        else:
            if not player_1_hero_id or not player_2_hero_id:
                raise AuctionError("INVALID_HERO", "A hero must be selected.")
            if player_1_hero_id != player_2_hero_id:
                raise AuctionError(
                    "HERO_MISMATCH",
                    "Both players must select the same hero.",
                )
            dedup_heroes = [player_1_hero_id]

        if not dedup_heroes:
            raise AuctionError("INVALID_HERO", "Select at least one hero.")
        for hid in dedup_heroes:
            if not catalogue.has_hero(hid):
                raise AuctionError("INVALID_HERO", f"Unknown hero '{hid}'")

        if hero_mode == "single" and len(dedup_heroes) != 1:
            raise AuctionError(
                "HERO_MISMATCH",
                "Single-Hero mode requires exactly one shared hero.",
            )
        if hero_mode == "multi" and len(dedup_heroes) < 2:
            raise AuctionError(
                "NOT_ENOUGH_HEROES",
                "Multi-Hero mode requires selecting at least 2 heroes.",
            )

        self.hero_mode: HeroMode = hero_mode
        self.selected_hero_ids: list[str] = dedup_heroes
        self.selected_hero_names: list[str] = [
            catalogue.get_hero_name(hid) for hid in dedup_heroes
        ]

        display_hero_id = dedup_heroes[0] if len(dedup_heroes) == 1 else "multi"
        display_hero_name = (
            self.selected_hero_names[0]
            if len(dedup_heroes) == 1
            else f"Multi-Hero ({len(dedup_heroes)})"
        )

        self.player_order: list[PlayerSlot] = []
        self.players: dict[PlayerSlot, _PlayerRecord] = {}
        for idx, (slot, name) in enumerate(raw_specs):
            clean_name = name.strip()
            if not clean_name:
                raise AuctionError("INVALID_NAME", "Player names cannot be empty")
            if slot in self.players:
                raise ValueError(f"Duplicate player slot '{slot}'")
            self.player_order.append(slot)
            self.players[slot] = _PlayerRecord(
                player_id=slot,
                name=clean_name,
                hero_id=display_hero_id,
                hero_name=display_hero_name,
                budget=initial_budget,
                is_host=(idx == 0),
                connected=True,
                ready=True,
            )

        self.game_id = game_id or uuid.uuid4().hex
        self.mode: GameMode = mode
        self.auction_mode: AuctionMode = auction_mode
        self.room_code = room_code
        self.initial_budget = initial_budget
        self.movies_per_player = movies_per_player
        self.opening_bid = opening_bid
        self.min_bid_increment = min_bid_increment
        self.is_open_bidding: bool = (
            self.auction_mode == "open_auction" or len(self.player_order) > 2
        )
        self.turn_duration_seconds = (
            open_bidding_timer_seconds if self.is_open_bidding else turn_duration_seconds
        )
        self.open_bidding_timer_seconds = open_bidding_timer_seconds
        self.fallback_policy: FallbackPolicyName = fallback_policy
        self._rng = rng if rng is not None else random.SystemRandom()

        if self.auction_mode == "open_auction":
            if selected_movies is not None:
                if not selected_movies:
                    raise AuctionError("INSUFFICIENT_MOVIES", "Select at least one movie.")
                ids = [m.canonical_id for m in selected_movies]
                if len(set(ids)) != len(ids):
                    raise ValueError("Selected movies must be unique by canonical_id")
                self._movies = list(selected_movies)
                self.pool_size = len(selected_movies)
            else:
                pool = build_candidate_pool(catalogue, dedup_heroes)
                if not pool:
                    raise AuctionError("INSUFFICIENT_MOVIES", "Selected heroes have no movies.")
                self._rng.shuffle(pool)
                self._movies = pool
                self.pool_size = len(pool)
            self.total_movies = len(self._movies)
        else:
            expected_total = len(self.player_order) * movies_per_player
            resolved_total = total_movies if total_movies is not None else expected_total
            if resolved_total != expected_total:
                raise ValueError(
                    f"total_movies ({resolved_total}) must equal players ({len(self.player_order)}) * movies_per_player ({movies_per_player})"
                )
            self.total_movies = resolved_total

            if selected_movies is not None:
                if len(selected_movies) != resolved_total:
                    raise ValueError(f"Expected {resolved_total} selected movies")
                ids = [m.canonical_id for m in selected_movies]
                if len(set(ids)) != len(ids):
                    raise ValueError("Selected movies must be unique by canonical_id")
                self._movies = list(selected_movies)
                self.pool_size = len(selected_movies)
            else:
                try:
                    self._movies, self.pool_size = select_auction_movies_from_heroes(
                        catalogue,
                        dedup_heroes,
                        count=resolved_total,
                        rng=self._rng,
                    )
                except ValueError as exc:
                    raise AuctionError("INSUFFICIENT_MOVIES", str(exc)) from exc

        self.phase: GamePhase = "waiting"
        self.round_index: int = 0
        self.coin_toss: Optional[CoinTossState] = None
        self.first_movie_starter: Optional[PlayerSlot] = None
        self.first_starter_index: int = 0
        self.starting_player_id: Optional[PlayerSlot] = None
        self.current_bid: int = 0
        self.leading_player_id: Optional[PlayerSlot] = None
        self.current_turn_player_id: Optional[PlayerSlot] = None
        self.opening_uncontested: bool = False
        self.solo_offer_active: bool = False
        self.passed_this_round: set[PlayerSlot] = set()
        self.turn_seq: int = 0
        self.turn_deadline_monotonic: Optional[float] = None
        self.turn_deadline_epoch_ms: Optional[int] = None
        self.is_paused: bool = False
        self.paused_remaining_ms: Optional[int] = None
        self.paused_by_name: Optional[str] = None
        self.last_round_result: Optional[RoundSummary] = None
        self.completed_rounds: list[RoundSummary] = []
        self.unsold_movies: list[RoundSummary] = []
        self.history: list[AuctionEvent] = []
        self._event_counter: int = 0
        self._seen_bid_ids: set[str] = set()

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _is_player_frozen(self, slot: PlayerSlot) -> bool:
        """In classic 3–20 player mode, players with 0 pts before 5 movies are permanently frozen."""
        if self.auction_mode == "open_auction" or not self.is_open_bidding:
            return False
        rec = self.players[slot]
        return len(rec.movies) < self.movies_per_player and rec.budget < self.opening_bid

    def _is_player_eliminated_open_auction(self, slot: PlayerSlot) -> bool:
        """In Open Auction Mode, players with 0 pts before 5 movies are permanently eliminated."""
        if self.auction_mode != "open_auction":
            return False
        rec = self.players[slot]
        return len(rec.movies) < self.movies_per_player and rec.budget < self.opening_bid

    def _non_full_players(self) -> list[PlayerSlot]:
        return [
            slot
            for slot in self.player_order
            if len(self.players[slot].movies) < self.movies_per_player
        ]

    def _active_contenders(self) -> list[PlayerSlot]:
        return [
            slot
            for slot in self.player_order
            if len(self.players[slot].movies) < self.movies_per_player
            and slot not in self.passed_this_round
            and not self._is_player_frozen(slot)
            and not self._is_player_eliminated_open_auction(slot)
        ]

    def _next_clockwise(
        self,
        from_slot: PlayerSlot,
        candidates: set[PlayerSlot],
    ) -> Optional[PlayerSlot]:
        n = len(self.player_order)
        start = self.player_order.index(from_slot)
        for offset in range(1, n + 1):
            candidate = self.player_order[(start + offset) % n]
            if candidate in candidates:
                return candidate
        return None

    # ------------------------------------------------------------------
    # Lifecycle & coin toss / random starter draw
    # ------------------------------------------------------------------

    def perform_coin_toss(
        self,
        *,
        forced_side: Optional[CoinSide] = None,
        begin_immediately: bool = False,
    ) -> Optional[CoinTossState]:
        """Flip a coin (2p classic), random draw (3–20p classic), or skip straight to open bidding (open_auction)."""
        if self.phase != "waiting":
            raise AuctionError("INVALID_PHASE", f"Cannot toss coin in phase '{self.phase}'")

        if self.auction_mode == "open_auction":
            self.coin_toss = None
            self.first_movie_starter = None
            self.starting_player_id = None
            self.round_index = 0
            self._start_open_auction_round()
            return None

        if len(self.player_order) == 2:
            result: CoinSide = (
                forced_side if forced_side is not None else self._rng.choice(["heads", "tails"])
            )
            starter_idx = 0 if result == "heads" else 1
        else:
            starter_idx = self._rng.randrange(len(self.player_order))
            result = "heads" if starter_idx % 2 == 0 else "tails"

        starter = self.player_order[starter_idx]
        self.first_starter_index = starter_idx
        self.first_movie_starter = starter
        self.coin_toss = CoinTossState(
            result=result,
            starting_player_id=starter,
            starting_player_name=self.players[starter].name,
        )
        self.phase = "coin_toss"

        if begin_immediately:
            self.start_bidding()
        return self.coin_toss

    def start_bidding(self, *, now_monotonic: Optional[float] = None) -> None:
        if self.phase == "bidding":
            return
        if self.phase != "coin_toss":
            raise AuctionError("INVALID_PHASE", f"Cannot start bidding in phase '{self.phase}'")
        self.round_index = 0
        self._start_current_round(now_monotonic=now_monotonic)

    def _record_event(
        self,
        kind: AuctionEvent.__annotations__["kind"],  # type: ignore[valid-type]
        message: str,
        *,
        round_number: Optional[int] = None,
        player_id: Optional[PlayerSlot] = None,
        amount: Optional[int] = None,
        movie_title: Optional[str] = None,
    ) -> None:
        self._event_counter += 1
        rn = round_number if round_number is not None else min(self.round_index + 1, self.total_movies)
        player_name = self.players[player_id].name if player_id is not None else None
        self.history.append(
            AuctionEvent(
                event_id=self._event_counter,
                round_number=rn,
                kind=kind,
                player_id=player_id,
                player_name=player_name,
                amount=amount,
                movie_title=movie_title,
                message=message,
                timestamp_ms=_now_epoch_ms(),
            )
        )

    def _scheduled_starter_for_round(self, round_idx: int) -> PlayerSlot:
        n = len(self.player_order)
        return self.player_order[(self.first_starter_index + round_idx) % n]

    def _set_turn_timer(self, *, now_monotonic: Optional[float] = None) -> None:
        mono = now_monotonic if now_monotonic is not None else time.monotonic()
        self.turn_deadline_monotonic = mono + self.turn_duration_seconds
        self.turn_deadline_epoch_ms = _now_epoch_ms() + int(self.turn_duration_seconds * 1000)

    def _clear_turn_timer(self) -> None:
        self.turn_deadline_monotonic = None
        self.turn_deadline_epoch_ms = None

    def pause_auction(
        self,
        *,
        actor_name: str = "Host",
        now_monotonic: Optional[float] = None,
    ) -> AuctionPublicState:
        """Pause bidding and freeze the remaining countdown milliseconds."""
        if self.phase != "bidding":
            raise AuctionError("INVALID_PHASE", "Can only pause during active bidding.")
        if self.is_paused:
            raise AuctionError("ALREADY_PAUSED", "Auction is already paused.")
        mono = now_monotonic if now_monotonic is not None else time.monotonic()
        if self.turn_deadline_monotonic is not None:
            remaining_ms = max(0, int((self.turn_deadline_monotonic - mono) * 1000))
        else:
            remaining_ms = int(self.turn_duration_seconds * 1000)
        self.is_paused = True
        self.paused_remaining_ms = remaining_ms
        self.paused_by_name = actor_name
        self.turn_seq += 1
        self._clear_turn_timer()
        self._record_event(
            "auction_paused",
            f"Auction paused by {actor_name}.",
            round_number=self.round_index + 1,
        )
        return self.to_public_state()

    def resume_auction(
        self,
        *,
        now_monotonic: Optional[float] = None,
    ) -> AuctionPublicState:
        """Resume bidding with the preserved remaining countdown (at least 1s grace)."""
        if self.phase != "bidding":
            raise AuctionError("INVALID_PHASE", "Can only resume during active bidding.")
        if not self.is_paused:
            raise AuctionError("NOT_PAUSED", "Auction is not paused.")
        mono = now_monotonic if now_monotonic is not None else time.monotonic()
        remaining_s = max(1.0, (self.paused_remaining_ms or 0) / 1000.0)
        self.is_paused = False
        self.paused_remaining_ms = None
        self.paused_by_name = None
        self.turn_seq += 1
        self.turn_deadline_monotonic = mono + remaining_s
        self.turn_deadline_epoch_ms = _now_epoch_ms() + int(remaining_s * 1000)
        self._record_event(
            "auction_resumed",
            "Auction resumed.",
            round_number=self.round_index + 1,
        )
        return self.to_public_state()

    def _award_movie(
        self,
        *,
        winner_id: PlayerSlot,
        movie: PublicMovie,
        round_number: int,
        price: int,
        is_free: bool,
        reason: RoundSummary.__annotations__["allocation_reason"],  # type: ignore[valid-type]
    ) -> RoundSummary:
        winner = self.players[winner_id]
        if price < 0:
            raise AssertionError("Price cannot be negative")
        if price > winner.budget:
            raise AssertionError("Winner budget would go negative")
        if len(winner.movies) >= self.movies_per_player:
            raise AssertionError("Winner already owns max movies")

        winner.budget -= price
        winner.movies.append(
            _OwnedMovieRecord(
                movie=movie,
                acquisition_price=price,
                is_free=is_free,
                allocation_reason=reason,
                round_number=round_number,
            )
        )
        summary = RoundSummary(
            round_number=round_number,
            movie=movie,
            winner_id=winner_id,
            winner_name=winner.name,
            final_price=price,
            is_free=is_free,
            allocation_reason=reason,
        )
        self.completed_rounds.append(summary)
        self.last_round_result = summary
        return summary

    def _check_open_auction_completion(self) -> bool:
        """Open Auction Mode ends only when movies are exhausted, all are full, or 0 are eligible."""
        if self.round_index >= self.total_movies:
            self._finish_game()
            return True
        non_full = self._non_full_players()
        if not non_full:
            self._finish_game()
            return True
        eligible = [
            slot for slot in non_full if self.players[slot].budget >= self.opening_bid
        ]
        if not eligible:
            self._finish_game()
            return True
        return False

    def _start_open_auction_round(self, *, now_monotonic: Optional[float] = None) -> None:
        """Start an Open Auction Mode round with NO starting bidder and NO forced opening bid."""
        if self._check_open_auction_completion():
            return

        movie = self._movies[self.round_index]
        rn = self.round_index + 1
        self.passed_this_round = set()
        self.phase = "bidding"
        self.solo_offer_active = False
        self.starting_player_id = None
        self.leading_player_id = None
        self.current_turn_player_id = None
        self.current_bid = 0
        self.opening_uncontested = False
        self.turn_seq += 1
        self._set_turn_timer(now_monotonic=now_monotonic)

        year_label = f" ({movie.release_year})" if movie.release_year is not None else ""
        self._record_event(
            "round_started",
            f"Round {rn}: {movie.title}{year_label} open for bidding (min {self.opening_bid} pt).",
            round_number=rn,
            movie_title=movie.title,
        )

    def _resolve_unsold_round(
        self,
        *,
        reason: Literal["unsold_no_bids", "unsold_all_passed"],
        now_monotonic: Optional[float] = None,
        auto_advance: bool = True,
    ) -> RoundSummary:
        """Mark the current movie UNSOLD without deducting points or assigning ownership."""
        movie = self._movies[self.round_index]
        rn = self.round_index + 1
        summary = RoundSummary(
            round_number=rn,
            movie=movie,
            winner_id=None,
            winner_name=None,
            final_price=0,
            is_free=False,
            is_unsold=True,
            allocation_reason=reason,
        )
        self.completed_rounds.append(summary)
        self.unsold_movies.append(summary)
        self.last_round_result = summary
        msg = (
            f"Round {rn}: {movie.title} went UNSOLD (no bids)."
            if reason == "unsold_no_bids"
            else f"Round {rn}: {movie.title} went UNSOLD (all eligible players passed)."
        )
        self._record_event(
            "movie_unsold",
            msg,
            round_number=rn,
            movie_title=movie.title,
        )

        self.round_index += 1
        self.turn_seq += 1
        self.passed_this_round = set()
        self._clear_turn_timer()
        self.current_turn_player_id = None
        self.leading_player_id = None
        self.current_bid = 0

        if auto_advance:
            self._start_open_auction_round(now_monotonic=now_monotonic)
        else:
            if self.round_index >= self.total_movies or self._would_complete_via_auto():
                self._start_open_auction_round(now_monotonic=now_monotonic)
            else:
                self.phase = "round_transition"
        return summary

    def _check_auto_allocations(self) -> bool:
        """Branch automatic allocation strictly by auction_mode and player count."""
        if self.auction_mode == "open_auction":
            return self._check_open_auction_completion()
        if self.round_index >= self.total_movies:
            self._finish_game()
            return True

        non_full = self._non_full_players()
        if not non_full:
            self._finish_game()
            return True

        if len(self.player_order) == 2:
            # --- 2-PLAYER MODE ---
            # Case 1: Only 1 player still has empty slots -> all remaining movies go FREE to them!
            if len(non_full) == 1:
                recipient_id = non_full[0]
                while self.round_index < self.total_movies:
                    movie = self._movies[self.round_index]
                    rn = self.round_index + 1
                    self._award_movie(
                        winner_id=recipient_id,
                        movie=movie,
                        round_number=rn,
                        price=0,
                        is_free=True,
                        reason="opponent_full_free",
                    )
                    self._record_event(
                        "auto_allocated",
                        f"{self.players[recipient_id].name} received {movie.title} FREE (other player filled all {self.movies_per_player} slots).",
                        round_number=rn,
                        player_id=recipient_id,
                        amount=0,
                        movie_title=movie.title,
                    )
                    self.round_index += 1
                self._finish_game()
                return True

            # Case 2: No remaining player can afford opening bid -> fallback allocation policy
            if all(self.players[slot].budget < self.opening_bid for slot in non_full):
                remaining = self.total_movies - self.round_index
                scheduled = self._scheduled_starter_for_round(self.round_index)
                recipients = allocate_remaining_movies_fallback(
                    policy=self.fallback_policy,
                    player_order=self.player_order,
                    initial_counts={
                        slot: len(self.players[slot].movies) for slot in self.player_order
                    },
                    remaining_count=remaining,
                    max_movies_per_player=self.movies_per_player,
                    starting_slot=scheduled,
                )
                for recipient_id in recipients:
                    movie = self._movies[self.round_index]
                    rn = self.round_index + 1
                    self._award_movie(
                        winner_id=recipient_id,
                        movie=movie,
                        round_number=rn,
                        price=0,
                        is_free=True,
                        reason="fallback_free",
                    )
                    self._record_event(
                        "fallback_allocated",
                        f"{self.players[recipient_id].name} received {movie.title} FREE (no remaining player could bid).",
                        round_number=rn,
                        player_id=recipient_id,
                        amount=0,
                        movie_title=movie.title,
                    )
                    self.round_index += 1
                self._finish_game()
                return True

            return False

        # --- 3–20 PLAYER MODE ---
        eligible = [
            slot for slot in non_full if self.players[slot].budget >= self.opening_bid
        ]
        # No eligible (non-full, budget >= opening_bid) player remains: end immediately.
        # Frozen zero-budget players NEVER receive free movies or fallback allocations.
        if not eligible:
            self._finish_game()
            return True

        # Only 1 non-full player remains (all others reached 5/5 full) and they are eligible.
        if len(non_full) == 1:
            recipient_id = non_full[0]
            while (
                self.round_index < self.total_movies
                and len(self.players[recipient_id].movies) < self.movies_per_player
            ):
                movie = self._movies[self.round_index]
                rn = self.round_index + 1
                self._award_movie(
                    winner_id=recipient_id,
                    movie=movie,
                    round_number=rn,
                    price=0,
                    is_free=True,
                    reason="opponent_full_free",
                )
                self._record_event(
                    "auto_allocated",
                    f"{self.players[recipient_id].name} received {movie.title} FREE (other players filled all {self.movies_per_player} slots).",
                    round_number=rn,
                    player_id=recipient_id,
                    amount=0,
                    movie_title=movie.title,
                )
                self.round_index += 1
            self._finish_game()
            return True

        return False

    def _start_current_round(self, *, now_monotonic: Optional[float] = None) -> None:
        if self.auction_mode == "open_auction":
            self._start_open_auction_round(now_monotonic=now_monotonic)
            return
        while True:
            if self._check_auto_allocations():
                return

            movie = self._movies[self.round_index]
            rn = self.round_index + 1
            self.passed_this_round = set()

            non_full = self._non_full_players()
            non_full_set = set(non_full)
            affordable = [slot for slot in non_full if self.players[slot].budget >= self.opening_bid]
            affordable_set = set(affordable)

            scheduled = self._scheduled_starter_for_round(self.round_index)
            if scheduled in affordable_set:
                starter_id = scheduled
            else:
                starter_id = self._next_clockwise(scheduled, affordable_set)  # type: ignore[assignment]
                assert starter_id is not None

            self.starting_player_id = starter_id
            starter = self.players[starter_id]

            # 2-player-only Case 3 rule: when only ONE non-full player has >= 1 pt left, they must
            # choose TAKE (pay 1 pt) or PASS (award FREE to the zero-budget opponent).
            # In 3–20 player mode, TAKE/PASS solo offers are completely disabled.
            if len(self.player_order) == 2 and len(affordable) == 1:
                self.phase = "bidding"
                self.solo_offer_active = True
                self.current_bid = self.opening_bid
                self.leading_player_id = None
                self.current_turn_player_id = starter_id
                self.opening_uncontested = False
                self.turn_seq += 1
                self._set_turn_timer(now_monotonic=now_monotonic)
                self._record_event(
                    "round_started",
                    f"Round {rn}: {movie.title} — only {starter.name} has points left. Choose TAKE ({self.opening_bid} pt) or PASS (give FREE).",
                    round_number=rn,
                    player_id=starter_id,
                    movie_title=movie.title,
                )
                return

            # In 3–20 player mode, pre-mark frozen players and non-full players with budget < min_next (2)
            # as passed so rounds never stall waiting for players who cannot legally raise.
            min_after_open = self.opening_bid + self.min_bid_increment
            if self.is_open_bidding:
                for slot in non_full:
                    if slot != starter_id and self.players[slot].budget < min_after_open:
                        self.passed_this_round.add(slot)

            contenders = set(self._active_contenders())
            next_turn = self._next_clockwise(starter_id, contenders - {starter_id})

            # If everyone else couldn't afford min_after_open in a 3+ player game, starter wins at 1 pt!
            if next_turn is None:
                self._award_movie(
                    winner_id=starter_id,
                    movie=movie,
                    round_number=rn,
                    price=self.opening_bid,
                    is_free=False,
                    reason="uncontested_opening",
                )
                self._record_event(
                    "round_won",
                    f"{starter.name} won {movie.title} at {self.opening_bid} pt (uncontested).",
                    round_number=rn,
                    player_id=starter_id,
                    amount=self.opening_bid,
                    movie_title=movie.title,
                )
                self.round_index += 1
                self.turn_seq += 1
                continue

            # Keep non-full set referenced cleanly
            assert starter_id in non_full_set

            self.phase = "bidding"
            self.current_bid = self.opening_bid
            self.leading_player_id = starter_id
            # In open bidding (>2 players), anyone eligible can bid anytime (no fixed turn).
            self.current_turn_player_id = None if self.is_open_bidding else next_turn
            self.opening_uncontested = True
            self.turn_seq += 1
            self._set_turn_timer(now_monotonic=now_monotonic)

            year_label = f" ({movie.release_year})" if movie.release_year is not None else ""
            self._record_event(
                "round_started",
                f"Round {rn}: {movie.title}{year_label} up for auction.",
                round_number=rn,
                movie_title=movie.title,
            )
            self._record_event(
                "opening_bid",
                f"{starter.name} opened bidding at {self.opening_bid} pt.",
                round_number=rn,
                player_id=starter_id,
                amount=self.opening_bid,
                movie_title=movie.title,
            )
            return

    def _finish_game(self) -> None:
        is_two_player_classic = (
            self.auction_mode == "classic" and len(self.player_order) == 2
        )
        for slot in self.player_order:
            rec = self.players[slot]
            if is_two_player_classic:
                if len(rec.movies) != self.movies_per_player:
                    raise AssertionError(
                        f"Invariant violated for {slot}: expected {self.movies_per_player} movies, got {len(rec.movies)}"
                    )
            else:
                if len(rec.movies) > self.movies_per_player:
                    raise AssertionError(
                        f"Invariant violated for {slot}: exceeded max {self.movies_per_player} movies, got {len(rec.movies)}"
                    )
        self.phase = "completed"
        self.current_turn_player_id = None
        self.leading_player_id = None
        self.current_bid = 0
        self.solo_offer_active = False
        self.is_paused = False
        self.paused_remaining_ms = None
        self.paused_by_name = None
        self.passed_this_round = set()
        self.turn_seq += 1
        self._clear_turn_timer()

    # ------------------------------------------------------------------
    # Player actions (strict server validation)
    # ------------------------------------------------------------------

    def _validate_turn_preconditions(
        self,
        *,
        player_id: PlayerSlot,
        round_number: Optional[int],
        turn_seq: Optional[int],
        now_monotonic: Optional[float],
        action: Literal["bid", "pass"] = "bid",
    ) -> None:
        if self.phase != "bidding":
            raise AuctionError("NOT_BIDDING", f"Auction is not accepting bids (phase: {self.phase})")
        if self.is_paused:
            raise AuctionError("AUCTION_PAUSED", "Auction is currently paused.")
        if round_number is not None and round_number != self.round_index + 1:
            raise AuctionError("STALE_ROUND", "This action is for a previous round")

        if self.is_open_bidding and not self.solo_offer_active:
            if player_id not in self.players:
                raise AuctionError("INVALID_PLAYER", "Unknown player.")
            if len(self.players[player_id].movies) >= self.movies_per_player:
                raise AuctionError("PLAYER_FULL", "You have already acquired 5 movies.")
            if self._is_player_eliminated_open_auction(player_id):
                raise AuctionError(
                    "PLAYER_ELIMINATED",
                    "Your budget reached 0 before collecting 5 movies; you are eliminated from bidding.",
                )
            if self._is_player_frozen(player_id):
                raise AuctionError(
                    "PLAYER_FROZEN",
                    "Your budget reached 0 before collecting 5 movies; your collection is permanently frozen.",
                )
            if player_id in self.passed_this_round:
                raise AuctionError("ALREADY_PASSED", "You have already passed on this movie.")
            if self.leading_player_id is not None and player_id == self.leading_player_id:
                raise AuctionError(
                    "ALREADY_LEADING",
                    "You are currently the highest bidder.",
                )
        else:
            if turn_seq is not None and turn_seq != self.turn_seq:
                raise AuctionError("STALE_TURN", "Bid state has already changed")
            if self.current_turn_player_id != player_id:
                raise AuctionError("NOT_YOUR_TURN", "It is not your turn to act")

        if self.turn_deadline_monotonic is not None:
            mono = now_monotonic if now_monotonic is not None else time.monotonic()
            if mono >= self.turn_deadline_monotonic:
                secs = int(self.turn_duration_seconds)
                raise AuctionError("LATE_BID", f"Your {secs}-second timer has expired")

    def _pick_next_turn_after_bid(self, bidder_id: PlayerSlot) -> Optional[PlayerSlot]:
        min_next = self.current_bid + self.min_bid_increment
        contenders = self._active_contenders()

        # In 2-player games, keep the opponent on turn (with current_turn_can_bid=False if broke)
        # so they explicitly Pass or time out.
        if not self.is_open_bidding and len(contenders) == 2:
            other = [s for s in contenders if s != bidder_id][0]
            return other

        # In 3+ player games, automatically pass contenders who can't afford min_next
        while True:
            remaining = {s for s in self._active_contenders() if s != bidder_id}
            if not remaining:
                return None
            candidate = self._next_clockwise(bidder_id, remaining)
            if candidate is None:
                return None
            if self.players[candidate].budget < min_next:
                self.passed_this_round.add(candidate)
                continue
            return candidate

    def place_bid(
        self,
        player_id: PlayerSlot,
        amount: int,
        *,
        round_number: Optional[int] = None,
        turn_seq: Optional[int] = None,
        bid_id: Optional[str] = None,
        now_monotonic: Optional[float] = None,
        auto_advance: bool = True,
    ) -> AuctionPublicState:
        if bid_id is not None and bid_id in self._seen_bid_ids:
            raise AuctionError("DUPLICATE_BID", "This bid was already processed")

        if self.solo_offer_active:
            raise AuctionError(
                "USE_TAKE_OR_PASS",
                f"Only TAKE ({self.opening_bid} pt) or PASS is allowed when only one player has points left.",
            )

        self._validate_turn_preconditions(
            player_id=player_id,
            round_number=round_number,
            turn_seq=turn_seq,
            now_monotonic=now_monotonic,
        )

        if not isinstance(amount, int) or isinstance(amount, bool):
            raise AuctionError("INVALID_AMOUNT", "Bid amount must be a whole number")

        player = self.players[player_id]
        if len(player.movies) >= self.movies_per_player:
            raise AuctionError("PLAYER_FULL", "You have already acquired 5 movies")

        min_allowed = (
            self.opening_bid
            if (self.auction_mode == "open_auction" and self.leading_player_id is None)
            else self.current_bid + self.min_bid_increment
        )
        if amount < min_allowed:
            raise AuctionError(
                "BID_TOO_LOW",
                f"Bid must be at least {min_allowed} pts (current bid: {self.current_bid} pts)",
            )
        if amount > player.budget:
            raise AuctionError(
                "INSUFFICIENT_BUDGET",
                f"Cannot bid {amount} pts with only {player.budget} pts remaining",
            )

        if bid_id is not None:
            self._seen_bid_ids.add(bid_id)

        self.current_bid = amount
        self.leading_player_id = player_id
        self.opening_uncontested = False
        movie = self._movies[self.round_index]
        self._record_event(
            "bid",
            f"{player.name} bid {amount} pts.",
            round_number=self.round_index + 1,
            player_id=player_id,
            amount=amount,
            movie_title=movie.title,
        )

        next_turn = self._pick_next_turn_after_bid(player_id)
        if next_turn is None:
            # Nobody left can afford `amount + 1` -> bidder wins immediately!
            self._resolve_current_round(
                reason="auction_won",
                now_monotonic=now_monotonic,
                auto_advance=auto_advance,
            )
            return self.to_public_state()

        self.current_turn_player_id = None if self.is_open_bidding else next_turn
        self.turn_seq += 1
        self._set_turn_timer(now_monotonic=now_monotonic)
        return self.to_public_state()

    def _advance_after_elimination(
        self,
        *,
        eliminated_id: PlayerSlot,
        reason_if_won: RoundSummary.__annotations__["allocation_reason"],  # type: ignore[valid-type]
        now_monotonic: Optional[float],
        auto_advance: bool,
    ) -> Optional[RoundSummary]:
        self.passed_this_round.add(eliminated_id)
        assert self.leading_player_id is not None
        remaining = self._active_contenders()

        # Only the current leader remains -> award movie!
        if len(remaining) <= 1:
            return self._resolve_current_round(
                reason=reason_if_won,
                now_monotonic=now_monotonic,
                auto_advance=auto_advance,
            )

        # Pick next active contender who is NOT the current leader
        min_next = self.current_bid + self.min_bid_increment
        while True:
            pool = {s for s in self._active_contenders() if s != self.leading_player_id}
            if not pool:
                return self._resolve_current_round(
                    reason=reason_if_won,
                    now_monotonic=now_monotonic,
                    auto_advance=auto_advance,
                )
            next_turn = self._next_clockwise(eliminated_id, pool)
            if next_turn is None:
                return self._resolve_current_round(
                    reason=reason_if_won,
                    now_monotonic=now_monotonic,
                    auto_advance=auto_advance,
                )
            if self.is_open_bidding and self.players[next_turn].budget < min_next:
                self.passed_this_round.add(next_turn)
                eliminated_id = next_turn
                continue
            if self.is_open_bidding:
                # Keep the 20s going-once clock running without resetting when someone passes
                self.current_turn_player_id = None
                self.turn_seq += 1
            else:
                self.current_turn_player_id = next_turn
                self.turn_seq += 1
                self._set_turn_timer(now_monotonic=now_monotonic)
            return None

    def _finalize_solo_outcome(
        self,
        *,
        summary: RoundSummary,
        now_monotonic: Optional[float],
        auto_advance: bool,
    ) -> RoundSummary:
        self.solo_offer_active = False
        self.round_index += 1
        self.turn_seq += 1
        self.passed_this_round = set()
        self._clear_turn_timer()
        self.current_turn_player_id = None
        self.leading_player_id = None
        self.current_bid = 0

        if auto_advance:
            self._start_current_round(now_monotonic=now_monotonic)
        else:
            if self.round_index >= self.total_movies or self._would_complete_via_auto():
                self._start_current_round(now_monotonic=now_monotonic)
            else:
                self.phase = "round_transition"
        return summary

    def take_solo_offer(
        self,
        player_id: PlayerSlot,
        *,
        round_number: Optional[int] = None,
        turn_seq: Optional[int] = None,
        now_monotonic: Optional[float] = None,
        auto_advance: bool = True,
    ) -> RoundSummary:
        """Eligible solo player chooses TAKE: pays 1 pt for the current movie (2-player classic only)."""
        if (
            self.auction_mode != "classic"
            or len(self.player_order) != 2
            or not self.solo_offer_active
        ):
            raise AuctionError("NOT_SOLO_OFFER", "Solo TAKE/PASS offer is not active.")
        self._validate_turn_preconditions(
            player_id=player_id,
            round_number=round_number,
            turn_seq=turn_seq,
            now_monotonic=now_monotonic,
        )
        player = self.players[player_id]
        if player.budget < self.opening_bid:
            raise AuctionError("INSUFFICIENT_BUDGET", "Insufficient points to TAKE this movie.")

        movie = self._movies[self.round_index]
        rn = self.round_index + 1
        summary = self._award_movie(
            winner_id=player_id,
            movie=movie,
            round_number=rn,
            price=self.opening_bid,
            is_free=False,
            reason="solo_take",
        )
        self._record_event(
            "round_won",
            f"{player.name} chose TAKE and bought {movie.title} for {self.opening_bid} pt.",
            round_number=rn,
            player_id=player_id,
            amount=self.opening_bid,
            movie_title=movie.title,
        )
        return self._finalize_solo_outcome(
            summary=summary,
            now_monotonic=now_monotonic,
            auto_advance=auto_advance,
        )

    def _resolve_solo_pass(
        self,
        *,
        now_monotonic: Optional[float],
        auto_advance: bool,
        timed_out: bool = False,
    ) -> RoundSummary:
        """Solo player passed (or timed out): award movie FREE to the zero-budget opponent (2p only)."""
        if len(self.player_order) != 2:
            raise AssertionError("Solo TAKE/PASS is only allowed in 2-player games")
        solo_id = self.current_turn_player_id
        assert solo_id is not None
        solo_player = self.players[solo_id]

        # Build rotated list of zero-budget non-full players starting from scheduled starter
        n = len(self.player_order)
        scheduled = self._scheduled_starter_for_round(self.round_index)
        start_idx = self.player_order.index(scheduled)
        zero_candidates = [
            self.player_order[(start_idx + offset) % n]
            for offset in range(n)
            if self.player_order[(start_idx + offset) % n] != solo_id
            and len(self.players[self.player_order[(start_idx + offset) % n]].movies)
            < self.movies_per_player
            and self.players[self.player_order[(start_idx + offset) % n]].budget < self.opening_bid
        ]
        if not zero_candidates:
            raise AssertionError("Expected at least one zero-budget non-full player for solo pass")

        recipient_id, _ = choose_fallback_recipient(
            policy=self.fallback_policy,
            player_order=zero_candidates,
            counts={slot: len(self.players[slot].movies) for slot in zero_candidates},
            max_movies_per_player=self.movies_per_player,
            next_index=0,
        )

        movie = self._movies[self.round_index]
        rn = self.round_index + 1
        summary = self._award_movie(
            winner_id=recipient_id,
            movie=movie,
            round_number=rn,
            price=0,
            is_free=True,
            reason="solo_pass_free",
        )
        prefix = (
            f"{solo_player.name}'s timer expired"
            if timed_out
            else f"{solo_player.name} chose PASS"
        )
        self._record_event(
            "auto_allocated",
            f"{prefix} — {self.players[recipient_id].name} received {movie.title} FREE.",
            round_number=rn,
            player_id=recipient_id,
            amount=0,
            movie_title=movie.title,
        )
        return self._finalize_solo_outcome(
            summary=summary,
            now_monotonic=now_monotonic,
            auto_advance=auto_advance,
        )

    def pass_turn(
        self,
        player_id: PlayerSlot,
        *,
        round_number: Optional[int] = None,
        turn_seq: Optional[int] = None,
        now_monotonic: Optional[float] = None,
        auto_advance: bool = True,
    ) -> Optional[RoundSummary]:
        self._validate_turn_preconditions(
            player_id=player_id,
            round_number=round_number,
            turn_seq=turn_seq,
            now_monotonic=now_monotonic,
        )
        if self.solo_offer_active:
            return self._resolve_solo_pass(
                now_monotonic=now_monotonic,
                auto_advance=auto_advance,
                timed_out=False,
            )
        movie = self._movies[self.round_index]
        rn = self.round_index + 1
        self._record_event(
            "pass",
            f"{self.players[player_id].name} passed.",
            round_number=rn,
            player_id=player_id,
            movie_title=movie.title,
        )
        if self.auction_mode == "open_auction" and self.leading_player_id is None:
            self.passed_this_round.add(player_id)
            if not self._active_contenders():
                return self._resolve_unsold_round(
                    reason="unsold_all_passed",
                    now_monotonic=now_monotonic,
                    auto_advance=auto_advance,
                )
            self.turn_seq += 1
            return None
        reason: RoundSummary.__annotations__["allocation_reason"] = (  # type: ignore[valid-type]
            "uncontested_opening" if self.opening_uncontested else "opponent_passed"
        )
        return self._advance_after_elimination(
            eliminated_id=player_id,
            reason_if_won=reason,
            now_monotonic=now_monotonic,
            auto_advance=auto_advance,
        )

    def handle_timeout(
        self,
        *,
        round_number: Optional[int] = None,
        turn_seq: Optional[int] = None,
        now_monotonic: Optional[float] = None,
        force: bool = False,
        auto_advance: bool = True,
    ) -> Optional[RoundSummary]:
        if self.phase != "bidding" or self.is_paused:
            return None
        if round_number is not None and round_number != self.round_index + 1:
            return None
        if turn_seq is not None and turn_seq != self.turn_seq:
            return None

        mono = now_monotonic if now_monotonic is not None else time.monotonic()
        if not force and self.turn_deadline_monotonic is not None:
            if mono < self.turn_deadline_monotonic:
                return None

        if self.solo_offer_active:
            return self._resolve_solo_pass(
                now_monotonic=mono,
                auto_advance=auto_advance,
                timed_out=True,
            )

        if self.auction_mode == "open_auction":
            movie = self._movies[self.round_index]
            rn = self.round_index + 1
            if self.leading_player_id is None:
                self._record_event(
                    "timeout",
                    "Time expired with no bids.",
                    round_number=rn,
                    movie_title=movie.title,
                )
                return self._resolve_unsold_round(
                    reason="unsold_no_bids",
                    now_monotonic=mono,
                    auto_advance=auto_advance,
                )
            self._record_event(
                "timeout",
                "Going once, going twice — time expired.",
                round_number=rn,
                movie_title=movie.title,
            )
            return self._resolve_current_round(
                reason="auction_won",
                now_monotonic=mono,
                auto_advance=auto_advance,
            )

        timed_out_player = self.current_turn_player_id
        if self.is_open_bidding:
            # Open bidding (>2 players): 20s elapsed with no higher bid -> current leader wins!
            movie = self._movies[self.round_index]
            rn = self.round_index + 1
            self._record_event(
                "timeout",
                "Going once, going twice — time expired.",
                round_number=rn,
                movie_title=movie.title,
            )
            reason: RoundSummary.__annotations__["allocation_reason"] = (  # type: ignore[valid-type]
                "uncontested_opening" if self.opening_uncontested else "auction_won"
            )
            return self._resolve_current_round(
                reason=reason,
                now_monotonic=mono,
                auto_advance=auto_advance,
            )
        if timed_out_player is None:
            return None
        movie = self._movies[self.round_index]
        rn = self.round_index + 1
        self._record_event(
            "timeout",
            f"{self.players[timed_out_player].name}'s timer expired.",
            round_number=rn,
            player_id=timed_out_player,
            movie_title=movie.title,
        )
        reason: RoundSummary.__annotations__["allocation_reason"] = (  # type: ignore[valid-type]
            "uncontested_opening" if self.opening_uncontested else "opponent_timeout"
        )
        return self._advance_after_elimination(
            eliminated_id=timed_out_player,
            reason_if_won=reason,
            now_monotonic=mono,
            auto_advance=auto_advance,
        )

    def _resolve_current_round(
        self,
        *,
        reason: RoundSummary.__annotations__["allocation_reason"],  # type: ignore[valid-type]
        now_monotonic: Optional[float] = None,
        auto_advance: bool = True,
    ) -> RoundSummary:
        assert self.leading_player_id is not None
        movie = self._movies[self.round_index]
        rn = self.round_index + 1
        winner_id = self.leading_player_id
        final_price = self.current_bid

        summary = self._award_movie(
            winner_id=winner_id,
            movie=movie,
            round_number=rn,
            price=final_price,
            is_free=False,
            reason=reason,
        )
        self._record_event(
            "round_won",
            f"{self.players[winner_id].name} won {movie.title} for {final_price} {'pt' if final_price == 1 else 'pts'}.",
            round_number=rn,
            player_id=winner_id,
            amount=final_price,
            movie_title=movie.title,
        )

        self.round_index += 1
        self.turn_seq += 1
        self.passed_this_round = set()
        self._clear_turn_timer()
        self.current_turn_player_id = None
        self.leading_player_id = None
        self.current_bid = 0

        if auto_advance:
            self._start_current_round(now_monotonic=now_monotonic)
        else:
            if self.round_index >= self.total_movies or self._would_complete_via_auto():
                self._start_current_round(now_monotonic=now_monotonic)
            else:
                self.phase = "round_transition"

        return summary

    def _would_complete_via_auto(self) -> bool:
        if self.auction_mode == "open_auction":
            eligible = [
                slot
                for slot in self._non_full_players()
                if self.players[slot].budget >= self.opening_bid
            ]
            return len(eligible) == 0
        non_full = self._non_full_players()
        if len(non_full) <= 1:
            return True
        if len(self.player_order) == 2:
            return all(self.players[slot].budget < self.opening_bid for slot in non_full)
        eligible = [
            slot for slot in non_full if self.players[slot].budget >= self.opening_bid
        ]
        return len(eligible) <= 1

    def advance_from_transition(self, *, now_monotonic: Optional[float] = None) -> None:
        if self.phase != "round_transition":
            return
        self._start_current_round(now_monotonic=now_monotonic)

    # ------------------------------------------------------------------
    # Views (strict separation between live public state and final results)
    # ------------------------------------------------------------------

    def can_player_afford_next_bid(self, player_id: PlayerSlot) -> bool:
        if self.phase != "bidding":
            return False
        player = self.players[player_id]
        if len(player.movies) >= self.movies_per_player:
            return False
        if self.auction_mode == "open_auction" and self.leading_player_id is None:
            return player.budget >= self.opening_bid
        return player.budget >= self.current_bid + self.min_bid_increment

    def to_public_state(self) -> AuctionPublicState:
        players_public: dict[PlayerSlot, PlayerPublicState] = {}
        for slot in self.player_order:
            rec = self.players[slot]
            players_public[slot] = PlayerPublicState(
                player_id=rec.player_id,
                name=rec.name,
                hero_id=rec.hero_id,
                hero_name=rec.hero_name,
                budget=rec.budget,
                movies=[m.to_public() for m in rec.movies],
                movies_count=len(rec.movies),
                empty_slots=self.movies_per_player - len(rec.movies),
                is_full=len(rec.movies) >= self.movies_per_player,
                is_frozen=self._is_player_frozen(slot),
                is_eliminated=self._is_player_eliminated_open_auction(slot),
                passed_this_round=(slot in self.passed_this_round),
                is_host=rec.is_host,
                connected=rec.connected,
                ready=rec.ready,
            )

        current_movie: Optional[PublicMovie] = None
        if self.phase == "bidding" and self.round_index < self.total_movies:
            current_movie = self._movies[self.round_index]
        elif self.phase == "round_transition" and self.last_round_result is not None:
            current_movie = self.last_round_result.movie

        min_next_bid = (
            self.opening_bid
            if self.solo_offer_active
            or (self.auction_mode == "open_auction" and self.leading_player_id is None)
            else (
                self.current_bid + self.min_bid_increment
                if self.phase == "bidding"
                else self.opening_bid
            )
        )
        can_bid = (
            (
                self.players[self.current_turn_player_id].budget >= self.opening_bid
                if self.solo_offer_active
                else self.can_player_afford_next_bid(self.current_turn_player_id)
            )
            if self.current_turn_player_id is not None
            else (
                self.phase == "bidding"
                and any(
                    slot != self.leading_player_id
                    and slot not in self.passed_this_round
                    and self.can_player_afford_next_bid(slot)
                    for slot in self.player_order
                )
            )
        )
        display_round = (
            self.last_round_result.round_number
            if self.phase == "round_transition" and self.last_round_result is not None
            else min(self.round_index + 1, self.total_movies)
        )

        return AuctionPublicState(
            game_id=self.game_id,
            mode=self.mode,
            auction_mode=self.auction_mode,
            room_code=self.room_code,
            hero_mode=self.hero_mode,
            selected_hero_ids=list(self.selected_hero_ids),
            selected_hero_names=list(self.selected_hero_names),
            max_players=self.max_players,
            phase=self.phase,
            round_number=display_round,
            total_rounds=self.total_movies,
            initial_budget=self.initial_budget,
            movies_per_player=self.movies_per_player,
            min_bid_increment=self.min_bid_increment,
            turn_duration_seconds=self.turn_duration_seconds,
            turn_seq=self.turn_seq,
            turn_deadline_epoch_ms=(
                self.turn_deadline_epoch_ms
                if self.phase == "bidding" and not self.is_paused
                else None
            ),
            is_paused=self.is_paused,
            paused_remaining_ms=self.paused_remaining_ms if self.is_paused else None,
            paused_by_name=self.paused_by_name if self.is_paused else None,
            server_now_epoch_ms=_now_epoch_ms(),
            player_order=list(self.player_order),
            players=players_public,
            coin_toss=self.coin_toss,
            current_movie=current_movie,
            starting_player_id=self.starting_player_id,
            current_bid=self.current_bid,
            leading_player_id=self.leading_player_id,
            current_turn_player_id=self.current_turn_player_id,
            min_next_bid=min_next_bid,
            current_turn_can_bid=can_bid,
            open_bidding=self.is_open_bidding,
            solo_offer_active=self.solo_offer_active,
            active_bidders_count=len(self._active_contenders()) if self.phase == "bidding" else 0,
            last_round_result=self.last_round_result,
            history=self.history[-40:],
            completed_rounds=list(self.completed_rounds),
            unsold_movies=list(self.unsold_movies),
            pool_size=self.pool_size,
            unique_movies_selected=len(self._movies),
            results_available=self.phase == "completed",
        )

    def get_results(self) -> GameResults:
        if self.phase != "completed":
            raise AuctionError(
                "RESULTS_LOCKED",
                "Secret movie grades and scores cannot be revealed until the auction is completed.",
            )

        player_results: dict[PlayerSlot, PlayerResult] = {}
        for slot in self.player_order:
            rec = self.players[slot]
            revealed: list[RevealedMovie] = []
            total_score = 0
            total_spent = 0
            free_count = 0

            for owned in rec.movies:
                grade, score = self.catalogue.get_secret_grade(owned.movie.canonical_id)
                total_score += score
                total_spent += owned.acquisition_price
                if owned.is_free:
                    free_count += 1
                revealed.append(
                    RevealedMovie(
                        canonical_id=owned.movie.canonical_id,
                        title=owned.movie.title,
                        release_year=owned.movie.release_year,
                        hero_ids=owned.movie.hero_ids,
                        hero_names=owned.movie.hero_names,
                        grade=grade,  # type: ignore[arg-type]
                        score=score,
                        acquisition_price=owned.acquisition_price,
                        is_free=owned.is_free,
                        allocation_reason=owned.allocation_reason,
                        round_number=owned.round_number,
                    )
                )

            if self.initial_budget - total_spent != rec.budget:
                raise AssertionError("Budget accounting mismatch detected")

            player_results[slot] = PlayerResult(
                player_id=slot,
                name=rec.name,
                hero_id=rec.hero_id,
                hero_name=rec.hero_name,
                rank=1,
                movies=revealed,
                total_score=total_score,
                total_spent=total_spent,
                remaining_budget=rec.budget,
                free_movies_count=free_count,
            )

        # Rank all players descending by (total_score, remaining_budget)
        standings = sorted(
            self.player_order,
            key=lambda s: (player_results[s].total_score, player_results[s].remaining_budget),
            reverse=True,
        )
        prev_key: Optional[tuple[int, int]] = None
        current_rank = 0
        for idx, slot in enumerate(standings, start=1):
            key = (player_results[slot].total_score, player_results[slot].remaining_budget)
            if key != prev_key:
                current_rank = idx
                prev_key = key
            player_results[slot].rank = current_rank

        top_score = player_results[standings[0]].total_score
        top_score_slots = [s for s in standings if player_results[s].total_score == top_score]
        top_budget = max(player_results[s].remaining_budget for s in top_score_slots)
        winner_ids = [
            s for s in top_score_slots if player_results[s].remaining_budget == top_budget
        ]

        if len(winner_ids) == 1:
            winner_id: Optional[PlayerSlot] = winner_ids[0]
            winner_name = player_results[winner_id].name
            is_draw = False
            if len(top_score_slots) == 1:
                tie_break_reason: Literal["score", "remaining_budget", "draw"] = "score"
                if len(standings) == 2:
                    other = standings[1]
                    summary = f"{winner_name} wins with {top_score} vs {player_results[other].total_score} points!"
                else:
                    summary = f"{winner_name} wins with {top_score} points!"
            else:
                tie_break_reason = "remaining_budget"
                if len(standings) == 2:
                    other = [s for s in top_score_slots if s != winner_id][0]
                    summary = (
                        f"Scores tied at {top_score}! {winner_name} wins on unspent budget "
                        f"({top_budget} vs {player_results[other].remaining_budget} pts)."
                    )
                else:
                    summary = (
                        f"Scores tied at {top_score}! {winner_name} wins on unspent budget "
                        f"({top_budget} pts remaining)."
                    )
        else:
            winner_id = None
            is_draw = True
            tie_break_reason = "draw"
            names = [player_results[s].name for s in winner_ids]
            winner_name = " & ".join(names)
            if len(standings) == 2:
                summary = f"It's a draw! Both players scored {top_score} with {top_budget} pts left."
            else:
                summary = f"Draw! {winner_name} tied at {top_score} pts with {top_budget} pts left."

        return GameResults(
            game_id=self.game_id,
            mode=self.mode,
            auction_mode=self.auction_mode,
            room_code=self.room_code,
            hero_mode=self.hero_mode,
            selected_hero_names=list(self.selected_hero_names),
            max_possible_score=self.movies_per_player * 100,
            standings=standings,
            players=player_results,
            unsold_movies=list(self.unsold_movies),
            winner_id=winner_id,
            winner_ids=winner_ids,
            winner_name=winner_name,
            is_draw=is_draw,
            tie_break_reason=tie_break_reason,
            summary_text=summary,
        )
