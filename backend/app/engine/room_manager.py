"""Online multiplayer room manager supporting 2–20 players and Single/Multi-Hero modes."""

from __future__ import annotations

import asyncio
import secrets
import time
from dataclasses import dataclass, field
from typing import Any, Optional

from fastapi import WebSocket

from app.config import Settings
from app.engine.auction import AuctionEngine, AuctionError
from app.engine.catalogue import MovieCatalogue, build_candidate_pool
from app.models.schemas import (
    AuctionMode,
    AuctionPublicState,
    GameResults,
    HeroMode,
    PlayerPublicState,
    PlayerSlot,
)

ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _now_ms() -> int:
    return int(time.time() * 1000)


@dataclass
class LobbySeat:
    player_id: PlayerSlot
    name: str
    token: str
    is_host: bool = False
    connected: bool = False
    ready: bool = False
    rematch_ready: bool = False


@dataclass
class OnlineRoom:
    room_code: str
    catalogue: MovieCatalogue
    settings: Settings
    hero_mode: HeroMode
    selected_hero_ids: list[str]
    auction_mode: AuctionMode = "classic"
    created_at: float = field(default_factory=time.monotonic)
    updated_at: float = field(default_factory=time.monotonic)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    seat_order: list[PlayerSlot] = field(default_factory=list)
    seats: dict[PlayerSlot, LobbySeat] = field(default_factory=dict)
    connections: dict[PlayerSlot, WebSocket] = field(default_factory=dict)
    engine: Optional[AuctionEngine] = None
    timer_task: Optional[asyncio.Task[None]] = None
    _timer_generation: int = 0
    _next_seat_num: int = 1

    def cancel_timer(self) -> None:
        self._timer_generation += 1
        if self.timer_task is not None and not self.timer_task.done():
            self.timer_task.cancel()
        self.timer_task = None

    def find_seat_by_token(self, token: str) -> Optional[PlayerSlot]:
        for slot in self.seat_order:
            seat = self.seats[slot]
            if secrets.compare_digest(seat.token, token):
                return slot
        return None

    def current_pool_size(self) -> int:
        return len(build_candidate_pool(self.catalogue, self.selected_hero_ids))

    def hero_display_pair(self) -> tuple[str, str]:
        if len(self.selected_hero_ids) == 1:
            hid = self.selected_hero_ids[0]
            return hid, self.catalogue.get_hero_name(hid)
        return "multi", f"Multi-Hero ({len(self.selected_hero_ids)})"

    def to_public_state(self) -> AuctionPublicState:
        if self.engine is not None:
            for slot in self.engine.player_order:
                seat = self.seats.get(slot)
                if seat is not None:
                    self.engine.players[slot].connected = seat.connected
                    self.engine.players[slot].ready = (
                        seat.rematch_ready if self.engine.phase == "completed" else seat.ready
                    )
            return self.engine.to_public_state()

        hero_id, hero_name = self.hero_display_pair()
        players_public: dict[PlayerSlot, PlayerPublicState] = {}
        for slot in self.seat_order:
            seat = self.seats[slot]
            players_public[slot] = PlayerPublicState(
                player_id=slot,
                name=seat.name,
                hero_id=hero_id,
                hero_name=hero_name,
                budget=self.settings.initial_budget,
                movies=[],
                movies_count=0,
                empty_slots=self.settings.movies_per_player,
                is_full=False,
                passed_this_round=False,
                is_host=seat.is_host,
                connected=seat.connected,
                ready=seat.ready,
            )

        selected_names = [self.catalogue.get_hero_name(hid) for hid in self.selected_hero_ids]
        pool_size = self.current_pool_size()
        needed_movies = (
            pool_size
            if self.auction_mode == "open_auction"
            else max(2, len(self.seat_order)) * self.settings.movies_per_player
        )

        return AuctionPublicState(
            game_id=f"lobby-{self.room_code}",
            mode="online",
            auction_mode=self.auction_mode,
            room_code=self.room_code,
            hero_mode=self.hero_mode,
            selected_hero_ids=list(self.selected_hero_ids),
            selected_hero_names=selected_names,
            max_players=self.settings.max_players,
            phase="waiting",
            round_number=0,
            total_rounds=needed_movies,
            initial_budget=self.settings.initial_budget,
            movies_per_player=self.settings.movies_per_player,
            min_bid_increment=self.settings.min_bid_increment,
            turn_duration_seconds=(
                self.settings.open_bidding_timer_seconds
                if self.auction_mode == "open_auction" or len(self.seat_order) > 2
                else self.settings.turn_duration_seconds
            ),
            turn_seq=0,
            turn_deadline_epoch_ms=None,
            server_now_epoch_ms=_now_ms(),
            player_order=list(self.seat_order),
            players=players_public,
            pool_size=pool_size,
            unique_movies_selected=needed_movies,
            results_available=False,
        )


class RoomManager:
    """Task-safe manager for 2–20 player online rooms and local game sessions."""

    def __init__(self, catalogue: MovieCatalogue, settings: Settings) -> None:
        self.catalogue = catalogue
        self.settings = settings
        self.rooms: dict[str, OnlineRoom] = {}
        self.local_games: dict[str, AuctionEngine] = {}
        self._local_locks: dict[str, asyncio.Lock] = {}
        self._local_created_at: dict[str, float] = {}
        self._registry_lock = asyncio.Lock()

    def _normalize_hero_selection(
        self,
        *,
        hero_mode: HeroMode,
        hero_id: Optional[str] = None,
        selected_hero_ids: Optional[list[str]] = None,
    ) -> list[str]:
        raw: list[str] = []
        if selected_hero_ids:
            raw = list(selected_hero_ids)
        elif hero_id:
            raw = [hero_id]

        dedup: list[str] = []
        for hid in raw:
            if hid and hid not in dedup:
                if not self.catalogue.has_hero(hid):
                    raise AuctionError("INVALID_HERO", f"Unknown hero '{hid}'")
                dedup.append(hid)

        if not dedup:
            raise AuctionError("INVALID_HERO", "Select at least one hero.")
        if hero_mode == "single" and len(dedup) != 1:
            raise AuctionError("HERO_MISMATCH", "Single-Hero mode requires exactly one hero.")
        if hero_mode == "multi" and len(dedup) < 2:
            raise AuctionError("NOT_ENOUGH_HEROES", "Multi-Hero mode requires at least 2 heroes.")
        return dedup

    def _generate_room_code(self) -> str:
        for _ in range(100):
            code = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(6))
            if code not in self.rooms:
                return code
        raise RuntimeError("Could not allocate unique room code")

    async def cleanup_stale(self, max_age_seconds: float = 7200.0) -> None:
        now = time.monotonic()
        stale_rooms = [
            code
            for code, room in self.rooms.items()
            if now - room.updated_at > max_age_seconds and not room.connections
        ]
        for code in stale_rooms:
            room = self.rooms.pop(code, None)
            if room is not None:
                room.cancel_timer()

        stale_local = [
            gid for gid, ts in self._local_created_at.items() if now - ts > max_age_seconds
        ]
        for gid in stale_local:
            self.local_games.pop(gid, None)
            self._local_locks.pop(gid, None)
            self._local_created_at.pop(gid, None)

    # ------------------------------------------------------------------
    # Local multiplayer session management
    # ------------------------------------------------------------------

    async def create_local_game(
        self,
        *,
        player_specs: list[tuple[PlayerSlot, str]],
        hero_mode: HeroMode,
        selected_hero_ids: list[str],
        auction_mode: AuctionMode = "classic",
    ) -> AuctionEngine:
        await self.cleanup_stale()
        clean_heroes = self._normalize_hero_selection(
            hero_mode=hero_mode,
            selected_hero_ids=selected_hero_ids,
        )
        engine = AuctionEngine(
            catalogue=self.catalogue,
            player_specs=player_specs,
            hero_mode=hero_mode,
            selected_hero_ids=clean_heroes,
            mode="local",
            auction_mode=auction_mode,
            initial_budget=self.settings.initial_budget,
            movies_per_player=self.settings.movies_per_player,
            max_players=self.settings.max_players,
            opening_bid=self.settings.opening_bid,
            min_bid_increment=self.settings.min_bid_increment,
            turn_duration_seconds=self.settings.turn_duration_seconds,
            open_bidding_timer_seconds=self.settings.open_bidding_timer_seconds,
            fallback_policy=self.settings.fallback_policy,
        )
        engine.perform_coin_toss(begin_immediately=False)
        async with self._registry_lock:
            self.local_games[engine.game_id] = engine
            self._local_locks[engine.game_id] = asyncio.Lock()
            self._local_created_at[engine.game_id] = time.monotonic()
        return engine

    def get_local_game(self, game_id: str) -> tuple[AuctionEngine, asyncio.Lock]:
        engine = self.local_games.get(game_id)
        lock = self._local_locks.get(game_id)
        if engine is None or lock is None:
            raise AuctionError("GAME_NOT_FOUND", "Local game session not found")
        self._local_created_at[game_id] = time.monotonic()
        return engine, lock

    # ------------------------------------------------------------------
    # Online room lifecycle (up to 20 players)
    # ------------------------------------------------------------------

    async def create_room(
        self,
        *,
        player_name: str,
        hero_mode: HeroMode = "single",
        hero_id: Optional[str] = None,
        selected_hero_ids: Optional[list[str]] = None,
        auction_mode: AuctionMode = "classic",
    ) -> tuple[OnlineRoom, LobbySeat]:
        await self.cleanup_stale()
        clean_name = player_name.strip()
        if not clean_name:
            raise AuctionError("INVALID_NAME", "Player name cannot be empty")
        if auction_mode not in ("classic", "open_auction"):
            raise AuctionError("INVALID_MODE", f"Unknown auction mode '{auction_mode}'")
        clean_heroes = self._normalize_hero_selection(
            hero_mode=hero_mode,
            hero_id=hero_id,
            selected_hero_ids=selected_hero_ids,
        )

        async with self._registry_lock:
            room_code = self._generate_room_code()
            room = OnlineRoom(
                room_code=room_code,
                catalogue=self.catalogue,
                settings=self.settings,
                hero_mode=hero_mode,
                selected_hero_ids=clean_heroes,
                auction_mode=auction_mode,
            )
            slot = "player_1"
            seat = LobbySeat(
                player_id=slot,
                name=clean_name,
                token=secrets.token_urlsafe(24),
                is_host=True,
                connected=False,
                ready=False,
            )
            room.seat_order.append(slot)
            room.seats[slot] = seat
            room._next_seat_num = 2
            self.rooms[room_code] = room
        return room, seat

    async def join_room(
        self,
        *,
        room_code: str,
        player_name: str,
        hero_id: Optional[str] = None,
    ) -> tuple[OnlineRoom, LobbySeat]:
        code = room_code.strip().upper()
        room = self.rooms.get(code)
        if room is None:
            raise AuctionError("ROOM_NOT_FOUND", f"Room '{code}' was not found")

        clean_name = player_name.strip()
        if not clean_name:
            raise AuctionError("INVALID_NAME", "Player name cannot be empty")

        async with room.lock:
            if room.engine is not None and room.engine.phase != "completed":
                raise AuctionError("GAME_STARTED", "This auction has already started")
            if room.engine is not None and room.engine.phase == "completed":
                room.cancel_timer()
                room.engine = None
                for s in room.seats.values():
                    s.ready = False
                    s.rematch_ready = False
            if len(room.seat_order) >= self.settings.max_players:
                raise AuctionError(
                    "ROOM_FULL",
                    f"This room is full ({self.settings.max_players}/{self.settings.max_players} players).",
                )
            if hero_id is not None and room.hero_mode == "single":
                if not self.catalogue.has_hero(hero_id):
                    raise AuctionError("INVALID_HERO", f"Unknown hero '{hero_id}'")
                if hero_id != room.selected_hero_ids[0]:
                    raise AuctionError(
                        "HERO_MISMATCH",
                        "All players must play with the room's selected hero.",
                    )

            slot = f"player_{room._next_seat_num}"
            room._next_seat_num += 1
            seat = LobbySeat(
                player_id=slot,
                name=clean_name,
                token=secrets.token_urlsafe(24),
                is_host=False,
                connected=False,
                ready=False,
            )
            room.seat_order.append(slot)
            room.seats[slot] = seat
            room.updated_at = time.monotonic()

        await self.broadcast_state(room)
        return room, seat

    def get_room(self, room_code: str) -> OnlineRoom:
        code = room_code.strip().upper()
        room = self.rooms.get(code)
        if room is None:
            raise AuctionError("ROOM_NOT_FOUND", f"Room '{code}' was not found")
        return room

    # ------------------------------------------------------------------
    # WebSocket helpers
    # ------------------------------------------------------------------

    async def send_json(self, ws: WebSocket, payload: dict[str, Any]) -> None:
        try:
            await ws.send_json(payload)
        except Exception:
            pass

    async def broadcast(self, room: OnlineRoom, payload: dict[str, Any]) -> None:
        dead_slots: list[PlayerSlot] = []
        for slot, ws in list(room.connections.items()):
            try:
                await ws.send_json(payload)
            except Exception:
                dead_slots.append(slot)
        for slot in dead_slots:
            room.connections.pop(slot, None)
            if slot in room.seats:
                room.seats[slot].connected = False

    async def broadcast_state(self, room: OnlineRoom) -> None:
        state = room.to_public_state()
        await self.broadcast(
            room,
            {
                "type": "state_update",
                "state": state.model_dump(mode="json"),
            },
        )
        if state.phase == "completed" and room.engine is not None:
            results = room.engine.get_results()
            await self.broadcast(
                room,
                {
                    "type": "game_results",
                    "results": results.model_dump(mode="json"),
                },
            )

    async def send_error(self, ws: WebSocket, code: str, message: str) -> None:
        await self.send_json(ws, {"type": "error", "code": code, "message": message})

    async def attach_connection(
        self,
        room: OnlineRoom,
        player_id: PlayerSlot,
        ws: WebSocket,
    ) -> None:
        async with room.lock:
            previous_ws = room.connections.get(player_id)
            if previous_ws is not None and previous_ws is not ws:
                try:
                    await previous_ws.close(code=1000, reason="Replaced by reconnection")
                except Exception:
                    pass
            room.connections[player_id] = ws
            room.seats[player_id].connected = True
            room.updated_at = time.monotonic()

        await self.broadcast_state(room)

    async def detach_connection(
        self,
        room: OnlineRoom,
        player_id: PlayerSlot,
        ws: WebSocket,
    ) -> None:
        changed = False
        async with room.lock:
            if room.connections.get(player_id) is ws:
                room.connections.pop(player_id, None)
                if player_id in room.seats:
                    room.seats[player_id].connected = False
                    changed = True
                room.updated_at = time.monotonic()
        if changed:
            await self.broadcast_state(room)

    # ------------------------------------------------------------------
    # Online room authoritative actions
    # ------------------------------------------------------------------

    def _launch_room_engine_locked(self, room: OnlineRoom) -> None:
        if len(room.seat_order) < self.settings.min_players:
            raise AuctionError(
                "NOT_ENOUGH_PLAYERS",
                f"Need at least {self.settings.min_players} players to start.",
            )
        specs = [(slot, room.seats[slot].name) for slot in room.seat_order]
        pool_size = room.current_pool_size()
        if room.auction_mode == "open_auction":
            if pool_size < 1:
                raise AuctionError("INSUFFICIENT_MOVIES", "Select at least one hero with movies.")
        else:
            needed_movies = len(specs) * self.settings.movies_per_player
            if pool_size <= needed_movies:
                raise AuctionError(
                    "INSUFFICIENT_MOVIES",
                    f"Selected pool has {pool_size} unique films; {len(specs)} players require "
                    f"strictly more than {needed_movies} (at least {needed_movies + 1}). "
                    f"Switch to Multi-Hero mode or add more heroes.",
                )

        for seat in room.seats.values():
            seat.ready = True
            seat.rematch_ready = False

        room.cancel_timer()
        room.engine = AuctionEngine(
            catalogue=self.catalogue,
            player_specs=specs,
            hero_mode=room.hero_mode,
            selected_hero_ids=list(room.selected_hero_ids),
            mode="online",
            auction_mode=room.auction_mode,
            room_code=room.room_code,
            initial_budget=self.settings.initial_budget,
            movies_per_player=self.settings.movies_per_player,
            max_players=self.settings.max_players,
            opening_bid=self.settings.opening_bid,
            min_bid_increment=self.settings.min_bid_increment,
            turn_duration_seconds=self.settings.turn_duration_seconds,
            open_bidding_timer_seconds=self.settings.open_bidding_timer_seconds,
            fallback_policy=self.settings.fallback_policy,
        )
        room.engine.perform_coin_toss(begin_immediately=False)
        if room.engine.phase == "bidding":
            self._schedule_turn_timeout(room)
        else:
            self._schedule_coin_toss_end(room)

    async def update_lobby_profile(
        self,
        room: OnlineRoom,
        player_id: PlayerSlot,
        *,
        name: Optional[str] = None,
        hero_mode: Optional[HeroMode] = None,
        hero_id: Optional[str] = None,
        selected_hero_ids: Optional[list[str]] = None,
        auction_mode: Optional[AuctionMode] = None,
    ) -> None:
        async with room.lock:
            if room.engine is not None:
                raise AuctionError("GAME_STARTED", "Cannot change settings after auction starts")
            seat = room.seats[player_id]
            if name is not None:
                clean = name.strip()
                if not clean or len(clean) > 32:
                    raise AuctionError("INVALID_NAME", "Name must be 1 to 32 characters")
                seat.name = clean

            updating_heroes = (
                hero_mode is not None or hero_id is not None or selected_hero_ids is not None
            )
            if auction_mode is not None:
                if not seat.is_host:
                    raise AuctionError(
                        "HOST_ONLY",
                        "Only the room host can change the auction mode.",
                    )
                if auction_mode not in ("classic", "open_auction"):
                    raise AuctionError("INVALID_MODE", f"Unknown auction mode '{auction_mode}'")
                room.auction_mode = auction_mode
                for s in room.seats.values():
                    s.ready = False
            if updating_heroes:
                if not seat.is_host:
                    raise AuctionError(
                        "HOST_ONLY",
                        "Only the room host can select or change heroes.",
                    )
                next_mode: HeroMode = hero_mode if hero_mode is not None else room.hero_mode
                next_heroes = self._normalize_hero_selection(
                    hero_mode=next_mode,
                    hero_id=hero_id,
                    selected_hero_ids=selected_hero_ids,
                )
                room.hero_mode = next_mode
                room.selected_hero_ids = next_heroes
                for s in room.seats.values():
                    s.ready = False
            else:
                seat.ready = False
            room.updated_at = time.monotonic()
        await self.broadcast_state(room)

    async def remove_player(
        self,
        room: OnlineRoom,
        actor_id: PlayerSlot,
        target_player_id: Optional[str],
    ) -> None:
        """Host removes a player before the game starts (or after completion)."""
        kicked_ws: Optional[WebSocket] = None
        async with room.lock:
            actor = room.seats.get(actor_id)
            if actor is None or not actor.is_host:
                raise AuctionError("HOST_ONLY", "Only the room host can remove players.")
            if room.engine is not None and room.engine.phase != "completed":
                raise AuctionError("GAME_STARTED", "Cannot remove players while the auction is running.")
            if not target_player_id or target_player_id not in room.seats:
                raise AuctionError("INVALID_PLAYER", "Player not found in this room.")
            if target_player_id == actor_id:
                raise AuctionError("CANNOT_REMOVE_HOST", "The host cannot remove themselves.")

            room.seat_order = [s for s in room.seat_order if s != target_player_id]
            room.seats.pop(target_player_id, None)
            kicked_ws = room.connections.pop(target_player_id, None)
            if room.engine is not None and room.engine.phase == "completed":
                room.cancel_timer()
                room.engine = None
                for s in room.seats.values():
                    s.ready = False
                    s.rematch_ready = False
            room.updated_at = time.monotonic()

        if kicked_ws is not None:
            await self.send_json(
                kicked_ws,
                {"type": "kicked", "message": "You were removed from the room by the host."},
            )
            try:
                await kicked_ws.close(code=4403, reason="KICKED")
            except Exception:
                pass
        await self.broadcast_state(room)

    async def leave_room(self, room: OnlineRoom, player_id: PlayerSlot) -> None:
        """Explicit leave (clicking Leave / Return to Home) frees seat in lobby or post-game."""
        should_broadcast = False
        async with room.lock:
            seat = room.seats.get(player_id)
            if seat is None:
                return
            room.connections.pop(player_id, None)
            if room.engine is None or room.engine.phase == "completed":
                was_host = seat.is_host
                room.seat_order = [s for s in room.seat_order if s != player_id]
                room.seats.pop(player_id, None)
                if not room.seat_order:
                    room.cancel_timer()
                    self.rooms.pop(room.room_code, None)
                    return
                if was_host:
                    room.seats[room.seat_order[0]].is_host = True
                if room.engine is not None and room.engine.phase == "completed":
                    room.cancel_timer()
                    room.engine = None
                    for s in room.seats.values():
                        s.ready = False
                        s.rematch_ready = False
                should_broadcast = True
            else:
                seat.connected = False
                should_broadcast = True
            room.updated_at = time.monotonic()
        if should_broadcast:
            await self.broadcast_state(room)

    async def return_to_lobby(self, room: OnlineRoom, player_id: PlayerSlot) -> None:
        """Host resets a finished game back to the lobby for rematch setup."""
        async with room.lock:
            seat = room.seats.get(player_id)
            if seat is None or not seat.is_host:
                raise AuctionError("HOST_ONLY", "Only the room host can return to the lobby.")
            if room.engine is not None and room.engine.phase != "completed":
                raise AuctionError("INVALID_PHASE", "Cannot return to lobby during an active auction.")
            room.cancel_timer()
            room.engine = None
            for s in room.seats.values():
                s.ready = False
                s.rematch_ready = False
            room.updated_at = time.monotonic()
        await self.broadcast_state(room)

    async def pause_game(self, room: OnlineRoom, player_id: PlayerSlot) -> None:
        """Host pauses an active bidding round and freezes the server timer."""
        async with room.lock:
            seat = room.seats.get(player_id)
            if seat is None or not seat.is_host:
                raise AuctionError("HOST_ONLY", "Only the room host can pause the auction.")
            if room.engine is None:
                raise AuctionError("NOT_STARTED", "Auction has not started yet.")
            room.engine.pause_auction(actor_name=seat.name)
            room.cancel_timer()
            room.updated_at = time.monotonic()
        await self.broadcast_state(room)

    async def resume_game(self, room: OnlineRoom, player_id: PlayerSlot) -> None:
        """Host resumes a paused bidding round with the remaining time intact."""
        async with room.lock:
            seat = room.seats.get(player_id)
            if seat is None or not seat.is_host:
                raise AuctionError("HOST_ONLY", "Only the room host can resume the auction.")
            if room.engine is None:
                raise AuctionError("NOT_STARTED", "Auction has not started yet.")
            room.engine.resume_auction()
            room.cancel_timer()
            self._schedule_turn_timeout(room)
            room.updated_at = time.monotonic()
        await self.broadcast_state(room)

    async def host_start_game(self, room: OnlineRoom, player_id: PlayerSlot) -> None:
        async with room.lock:
            seat = room.seats[player_id]
            if not seat.is_host:
                raise AuctionError("HOST_ONLY", "Only the room host can start early.")
            if room.engine is not None and room.engine.phase != "completed":
                raise AuctionError("INVALID_PHASE", "Game is already in progress")
            self._launch_room_engine_locked(room)
            room.updated_at = time.monotonic()
        await self.broadcast_state(room)

    async def set_ready(
        self,
        room: OnlineRoom,
        player_id: PlayerSlot,
        ready: bool,
    ) -> None:
        async with room.lock:
            seat = room.seats[player_id]
            room.updated_at = time.monotonic()

            if room.engine is None:
                seat.ready = bool(ready)
                if (
                    len(room.seat_order) >= self.settings.min_players
                    and all(room.seats[s].ready for s in room.seat_order)
                ):
                    self._launch_room_engine_locked(room)
            elif room.engine.phase == "completed":
                seat.rematch_ready = bool(ready)
                if (
                    len(room.seat_order) >= self.settings.min_players
                    and all(room.seats[s].rematch_ready for s in room.seat_order)
                ):
                    self._launch_room_engine_locked(room)
            else:
                raise AuctionError("INVALID_PHASE", "Game is already in progress")

        await self.broadcast_state(room)

    async def handle_bid(
        self,
        room: OnlineRoom,
        player_id: PlayerSlot,
        *,
        amount: int,
        round_number: Optional[int],
        turn_seq: Optional[int],
        bid_id: Optional[str],
    ) -> None:
        timed_out_instead = False
        async with room.lock:
            if room.engine is None:
                raise AuctionError("NOT_STARTED", "Auction has not started yet")
            try:
                room.engine.place_bid(
                    player_id,
                    amount,
                    round_number=round_number,
                    turn_seq=turn_seq,
                    bid_id=bid_id,
                    auto_advance=False,
                )
            except AuctionError as exc:
                if exc.code == "LATE_BID":
                    room.engine.handle_timeout(auto_advance=False)
                    timed_out_instead = True
                    room.cancel_timer()
                    if room.engine.phase == "round_transition":
                        self._schedule_round_transition(room)
                    elif room.engine.phase == "bidding":
                        self._schedule_turn_timeout(room)
                if not timed_out_instead:
                    raise
                await self.broadcast_state(room)
                raise

            room.updated_at = time.monotonic()
            room.cancel_timer()
            if room.engine.phase == "round_transition":
                self._schedule_round_transition(room)
            elif room.engine.phase == "bidding":
                self._schedule_turn_timeout(room)

        await self.broadcast_state(room)

    async def handle_take(
        self,
        room: OnlineRoom,
        player_id: PlayerSlot,
        *,
        round_number: Optional[int],
        turn_seq: Optional[int],
    ) -> None:
        async with room.lock:
            if room.engine is None:
                raise AuctionError("NOT_STARTED", "Auction has not started yet")
            try:
                room.engine.take_solo_offer(
                    player_id,
                    round_number=round_number,
                    turn_seq=turn_seq,
                    auto_advance=False,
                )
            except AuctionError as exc:
                if exc.code == "LATE_BID":
                    room.engine.handle_timeout(auto_advance=False)
                    room.cancel_timer()
                    if room.engine.phase == "round_transition":
                        self._schedule_round_transition(room)
                    elif room.engine.phase == "bidding":
                        self._schedule_turn_timeout(room)
                    await self.broadcast_state(room)
                    return
                raise

            room.updated_at = time.monotonic()
            room.cancel_timer()
            if room.engine.phase == "round_transition":
                self._schedule_round_transition(room)
            elif room.engine.phase == "bidding":
                self._schedule_turn_timeout(room)

        await self.broadcast_state(room)

    async def handle_pass(
        self,
        room: OnlineRoom,
        player_id: PlayerSlot,
        *,
        round_number: Optional[int],
        turn_seq: Optional[int],
    ) -> None:
        async with room.lock:
            if room.engine is None:
                raise AuctionError("NOT_STARTED", "Auction has not started yet")
            try:
                room.engine.pass_turn(
                    player_id,
                    round_number=round_number,
                    turn_seq=turn_seq,
                    auto_advance=False,
                )
            except AuctionError as exc:
                if exc.code == "LATE_BID":
                    room.engine.handle_timeout(auto_advance=False)
                    room.cancel_timer()
                    if room.engine.phase == "round_transition":
                        self._schedule_round_transition(room)
                    elif room.engine.phase == "bidding":
                        self._schedule_turn_timeout(room)
                    await self.broadcast_state(room)
                    return
                raise

            room.updated_at = time.monotonic()
            room.cancel_timer()
            if room.engine.phase == "round_transition":
                self._schedule_round_transition(room)
            elif room.engine.phase == "bidding":
                self._schedule_turn_timeout(room)

        await self.broadcast_state(room)

    # ------------------------------------------------------------------
    # Authoritative asyncio timers
    # ------------------------------------------------------------------

    def _schedule_coin_toss_end(self, room: OnlineRoom) -> None:
        room._timer_generation += 1
        gen = room._timer_generation
        delay = max(0.05, self.settings.coin_toss_seconds)

        async def _run() -> None:
            try:
                await asyncio.sleep(delay)
                async with room.lock:
                    if room._timer_generation != gen or room.engine is None:
                        return
                    if room.engine.phase != "coin_toss":
                        return
                    room.engine.start_bidding()
                    room.updated_at = time.monotonic()
                    if room.engine.phase == "bidding":
                        self._schedule_turn_timeout(room)
                await self.broadcast_state(room)
            except asyncio.CancelledError:
                return

        room.timer_task = asyncio.create_task(_run())

    def _schedule_turn_timeout(self, room: OnlineRoom) -> None:
        if room.engine is None or room.engine.phase != "bidding":
            return
        room._timer_generation += 1
        gen = room._timer_generation
        expected_round = room.engine.round_index + 1
        expected_seq = room.engine.turn_seq
        deadline_mono = room.engine.turn_deadline_monotonic
        delay = (
            max(0.0, deadline_mono - time.monotonic())
            if deadline_mono is not None
            else self.settings.turn_duration_seconds
        )

        async def _run() -> None:
            try:
                await asyncio.sleep(delay)
                async with room.lock:
                    if room._timer_generation != gen or room.engine is None:
                        return
                    before_seq = room.engine.turn_seq
                    before_round = room.engine.round_index
                    room.engine.handle_timeout(
                        round_number=expected_round,
                        turn_seq=expected_seq,
                        auto_advance=False,
                    )
                    if (
                        room.engine.turn_seq == before_seq
                        and room.engine.round_index == before_round
                    ):
                        return
                    room.updated_at = time.monotonic()
                    if room.engine.phase == "round_transition":
                        self._schedule_round_transition(room)
                    elif room.engine.phase == "bidding":
                        self._schedule_turn_timeout(room)
                await self.broadcast_state(room)
            except asyncio.CancelledError:
                return

        room.timer_task = asyncio.create_task(_run())

    def _schedule_round_transition(self, room: OnlineRoom) -> None:
        room._timer_generation += 1
        gen = room._timer_generation
        delay = max(0.05, self.settings.round_transition_seconds)

        async def _run() -> None:
            try:
                await asyncio.sleep(delay)
                async with room.lock:
                    if room._timer_generation != gen or room.engine is None:
                        return
                    if room.engine.phase != "round_transition":
                        return
                    room.engine.advance_from_transition()
                    room.updated_at = time.monotonic()
                    if room.engine.phase == "bidding":
                        self._schedule_turn_timeout(room)
                await self.broadcast_state(room)
            except asyncio.CancelledError:
                return

        room.timer_task = asyncio.create_task(_run())

    def get_room_results(self, room_code: str) -> GameResults:
        room = self.get_room(room_code)
        if room.engine is None:
            raise AuctionError("RESULTS_LOCKED", "Auction has not started yet")
        return room.engine.get_results()

    def shutdown(self) -> None:
        for room in self.rooms.values():
            room.cancel_timer()
