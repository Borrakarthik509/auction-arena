"""REST endpoints for catalogue metadata, local multiplayer, and online room setup.

No endpoint returns secret movie grades or scores before an auction completes.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, status

from app.engine.auction import AuctionError
from app.models.schemas import (
    AuctionPublicState,
    CatalogueValidationReport,
    GameResults,
    HeroInfo,
    HeroMovieEntryPublic,
    LocalBidRequest,
    LocalGameCreateRequest,
    LocalPassRequest,
    LocalTakeRequest,
    LocalTimeoutRequest,
    OnlineCreateRoomRequest,
    OnlineJoinRoomRequest,
    OnlineRoomSeatResponse,
)

router = APIRouter(prefix="/api", tags=["auction"])


def _error_status(code: str) -> int:
    if code in ("GAME_NOT_FOUND", "ROOM_NOT_FOUND"):
        return status.HTTP_404_NOT_FOUND
    if code == "RESULTS_LOCKED":
        return status.HTTP_403_FORBIDDEN
    if code in ("ROOM_FULL", "GAME_STARTED", "DUPLICATE_BID", "STALE_TURN", "STALE_ROUND"):
        return status.HTTP_409_CONFLICT
    return status.HTTP_400_BAD_REQUEST


@router.get("/health")
async def health(request: Request) -> dict[str, object]:
    report: CatalogueValidationReport = request.app.state.catalogue.validation_report
    return {
        "status": "ok",
        "catalogue_valid": report.passed,
        "total_entries": report.total_entries,
        "unique_canonical_movies": report.unique_canonical_movies,
        "active_online_rooms": len(request.app.state.room_manager.rooms),
    }


@router.get("/heroes", response_model=list[HeroInfo])
async def list_heroes(request: Request) -> list[HeroInfo]:
    return request.app.state.catalogue.list_heroes()


@router.get("/catalogue/validation", response_model=CatalogueValidationReport)
async def catalogue_validation(request: Request) -> CatalogueValidationReport:
    """Public aggregate validation report (never contains individual movie grades)."""
    return request.app.state.catalogue.validation_report


@router.get("/catalogue/heroes/{hero_id}/movies", response_model=list[HeroMovieEntryPublic])
async def hero_movies_public(hero_id: str, request: Request) -> list[HeroMovieEntryPublic]:
    catalogue = request.app.state.catalogue
    if not catalogue.has_hero(hero_id):
        raise HTTPException(status_code=404, detail={"code": "INVALID_HERO", "message": "Unknown hero"})
    return catalogue.get_hero_entries(hero_id)


# ---------------------------------------------------------------------------
# Local multiplayer session endpoints (grades stay strictly server-side)
# ---------------------------------------------------------------------------


@router.post("/local/games", response_model=AuctionPublicState, status_code=status.HTTP_201_CREATED)
async def create_local_game(
    payload: LocalGameCreateRequest,
    request: Request,
) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        if payload.players is not None and len(payload.players) > 0:
            player_specs = [
                (f"player_{idx + 1}", p.name) for idx, p in enumerate(payload.players)
            ]
            selected_heroes = list(payload.selected_hero_ids or [])
            hero_mode = payload.hero_mode
        else:
            if not payload.player_1_name or not payload.player_2_name:
                raise AuctionError("INVALID_NAME", "Player names cannot be empty")
            player_specs = [
                ("player_1", payload.player_1_name),
                ("player_2", payload.player_2_name),
            ]
            if payload.selected_hero_ids:
                selected_heroes = list(payload.selected_hero_ids)
                hero_mode = payload.hero_mode
            else:
                if not payload.player_1_hero_id or not payload.player_2_hero_id:
                    raise AuctionError("INVALID_HERO", "Select a hero for this match.")
                if payload.player_1_hero_id != payload.player_2_hero_id:
                    raise AuctionError(
                        "HERO_MISMATCH",
                        "Both players must select the same hero in Single-Hero mode.",
                    )
                selected_heroes = [payload.player_1_hero_id]
                hero_mode = "single"

        engine = await rm.create_local_game(
            player_specs=player_specs,
            hero_mode=hero_mode,
            selected_hero_ids=selected_heroes,
            auction_mode=payload.auction_mode,
        )
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc
    return engine.to_public_state()


@router.get("/local/games/{game_id}", response_model=AuctionPublicState)
async def get_local_game(game_id: str, request: Request) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc
    async with lock:
        return engine.to_public_state()


@router.post("/local/games/{game_id}/begin", response_model=AuctionPublicState)
async def begin_local_game(game_id: str, request: Request) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc
    async with lock:
        try:
            engine.start_bidding()
        except AuctionError as exc:
            raise HTTPException(
                status_code=_error_status(exc.code),
                detail={"code": exc.code, "message": exc.message},
            ) from exc
        return engine.to_public_state()


@router.post("/local/games/{game_id}/bid", response_model=AuctionPublicState)
async def local_bid(
    game_id: str,
    payload: LocalBidRequest,
    request: Request,
) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    async with lock:
        try:
            return engine.place_bid(
                payload.player_id,
                payload.amount,
                round_number=payload.round_number,
                turn_seq=payload.turn_seq,
                bid_id=payload.bid_id,
            )
        except AuctionError as exc:
            if exc.code == "LATE_BID":
                engine.handle_timeout(auto_advance=True)
            raise HTTPException(
                status_code=_error_status(exc.code),
                detail={"code": exc.code, "message": exc.message},
            ) from exc


@router.post("/local/games/{game_id}/take", response_model=AuctionPublicState)
async def local_take(
    game_id: str,
    payload: LocalTakeRequest,
    request: Request,
) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    async with lock:
        try:
            engine.take_solo_offer(
                payload.player_id,
                round_number=payload.round_number,
                turn_seq=payload.turn_seq,
                auto_advance=True,
            )
        except AuctionError as exc:
            if exc.code == "LATE_BID":
                engine.handle_timeout(auto_advance=True)
                return engine.to_public_state()
            raise HTTPException(
                status_code=_error_status(exc.code),
                detail={"code": exc.code, "message": exc.message},
            ) from exc
        return engine.to_public_state()


@router.post("/local/games/{game_id}/pass", response_model=AuctionPublicState)
async def local_pass(
    game_id: str,
    payload: LocalPassRequest,
    request: Request,
) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    async with lock:
        try:
            engine.pass_turn(
                payload.player_id,
                round_number=payload.round_number,
                turn_seq=payload.turn_seq,
                auto_advance=True,
            )
        except AuctionError as exc:
            if exc.code == "LATE_BID":
                engine.handle_timeout(auto_advance=True)
                return engine.to_public_state()
            raise HTTPException(
                status_code=_error_status(exc.code),
                detail={"code": exc.code, "message": exc.message},
            ) from exc
        return engine.to_public_state()


@router.post("/local/games/{game_id}/timeout", response_model=AuctionPublicState)
async def local_timeout(
    game_id: str,
    payload: LocalTimeoutRequest,
    request: Request,
) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    async with lock:
        engine.handle_timeout(
            round_number=payload.round_number,
            turn_seq=payload.turn_seq,
            auto_advance=True,
        )
        return engine.to_public_state()


@router.post("/local/games/{game_id}/pause", response_model=AuctionPublicState)
async def local_pause(game_id: str, request: Request) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    async with lock:
        try:
            return engine.pause_auction(actor_name="Local")
        except AuctionError as exc:
            raise HTTPException(
                status_code=_error_status(exc.code),
                detail={"code": exc.code, "message": exc.message},
            ) from exc


@router.post("/local/games/{game_id}/resume", response_model=AuctionPublicState)
async def local_resume(game_id: str, request: Request) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    async with lock:
        try:
            return engine.resume_auction()
        except AuctionError as exc:
            raise HTTPException(
                status_code=_error_status(exc.code),
                detail={"code": exc.code, "message": exc.message},
            ) from exc


@router.get("/local/games/{game_id}/results", response_model=GameResults)
async def local_results(game_id: str, request: Request) -> GameResults:
    rm = request.app.state.room_manager
    try:
        engine, lock = rm.get_local_game(game_id)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    async with lock:
        try:
            return engine.get_results()
        except AuctionError as exc:
            raise HTTPException(
                status_code=_error_status(exc.code),
                detail={"code": exc.code, "message": exc.message},
            ) from exc


# ---------------------------------------------------------------------------
# Online multiplayer room creation / join endpoints
# ---------------------------------------------------------------------------


@router.post("/rooms", response_model=OnlineRoomSeatResponse, status_code=status.HTTP_201_CREATED)
async def create_room(
    payload: OnlineCreateRoomRequest,
    request: Request,
) -> OnlineRoomSeatResponse:
    rm = request.app.state.room_manager
    try:
        room, seat = await rm.create_room(
            player_name=payload.player_name,
            hero_mode=payload.hero_mode,
            hero_id=payload.hero_id,
            selected_hero_ids=payload.selected_hero_ids,
            auction_mode=payload.auction_mode,
        )
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    state = room.to_public_state()
    return OnlineRoomSeatResponse(
        room_code=room.room_code,
        game_id=state.game_id,
        player_id=seat.player_id,
        player_token=seat.token,
        state=state,
    )


@router.post("/rooms/{room_code}/join", response_model=OnlineRoomSeatResponse)
async def join_room(
    room_code: str,
    payload: OnlineJoinRoomRequest,
    request: Request,
) -> OnlineRoomSeatResponse:
    rm = request.app.state.room_manager
    try:
        room, seat = await rm.join_room(
            room_code=room_code,
            player_name=payload.player_name,
            hero_id=payload.hero_id,
        )
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    state = room.to_public_state()
    return OnlineRoomSeatResponse(
        room_code=room.room_code,
        game_id=state.game_id,
        player_id=seat.player_id,
        player_token=seat.token,
        state=state,
    )


@router.get("/rooms/{room_code}", response_model=AuctionPublicState)
async def get_room_state(room_code: str, request: Request) -> AuctionPublicState:
    rm = request.app.state.room_manager
    try:
        room = rm.get_room(room_code)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc
    return room.to_public_state()


@router.get("/rooms/{room_code}/results", response_model=GameResults)
async def get_room_results(room_code: str, request: Request) -> GameResults:
    rm = request.app.state.room_manager
    try:
        return rm.get_room_results(room_code)
    except AuctionError as exc:
        raise HTTPException(
            status_code=_error_status(exc.code),
            detail={"code": exc.code, "message": exc.message},
        ) from exc
