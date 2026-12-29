"""Integration tests for REST endpoints, WebSocket sync, reconnect, and grade privacy."""

from __future__ import annotations

import json
import time

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch):
    # Use fast transition durations so timer/WS integration tests run quickly & deterministically
    monkeypatch.setenv("COIN_TOSS_SECONDS", "0.15")
    monkeypatch.setenv("TURN_DURATION_SECONDS", "0.6")
    monkeypatch.setenv("ROUND_TRANSITION_SECONDS", "0.15")
    get_settings.cache_clear()
    app = create_app()
    with TestClient(app) as tc:
        yield tc
    get_settings.cache_clear()


def _assert_no_grade_keys(payload: object) -> None:
    text = json.dumps(payload)
    assert '"grade"' not in text
    assert '"score"' not in text
    assert '"total_score"' not in text


def test_health_and_public_catalogue_endpoints(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["catalogue_valid"] is True
    assert health.json()["total_entries"] == 310
    assert health.json()["unique_canonical_movies"] == 303

    heroes = client.get("/api/heroes").json()
    assert len(heroes) == 16
    counts = {h["id"]: h["movie_count"] for h in heroes}
    assert counts["prabhas"] == 20
    assert counts["ram-charan"] == 15
    assert counts["vijay-deverakonda"] == 15
    assert counts["mahesh-babu"] == 20

    movies = client.get("/api/catalogue/heroes/mahesh-babu/movies")
    assert movies.status_code == 200
    assert len(movies.json()) == 20
    _assert_no_grade_keys(movies.json())


def test_local_game_flow_and_grade_protection(client: TestClient) -> None:
    create_resp = client.post(
        "/api/local/games",
        json={
            "player_1_name": "Siddu",
            "player_1_hero_id": "jr-ntr",
            "player_2_name": "Ananya",
            "player_2_hero_id": "jr-ntr",
        },
    )
    assert create_resp.status_code == 201
    state = create_resp.json()
    game_id = state["game_id"]
    assert state["phase"] == "coin_toss"
    assert state["pool_size"] == 20  # Same hero, no duplicates
    _assert_no_grade_keys(state)

    # Mismatched heroes must be rejected
    mismatch = client.post(
        "/api/local/games",
        json={
            "player_1_name": "Siddu",
            "player_1_hero_id": "jr-ntr",
            "player_2_name": "Ananya",
            "player_2_hero_id": "ram-charan",
        },
    )
    assert mismatch.status_code == 400
    assert mismatch.json()["detail"]["code"] == "HERO_MISMATCH"

    # Unauthorized early grade disclosure must be blocked
    early_results = client.get(f"/api/local/games/{game_id}/results")
    assert early_results.status_code == 403

    begin_resp = client.post(f"/api/local/games/{game_id}/begin")
    assert begin_resp.status_code == 200
    state = begin_resp.json()
    assert state["phase"] == "bidding"
    _assert_no_grade_keys(state)

    # Play until completion: after Round 9 the opening player hits 5 movies,
    # so Round 10 is automatically allocated FREE to the other player!
    rounds_played = 0
    while state["phase"] == "bidding":
        turn_player = state["current_turn_player_id"]
        assert turn_player is not None
        resp = client.post(
            f"/api/local/games/{game_id}/pass",
            json={
                "player_id": turn_player,
                "round_number": state["round_number"],
                "turn_seq": state["turn_seq"],
            },
        )
        assert resp.status_code == 200
        state = resp.json()
        rounds_played += 1
        _assert_no_grade_keys(state)

    assert rounds_played == 9
    assert state["phase"] == "completed"
    results_resp = client.get(f"/api/local/games/{game_id}/results")
    assert results_resp.status_code == 200
    res = results_resp.json()
    assert len(res["players"]["player_1"]["movies"]) == 5
    assert len(res["players"]["player_2"]["movies"]) == 5
    # Player who started Movie 1 won rounds 1,3,5,7,9 (spent 5); other won 2,4,6,8 + R10 FREE (spent 4)
    first_starter = state["coin_toss"]["starting_player_id"]
    other_slot = "player_2" if first_starter == "player_1" else "player_1"
    assert res["players"][first_starter]["remaining_budget"] == 20
    assert res["players"][first_starter]["free_movies_count"] == 0
    assert res["players"][other_slot]["remaining_budget"] == 21
    assert res["players"][other_slot]["free_movies_count"] == 1
    for slot in ("player_1", "player_2"):
        total = sum(m["score"] for m in res["players"][slot]["movies"])
        assert total == res["players"][slot]["total_score"]


def _recv_until(ws, predicate, max_msgs: int = 20):
    for _ in range(max_msgs):
        msg = ws.receive_json()
        if predicate(msg):
            return msg
    raise AssertionError("Timed out waiting for matching WebSocket message")


def test_online_websocket_sync_duplicate_prevention_and_reconnect(client: TestClient) -> None:
    # Player 1 creates room
    c1 = client.post("/api/rooms", json={"player_name": "Ravi", "hero_id": "mahesh-babu"})
    assert c1.status_code == 201
    room_code = c1.json()["room_code"]
    p1_token = c1.json()["player_token"]
    _assert_no_grade_keys(c1.json())

    # Mismatched hero join rejected; joining without hero auto-matches host hero ("mahesh-babu")
    mismatch_join = client.post(
        f"/api/rooms/{room_code}/join",
        json={"player_name": "Meera", "hero_id": "allu-arjun"},
    )
    assert mismatch_join.status_code == 400
    assert mismatch_join.json()["detail"]["code"] == "HERO_MISMATCH"

    c2 = client.post(
        f"/api/rooms/{room_code}/join",
        json={"player_name": "Meera"},
    )
    assert c2.status_code == 200
    assert c2.json()["state"]["players"]["player_2"]["hero_id"] == "mahesh-babu"
    p2_token = c2.json()["player_token"]

    # Third player CAN join now (up to 20 players max)
    c3 = client.post(
        f"/api/rooms/{room_code}/join",
        json={"player_name": "Third"},
    )
    assert c3.status_code == 200
    assert c3.json()["player_id"] == "player_3"

    # Wait: test a fresh 2-player room for the strict 2-player WS sync check,
    # and test room capacity = 20 (21st gets 409 ROOM_FULL) separately below!
    cap_resp = client.post(
        "/api/rooms",
        json={
            "player_name": "Host",
            "hero_mode": "multi",
            "selected_hero_ids": ["prabhas", "allu-arjun", "jr-ntr", "ram-charan", "mahesh-babu", "pawan-kalyan"],
        },
    )
    assert cap_resp.status_code == 201
    cap_code = cap_resp.json()["room_code"]
    for i in range(2, 21):
        jr = client.post(f"/api/rooms/{cap_code}/join", json={"player_name": f"Member {i}"})
        assert jr.status_code == 200
    overflow = client.post(f"/api/rooms/{cap_code}/join", json={"player_name": "Member 21"})
    assert overflow.status_code == 409
    assert overflow.json()["detail"]["code"] == "ROOM_FULL"

    # Re-create a dedicated 2-player room for the WebSocket sync + reconnect assertions
    c1 = client.post("/api/rooms", json={"player_name": "Ravi", "hero_id": "mahesh-babu"})
    room_code = c1.json()["room_code"]
    p1_token = c1.json()["player_token"]
    c2 = client.post(f"/api/rooms/{room_code}/join", json={"player_name": "Meera"})
    p2_token = c2.json()["player_token"]

    # Wrong token rejected on WebSocket
    with client.websocket_connect(f"/ws/rooms/{room_code}?token=bad-token") as bad_ws:
        err = bad_ws.receive_json()
        assert err["type"] == "error"
        assert err["code"] == "UNAUTHORIZED"

    with client.websocket_connect(f"/ws/rooms/{room_code}?token={p1_token}") as ws1:
        _recv_until(ws1, lambda m: m["type"] == "connected")

        with client.websocket_connect(f"/ws/rooms/{room_code}?token={p2_token}") as ws2:
            _recv_until(ws2, lambda m: m["type"] == "connected")

            # Early results blocked
            assert client.get(f"/api/rooms/{room_code}/results").status_code == 403

            # Both ready -> triggers coin_toss -> auto-starts bidding after 0.15s
            ws1.send_json({"type": "ready", "ready": True})
            ws2.send_json({"type": "ready", "ready": True})

            bidding_p1 = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update" and m["state"]["phase"] == "bidding",
            )
            bidding_p2 = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update" and m["state"]["phase"] == "bidding",
            )
            _assert_no_grade_keys(bidding_p1)
            assert bidding_p1["state"]["game_id"] == bidding_p2["state"]["game_id"]
            assert bidding_p1["state"]["round_number"] == 1

            turn_player = bidding_p1["state"]["current_turn_player_id"]
            turn_ws = ws1 if turn_player == "player_1" else ws2
            other_ws = ws2 if turn_player == "player_1" else ws1
            rn = bidding_p1["state"]["round_number"]
            seq = bidding_p1["state"]["turn_seq"]

            # Place valid bid with bid_id
            turn_ws.send_json(
                {
                    "type": "bid",
                    "amount": 3,
                    "round_number": rn,
                    "turn_seq": seq,
                    "bid_id": "unique-bid-1",
                }
            )
            after_bid_other = _recv_until(
                other_ws,
                lambda m: m["type"] == "state_update" and m["state"]["current_bid"] == 3,
            )
            assert after_bid_other["state"]["leading_player_id"] == turn_player
            _assert_no_grade_keys(after_bid_other)

            # Duplicate bid_id rejected cleanly
            turn_ws.send_json(
                {
                    "type": "bid",
                    "amount": 4,
                    "round_number": rn,
                    "turn_seq": after_bid_other["state"]["turn_seq"],
                    "bid_id": "unique-bid-1",
                }
            )
            dup_err = _recv_until(turn_ws, lambda m: m["type"] == "error")
            assert dup_err["code"] == "DUPLICATE_BID"

            # Wait for server-side timeout (0.6s) -> round_transition -> round 2 bidding!
            time.sleep(0.75)
            r2_msg = _recv_until(
                other_ws,
                lambda m: m["type"] == "state_update"
                and m["state"]["phase"] == "bidding"
                and m["state"]["round_number"] == 2,
                max_msgs=30,
            )
            assert r2_msg["state"]["players"][turn_player]["movies_count"] == 1
            assert r2_msg["state"]["players"][turn_player]["budget"] == 22

        # ws2 disconnected — verify player 2 reconnects smoothly with token
        with client.websocket_connect(f"/ws/rooms/{room_code}?token={p2_token}") as ws2_re:
            re_conn = _recv_until(ws2_re, lambda m: m["type"] == "connected")
            assert re_conn["player_id"] == "player_2"
            assert re_conn["state"]["players"]["player_2"]["connected"] is True
            assert re_conn["state"]["round_number"] >= 2


def test_online_websocket_solo_take_and_pass_sync(client: TestClient) -> None:
    c1 = client.post("/api/rooms", json={"player_name": "P1", "hero_id": "mahesh-babu"})
    rc = c1.json()["room_code"]
    t1 = c1.json()["player_token"]
    c2 = client.post(f"/api/rooms/{rc}/join", json={"player_name": "P2"})
    t2 = c2.json()["player_token"]

    with client.websocket_connect(f"/ws/rooms/{rc}?token={t1}") as ws1:
        _recv_until(ws1, lambda m: m["type"] == "connected")
        with client.websocket_connect(f"/ws/rooms/{rc}?token={t2}") as ws2:
            _recv_until(ws2, lambda m: m["type"] == "connected")
            ws1.send_json({"type": "ready", "ready": True})
            ws2.send_json({"type": "ready", "ready": True})
            bidding = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update" and m["state"]["phase"] == "bidding",
            )
            turn_p = bidding["state"]["current_turn_player_id"]
            other_p = "player_2" if turn_p == "player_1" else "player_1"
            ws_turn = ws1 if turn_p == "player_1" else ws2
            ws_other = ws2 if turn_p == "player_1" else ws1

            # Turn player goes all-in with 25 pts, other player passes -> solo_offer_active on Round 2!
            ws_turn.send_json(
                {
                    "type": "bid",
                    "amount": 25,
                    "round_number": 1,
                    "turn_seq": bidding["state"]["turn_seq"],
                    "bid_id": "all-in-1",
                }
            )
            after_25 = _recv_until(
                ws_other,
                lambda m: m["type"] == "state_update" and m["state"]["current_bid"] == 25,
            )
            ws_other.send_json(
                {
                    "type": "pass",
                    "round_number": 1,
                    "turn_seq": after_25["state"]["turn_seq"],
                }
            )
            solo_msg = _recv_until(
                ws_other,
                lambda m: m["type"] == "state_update"
                and m["state"]["phase"] == "bidding"
                and m["state"]["solo_offer_active"] is True,
                max_msgs=30,
            )
            assert solo_msg["state"]["current_turn_player_id"] == other_p

            # Solo player chooses TAKE -> pays 1 pt (budget 24, 1 movie)
            ws_other.send_json(
                {
                    "type": "take",
                    "round_number": solo_msg["state"]["round_number"],
                    "turn_seq": solo_msg["state"]["turn_seq"],
                }
            )
            solo_r3 = _recv_until(
                ws_turn,
                lambda m: m["type"] == "state_update"
                and m["state"]["phase"] == "bidding"
                and m["state"]["round_number"] == 3,
                max_msgs=30,
            )
            assert solo_r3["state"]["players"][other_p]["budget"] == 24
            assert solo_r3["state"]["players"][other_p]["movies_count"] == 1
            assert solo_r3["state"]["solo_offer_active"] is True

            # Solo player chooses PASS -> zero-budget opponent receives Round 3 movie FREE!
            ws_other.send_json(
                {
                    "type": "pass",
                    "round_number": 3,
                    "turn_seq": solo_r3["state"]["turn_seq"],
                }
            )
            solo_r4 = _recv_until(
                ws_turn,
                lambda m: m["type"] == "state_update"
                and m["state"]["phase"] == "bidding"
                and m["state"]["round_number"] == 4,
                max_msgs=30,
            )
            assert solo_r4["state"]["players"][turn_p]["movies_count"] == 2
            assert solo_r4["state"]["players"][turn_p]["movies"][1]["is_free"] is True
            assert solo_r4["state"]["players"][turn_p]["movies"][1]["allocation_reason"] == "solo_pass_free"


def test_online_websocket_three_player_freeze_no_take_pass_no_fallback(
    client: TestClient,
) -> None:
    c1 = client.post("/api/rooms", json={"player_name": "P1", "hero_id": "prabhas"})
    assert c1.status_code == 201
    rc = c1.json()["room_code"]
    tokens = {"player_1": c1.json()["player_token"]}
    for idx in (2, 3):
        jr = client.post(f"/api/rooms/{rc}/join", json={"player_name": f"P{idx}"})
        assert jr.status_code == 200
        tokens[f"player_{idx}"] = jr.json()["player_token"]

    with client.websocket_connect(f"/ws/rooms/{rc}?token={tokens['player_1']}") as ws1:
        _recv_until(ws1, lambda m: m["type"] == "connected")
        with client.websocket_connect(f"/ws/rooms/{rc}?token={tokens['player_2']}") as ws2:
            _recv_until(ws2, lambda m: m["type"] == "connected")
            with client.websocket_connect(f"/ws/rooms/{rc}?token={tokens['player_3']}") as ws3:
                _recv_until(ws3, lambda m: m["type"] == "connected")
                sockets = {"player_1": ws1, "player_2": ws2, "player_3": ws3}

                for ws in sockets.values():
                    ws.send_json({"type": "ready", "ready": True})

                r1 = _recv_until(
                    ws1,
                    lambda m: m["type"] == "state_update" and m["state"]["phase"] == "bidding",
                )
                assert r1["state"]["open_bidding"] is True
                assert r1["state"]["solo_offer_active"] is False

                leader1 = r1["state"]["leading_player_id"]
                others1 = [s for s in ("player_1", "player_2", "player_3") if s != leader1]
                freezer1, survivor = others1[0], others1[1]

                # freezer1 goes all-in 25 on Round 1 -> wins immediately (neither leader1 nor survivor can bid 26)
                sockets[freezer1].send_json(
                    {
                        "type": "bid",
                        "amount": 25,
                        "round_number": 1,
                        "turn_seq": r1["state"]["turn_seq"],
                        "bid_id": "mp-all-in-1",
                    }
                )
                r2 = _recv_until(
                    sockets[survivor],
                    lambda m: m["type"] == "state_update"
                    and m["state"]["phase"] == "bidding"
                    and m["state"]["round_number"] == 2,
                    max_msgs=40,
                )
                assert r2["state"]["solo_offer_active"] is False
                assert r2["state"]["players"][freezer1]["is_frozen"] is True
                assert r2["state"]["players"][freezer1]["movies_count"] == 1

                # Frozen player gets rejected for bid, pass, and take
                sockets[freezer1].send_json(
                    {
                        "type": "bid",
                        "amount": r2["state"]["min_next_bid"],
                        "round_number": 2,
                        "turn_seq": r2["state"]["turn_seq"],
                        "bid_id": "mp-frozen-bid",
                    }
                )
                err_bid = _recv_until(sockets[freezer1], lambda m: m["type"] == "error")
                assert err_bid["code"] == "PLAYER_FROZEN"

                sockets[freezer1].send_json(
                    {"type": "take", "round_number": 2, "turn_seq": r2["state"]["turn_seq"]}
                )
                err_take = _recv_until(sockets[freezer1], lambda m: m["type"] == "error")
                assert err_take["code"] == "NOT_SOLO_OFFER"

                sockets[freezer1].send_json(
                    {"type": "pass", "round_number": 2, "turn_seq": r2["state"]["turn_seq"]}
                )
                err_pass = _recv_until(sockets[freezer1], lambda m: m["type"] == "error")
                assert err_pass["code"] == "PLAYER_FROZEN"

                # Second remaining player (not leading R2) goes all-in 25 -> wins R2 immediately & freezes too!
                # Only 1 eligible player remains -> finishes uncontested at 1 pt each until 5/5 with NO solo/fallback!
                r2_leader = r2["state"]["leading_player_id"]
                freezer2 = survivor if r2_leader == leader1 else leader1
                final_survivor = leader1 if freezer2 == survivor else survivor
                sockets[freezer2].send_json(
                    {
                        "type": "bid",
                        "amount": 25,
                        "round_number": 2,
                        "turn_seq": r2["state"]["turn_seq"],
                        "bid_id": "mp-all-in-2",
                    }
                )
                done_msg = _recv_until(
                    sockets[final_survivor],
                    lambda m: m["type"] == "game_results",
                    max_msgs=40,
                )
                res = done_msg["results"]
                assert len(res["players"][freezer1]["movies"]) == 1
                assert res["players"][freezer1]["free_movies_count"] == 0
                assert len(res["players"][freezer2]["movies"]) == 1
                assert res["players"][freezer2]["free_movies_count"] == 0
                assert len(res["players"][final_survivor]["movies"]) == 5
                assert res["players"][final_survivor]["free_movies_count"] == 0
                assert res["players"][final_survivor]["remaining_budget"] == 20


def test_only_host_can_change_lobby_heroes(client: TestClient) -> None:
    c1 = client.post("/api/rooms", json={"player_name": "Host", "hero_id": "prabhas"})
    rc = c1.json()["room_code"]
    t1 = c1.json()["player_token"]
    c2 = client.post(f"/api/rooms/{rc}/join", json={"player_name": "Guest"})
    t2 = c2.json()["player_token"]

    with client.websocket_connect(f"/ws/rooms/{rc}?token={t1}") as ws1:
        _recv_until(ws1, lambda m: m["type"] == "connected")
        with client.websocket_connect(f"/ws/rooms/{rc}?token={t2}") as ws2:
            _recv_until(ws2, lambda m: m["type"] == "connected")

            # Non-host guest attempting to change heroes or mode MUST be rejected
            ws2.send_json(
                {
                    "type": "update_profile",
                    "hero_mode": "multi",
                    "selected_hero_ids": ["prabhas", "allu-arjun"],
                }
            )
            err = _recv_until(ws2, lambda m: m["type"] == "error")
            assert err["code"] == "HOST_ONLY"

            # Guest can still rename themselves without touching heroes
            ws2.send_json({"type": "update_profile", "name": "GuestRenamed"})
            renamed = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update"
                and m["state"]["players"]["player_2"]["name"] == "GuestRenamed",
            )
            assert renamed["state"]["selected_hero_ids"] == ["prabhas"]

            # Host CAN change heroes and mode
            ws1.send_json(
                {
                    "type": "update_profile",
                    "hero_mode": "multi",
                    "selected_hero_ids": ["prabhas", "allu-arjun"],
                }
            )
            updated = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update"
                and m["state"]["hero_mode"] == "multi",
            )
            assert updated["state"]["selected_hero_ids"] == ["prabhas", "allu-arjun"]


def test_host_remove_player_pause_resume_and_postgame_rejoin_rematch(
    client: TestClient,
) -> None:
    c1 = client.post("/api/rooms", json={"player_name": "Host", "hero_id": "prabhas"})
    rc = c1.json()["room_code"]
    t1 = c1.json()["player_token"]
    c2 = client.post(f"/api/rooms/{rc}/join", json={"player_name": "P2"})
    t2 = c2.json()["player_token"]
    c3 = client.post(f"/api/rooms/{rc}/join", json={"player_name": "P3"})
    t3 = c3.json()["player_token"]

    with client.websocket_connect(f"/ws/rooms/{rc}?token={t1}") as ws1:
        _recv_until(ws1, lambda m: m["type"] == "connected")
        with client.websocket_connect(f"/ws/rooms/{rc}?token={t2}") as ws2:
            _recv_until(ws2, lambda m: m["type"] == "connected")
            with client.websocket_connect(f"/ws/rooms/{rc}?token={t3}") as ws3:
                _recv_until(ws3, lambda m: m["type"] == "connected")

                # Non-host cannot kick
                ws2.send_json({"type": "kick_player", "player_id": "player_3"})
                err_k = _recv_until(ws2, lambda m: m["type"] == "error")
                assert err_k["code"] == "HOST_ONLY"

                # Host removes player_3 before game starts
                ws1.send_json({"type": "kick_player", "player_id": "player_3"})
                kicked = _recv_until(ws3, lambda m: m["type"] == "kicked")
                assert "removed" in kicked["message"].lower()

            after_kick = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update"
                and m["state"]["player_order"] == ["player_1", "player_2"],
            )
            assert "player_3" not in after_kick["state"]["players"]

            # Start 2-player game
            ws1.send_json({"type": "ready", "ready": True})
            ws2.send_json({"type": "ready", "ready": True})
            b1 = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update" and m["state"]["phase"] == "bidding",
            )

            # Non-host cannot pause
            ws2.send_json({"type": "pause_game"})
            err_p = _recv_until(ws2, lambda m: m["type"] == "error")
            assert err_p["code"] == "HOST_ONLY"

            # Host pauses -> timer freezes & bid rejected with AUCTION_PAUSED
            ws1.send_json({"type": "pause_game"})
            paused = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update" and m["state"]["is_paused"] is True,
            )
            assert paused["state"]["paused_by_name"] == "Host"
            assert paused["state"]["turn_deadline_epoch_ms"] is None

            ws2.send_json(
                {
                    "type": "bid",
                    "amount": 2,
                    "round_number": 1,
                    "turn_seq": paused["state"]["turn_seq"],
                    "bid_id": "paused-bid",
                }
            )
            err_b = _recv_until(ws2, lambda m: m["type"] == "error")
            assert err_b["code"] == "AUCTION_PAUSED"

            # Sleep past normal 0.6s timer -> MUST remain paused at Round 1!
            time.sleep(0.7)
            ws1.send_json({"type": "sync"})
            synced = _recv_until(ws1, lambda m: m["type"] == "state_update")
            assert synced["state"]["is_paused"] is True
            assert synced["state"]["round_number"] == 1

            # Host resumes -> timer restarts cleanly
            ws1.send_json({"type": "resume_game"})
            resumed = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update" and m["state"]["is_paused"] is False,
            )
            assert resumed["state"]["turn_deadline_epoch_ms"] is not None

            # Finish game via fast passes (or waiting for completion)
            st = resumed["state"]
            while st["phase"] != "completed":
                if st["phase"] == "bidding":
                    tp = st["current_turn_player_id"]
                    tws = ws1 if tp == "player_1" else ws2
                    tws.send_json(
                        {
                            "type": "pass",
                            "round_number": st["round_number"],
                            "turn_seq": st["turn_seq"],
                        }
                    )
                st = _recv_until(
                    ws1,
                    lambda m: m["type"] == "state_update"
                    and (
                        m["state"]["phase"] == "completed"
                        or m["state"]["turn_seq"] != st["turn_seq"]
                    ),
                    max_msgs=40,
                )["state"]

            # Post-game: host returns room to lobby AND a new player can join for rematch!
            ws1.send_json({"type": "return_to_lobby"})
            lobby_st = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update" and m["state"]["phase"] == "waiting",
                max_msgs=60,
            )
            assert lobby_st["state"]["players"]["player_1"]["ready"] is False
            assert lobby_st["state"]["players"]["player_2"]["ready"] is False

            c4 = client.post(f"/api/rooms/{rc}/join", json={"player_name": "Newcomer"})
            assert c4.status_code == 200
            assert len(c4.json()["state"]["player_order"]) == 3

            # Host starts rematch immediately with all 3 players!
            ws1.send_json({"type": "start_game"})
            rematch = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update"
                and m["state"]["phase"] in ("coin_toss", "bidding"),
            )
            assert len(rematch["state"]["player_order"]) == 3
