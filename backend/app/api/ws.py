"""WebSocket endpoint for real-time two-player online auctions.

Protocol (JSON messages):
- Client connects to `/ws/rooms/{room_code}?token={player_token}`
- Server validates the token and immediately sends `connected` + `state_update`.
- Client -> Server message types:
    - { "type": "ready", "ready": true | false }
    - { "type": "update_profile", "name": "...", "hero_id": "..." }
    - { "type": "bid", "amount": int, "round_number": int?, "turn_seq": int?, "bid_id": str? }
    - { "type": "pass", "round_number": int?, "turn_seq": int? }
    - { "type": "ping" }
- Server -> Client message types:
    - { "type": "connected", "room_code": "...", "player_id": "...", "state": {...} }
    - { "type": "state_update", "state": {...} }
    - { "type": "game_results", "results": {...} }  # Sent ONLY when phase == "completed"
    - { "type": "error", "code": "...", "message": "..." }
    - { "type": "pong", "server_now_epoch_ms": int }
"""

from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.engine.auction import AuctionError
from app.engine.room_manager import RoomManager

ws_router = APIRouter()


@ws_router.websocket("/ws/rooms/{room_code}")
async def room_websocket(
    websocket: WebSocket,
    room_code: str,
    token: str = Query(default=""),
) -> None:
    rm: RoomManager = websocket.app.state.room_manager
    await websocket.accept()

    try:
        room = rm.get_room(room_code)
    except AuctionError as exc:
        await rm.send_error(websocket, exc.code, exc.message)
        await websocket.close(code=4404, reason=exc.code)
        return

    player_id = room.find_seat_by_token(token) if token else None
    if player_id is None:
        await rm.send_error(websocket, "UNAUTHORIZED", "Invalid or missing player reconnect token")
        await websocket.close(code=4401, reason="UNAUTHORIZED")
        return

    # Send initial ack and register connection
    await rm.attach_connection(room, player_id, websocket)
    await rm.send_json(
        websocket,
        {
            "type": "connected",
            "room_code": room.room_code,
            "player_id": player_id,
            "state": room.to_public_state().model_dump(mode="json"),
        },
    )
    if room.engine is not None and room.engine.phase == "completed":
        await rm.send_json(
            websocket,
            {
                "type": "game_results",
                "results": room.engine.get_results().model_dump(mode="json"),
            },
        )

    try:
        while True:
            raw: Any = await websocket.receive_json()
            if not isinstance(raw, dict):
                await rm.send_error(websocket, "INVALID_MESSAGE", "Message must be a JSON object")
                continue

            msg_type = raw.get("type")
            try:
                if msg_type == "ping":
                    await rm.send_json(
                        websocket,
                        {"type": "pong", "server_now_epoch_ms": int(time.time() * 1000)},
                    )
                elif msg_type == "ready":
                    await rm.set_ready(room, player_id, bool(raw.get("ready", True)))
                elif msg_type == "start_game":
                    await rm.host_start_game(room, player_id)
                elif msg_type == "pause_game":
                    await rm.pause_game(room, player_id)
                elif msg_type == "resume_game":
                    await rm.resume_game(room, player_id)
                elif msg_type == "kick_player":
                    target_id = raw.get("player_id")
                    await rm.remove_player(
                        room,
                        player_id,
                        str(target_id) if target_id is not None else None,
                    )
                elif msg_type == "return_to_lobby":
                    await rm.return_to_lobby(room, player_id)
                elif msg_type == "leave_room":
                    await rm.leave_room(room, player_id)
                    await websocket.close(code=1000, reason="LEFT")
                    return
                elif msg_type == "update_profile":
                    raw_heroes = raw.get("selected_hero_ids")
                    await rm.update_lobby_profile(
                        room,
                        player_id,
                        name=raw.get("name"),
                        hero_mode=raw.get("hero_mode"),
                        hero_id=raw.get("hero_id"),
                        selected_hero_ids=raw_heroes if isinstance(raw_heroes, list) else None,
                        auction_mode=raw.get("auction_mode"),
                    )
                elif msg_type == "bid":
                    amount = raw.get("amount")
                    if not isinstance(amount, int) or isinstance(amount, bool):
                        raise AuctionError("INVALID_AMOUNT", "Bid amount must be an integer")
                    round_number = raw.get("round_number")
                    turn_seq = raw.get("turn_seq")
                    bid_id = raw.get("bid_id")
                    await rm.handle_bid(
                        room,
                        player_id,
                        amount=amount,
                        round_number=round_number if isinstance(round_number, int) else None,
                        turn_seq=turn_seq if isinstance(turn_seq, int) else None,
                        bid_id=str(bid_id) if bid_id is not None else None,
                    )
                elif msg_type == "take":
                    round_number = raw.get("round_number")
                    turn_seq = raw.get("turn_seq")
                    await rm.handle_take(
                        room,
                        player_id,
                        round_number=round_number if isinstance(round_number, int) else None,
                        turn_seq=turn_seq if isinstance(turn_seq, int) else None,
                    )
                elif msg_type == "pass":
                    round_number = raw.get("round_number")
                    turn_seq = raw.get("turn_seq")
                    await rm.handle_pass(
                        room,
                        player_id,
                        round_number=round_number if isinstance(round_number, int) else None,
                        turn_seq=turn_seq if isinstance(turn_seq, int) else None,
                    )
                elif msg_type == "sync":
                    await rm.send_json(
                        websocket,
                        {
                            "type": "state_update",
                            "state": room.to_public_state().model_dump(mode="json"),
                        },
                    )
                else:
                    await rm.send_error(
                        websocket,
                        "UNKNOWN_MESSAGE_TYPE",
                        f"Unsupported message type: {msg_type}",
                    )
            except AuctionError as exc:
                await rm.send_error(websocket, exc.code, exc.message)
    except WebSocketDisconnect:
        pass
    finally:
        await rm.detach_connection(room, player_id, websocket)
