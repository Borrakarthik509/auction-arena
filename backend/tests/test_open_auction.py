"""Comprehensive unit, REST, and WebSocket tests for Open Auction Mode."""

from __future__ import annotations

import json
import random

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.engine.auction import AuctionEngine, AuctionError
from app.engine.catalogue import MovieCatalogue
from app.main import create_app


@pytest.fixture
def catalogue() -> MovieCatalogue:
    return MovieCatalogue.from_directory()


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("COIN_TOSS_SECONDS", "0.15")
    monkeypatch.setenv("TURN_DURATION_SECONDS", "0.6")
    monkeypatch.setenv("OPEN_BIDDING_TIMER_SECONDS", "0.5")
    monkeypatch.setenv("ROUND_TRANSITION_SECONDS", "0.1")
    get_settings.cache_clear()
    app = create_app()
    with TestClient(app) as tc:
        yield tc
    get_settings.cache_clear()


def _make_open_engine(
    catalogue: MovieCatalogue,
    *,
    num_players: int = 3,
    hero_ids: list[str] | None = None,
    seed: int = 42,
) -> AuctionEngine:
    specs = [(f"player_{i}", f"Player {i}") for i in range(1, num_players + 1)]
    heroes = hero_ids or ["prabhas"]
    hero_mode = "multi" if len(heroes) > 1 else "single"
    engine = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs,
        hero_mode=hero_mode,  # type: ignore[arg-type]
        selected_hero_ids=heroes,
        auction_mode="open_auction",
        rng=random.Random(seed),
    )
    toss = engine.perform_coin_toss()
    assert toss is None
    return engine


def _assert_no_grade_leak(obj: object) -> None:
    text = json.dumps(obj)
    assert '"grade"' not in text
    assert '"score"' not in text
    assert '"total_score"' not in text


def _recv_until(ws, predicate, max_msgs: int = 40):
    for _ in range(max_msgs):
        msg = ws.receive_json()
        if predicate(msg):
            return msg
    raise AssertionError("Timed out waiting for matching WebSocket message")


def test_open_auction_no_starting_bidder_and_any_eligible_can_bid_first(
    catalogue: MovieCatalogue,
) -> None:
    # Works for 2 players AND 3+ players
    for count in (2, 4):
        heroes = ["prabhas"] if count == 2 else ["prabhas", "allu-arjun"]
        engine = _make_open_engine(catalogue, num_players=count, hero_ids=heroes)
        st = engine.to_public_state()
        assert st.auction_mode == "open_auction"
        assert st.phase == "bidding"
        assert st.coin_toss is None
        assert st.starting_player_id is None
        assert st.leading_player_id is None
        assert st.current_turn_player_id is None
        assert st.current_bid == 0
        assert st.min_next_bid == 1
        assert st.solo_offer_active is False
        assert st.open_bidding is True
        _assert_no_grade_leak(st.model_dump(mode="json"))

        # Last player can place the opening bid!
        last_player = f"player_{count}"
        after = engine.place_bid(last_player, 3)
        assert after.leading_player_id == last_player
        assert after.current_bid == 3
        assert after.min_next_bid == 4

        # Same player cannot outbid themselves
        with pytest.raises(AuctionError) as exc_self:
            engine.place_bid(last_player, 4)
        assert exc_self.value.code == "ALREADY_LEADING"

        # Bid too low rejected
        with pytest.raises(AuctionError) as exc_low:
            engine.place_bid("player_1", 3)
        assert exc_low.value.code == "BID_TOO_LOW"


def test_open_auction_unsold_timeout_and_all_passed_and_consecutive_unsold(
    catalogue: MovieCatalogue,
) -> None:
    engine = _make_open_engine(catalogue, num_players=3, hero_ids=["prabhas"])

    # Round 1: timeout with no bids -> UNSOLD, 0 pts deducted, no movies assigned
    s1 = engine.handle_timeout(force=True)
    assert s1 is not None
    assert s1.is_unsold is True
    assert s1.winner_id is None
    assert s1.final_price == 0
    assert s1.allocation_reason == "unsold_no_bids"

    # Round 2: all eligible players pass with no bid -> UNSOLD immediately
    assert engine.pass_turn("player_1") is None
    assert engine.pass_turn("player_2") is None
    s2 = engine.pass_turn("player_3")
    assert s2 is not None
    assert s2.is_unsold is True
    assert s2.allocation_reason == "unsold_all_passed"

    # Round 3: another consecutive timeout -> UNSOLD
    s3 = engine.handle_timeout(force=True)
    assert s3 is not None and s3.is_unsold is True

    st = engine.to_public_state()
    assert st.round_number == 4
    assert len(st.unsold_movies) == 3
    for slot in ("player_1", "player_2", "player_3"):
        assert st.players[slot].budget == 25
        assert st.players[slot].movies_count == 0


def test_open_auction_exhausts_catalogue_all_unsold_incomplete_results(
    catalogue: MovieCatalogue,
) -> None:
    engine = _make_open_engine(catalogue, num_players=3, hero_ids=["prabhas"])
    # All 20 unique Prabhas movies are auctioned (no 5 * players cap!)
    assert engine.total_movies == 20
    assert engine.pool_size == 20
    for _ in range(20):
        summary = engine.handle_timeout(force=True)
        assert summary is not None and summary.is_unsold is True

    assert engine.phase == "completed"
    res = engine.get_results()
    assert res.auction_mode == "open_auction"
    assert len(res.unsold_movies) == 20
    assert res.is_draw is True
    for slot in ("player_1", "player_2", "player_3"):
        assert len(res.players[slot].movies) == 0
        assert res.players[slot].remaining_budget == 25
        assert res.players[slot].total_score == 0
        assert res.players[slot].free_movies_count == 0


def test_open_auction_player_elimination_five_movie_cap_and_sole_eligible(
    catalogue: MovieCatalogue,
) -> None:
    engine = _make_open_engine(catalogue, num_players=3, hero_ids=["prabhas"])

    # Round 1: player_1 bids 25 (all-in), wins immediately -> eliminated (budget 0, 1/5)
    engine.place_bid("player_1", 25)
    st = engine.to_public_state()
    assert st.players["player_1"].budget == 0
    assert st.players["player_1"].movies_count == 1
    assert st.players["player_1"].is_eliminated is True
    assert st.players["player_1"].is_frozen is False
    assert st.players["player_1"].is_full is False

    # Zero-budget player cannot bid or pass or trigger TAKE/PASS
    with pytest.raises(AuctionError) as exc_elim:
        engine.place_bid("player_1", 1)
    assert exc_elim.value.code == "PLAYER_ELIMINATED"
    with pytest.raises(AuctionError) as exc_pass:
        engine.pass_turn("player_1")
    assert exc_pass.value.code == "PLAYER_ELIMINATED"
    with pytest.raises(AuctionError) as exc_take:
        engine.take_solo_offer("player_1")
    assert exc_take.value.code == "NOT_SOLO_OFFER"

    # Rounds 2..6: player_2 wins 5 movies paying 2 pts each (budget 15, 5/5 full)
    for _ in range(5):
        engine.place_bid("player_2", 2)
        engine.pass_turn("player_3")
        if engine.phase == "bidding" and engine.leading_player_id == "player_2":
            engine.handle_timeout(force=True)

    st_full = engine.to_public_state()
    assert st_full.players["player_2"].movies_count == 5
    assert st_full.players["player_2"].is_full is True
    assert st_full.players["player_2"].is_eliminated is False
    assert st_full.players["player_2"].budget == 15

    # Full player (5/5) cannot bid for a 6th movie!
    with pytest.raises(AuctionError) as exc_full:
        engine.place_bid("player_2", 1)
    assert exc_full.value.code == "PLAYER_FULL"

    # Now ONLY player_3 is eligible! Match MUST NOT end and NO free movies given!
    assert engine.phase == "bidding"
    assert st_full.starting_player_id is None
    assert st_full.leading_player_id is None
    assert st_full.current_bid == 0
    assert st_full.solo_offer_active is False

    # Sole remaining player can leave a movie UNSOLD...
    unsold = engine.pass_turn("player_3")
    assert unsold is not None and unsold.is_unsold is True
    assert engine.players["player_3"].budget == 25

    # ...and can bid normally and pay the exact price they bid (e.g., 4 pts)!
    engine.place_bid("player_3", 4)
    assert engine.players["player_3"].budget == 21
    assert len(engine.players["player_3"].movies) == 1

    # Remaining rounds go unsold -> catalogue exhausted -> completed!
    while engine.phase == "bidding":
        engine.handle_timeout(force=True)

    assert engine.phase == "completed"
    res = engine.get_results()
    assert len(res.players["player_1"].movies) == 1
    assert res.players["player_1"].remaining_budget == 0
    assert len(res.players["player_2"].movies) == 5
    assert res.players["player_2"].remaining_budget == 15
    assert len(res.players["player_3"].movies) == 1
    assert res.players["player_3"].remaining_budget == 21
    # ZERO free or automatic allocations anywhere!
    assert all(res.players[s].free_movies_count == 0 for s in res.standings)
    assert all(
        r.allocation_reason not in ("opponent_full_free", "fallback_free", "solo_take", "solo_pass_free")
        for r in engine.completed_rounds
    )
    assert len(res.unsold_movies) == 13  # All 20 Prabhas movies - (1 + 5 + 1) = 13 unsold


def test_open_auction_two_player_no_solo_offer_no_free_allocation(
    catalogue: MovieCatalogue,
) -> None:
    engine = _make_open_engine(catalogue, num_players=2, hero_ids=["prabhas"])
    # player_1 spends all 25 on R1 -> eliminated, player_2 is sole remaining eligible!
    engine.place_bid("player_1", 25)
    st = engine.to_public_state()
    assert st.phase == "bidding"
    assert st.auction_mode == "open_auction"
    assert st.solo_offer_active is False
    assert st.players["player_1"].is_eliminated is True

    # player_2 chooses to let R2 go unsold, bids 3 on R3, lets rest go unsold
    s2 = engine.handle_timeout(force=True)
    assert s2 is not None and s2.is_unsold is True
    engine.place_bid("player_2", 3)
    assert engine.players["player_2"].budget == 22
    while engine.phase == "bidding":
        engine.handle_timeout(force=True)

    assert engine.phase == "completed"
    res = engine.get_results()
    assert len(res.players["player_1"].movies) == 1
    assert len(res.players["player_2"].movies) == 1
    assert len(res.unsold_movies) == 18  # All 20 Prabhas movies - (1 + 1) = 18 unsold
    assert all(res.players[s].free_movies_count == 0 for s in res.standings)


def test_open_auction_rest_and_websocket_sync_and_reconnect(
    client: TestClient,
) -> None:
    # Local REST creation persists open_auction and skips coin toss
    loc = client.post(
        "/api/local/games",
        json={
            "players": [{"name": "A"}, {"name": "B"}],
            "hero_mode": "single",
            "selected_hero_ids": ["prabhas"],
            "auction_mode": "open_auction",
        },
    )
    assert loc.status_code == 201
    loc_state = loc.json()
    assert loc_state["auction_mode"] == "open_auction"
    assert loc_state["phase"] == "bidding"
    assert loc_state["starting_player_id"] is None
    assert loc_state["current_bid"] == 0
    _assert_no_grade_leak(loc_state)

    # Online room creation + non-host cannot change auction_mode
    c1 = client.post(
        "/api/rooms",
        json={
            "player_name": "Host",
            "hero_mode": "single",
            "selected_hero_ids": ["prabhas"],
            "auction_mode": "open_auction",
        },
    )
    assert c1.status_code == 201
    assert c1.json()["state"]["auction_mode"] == "open_auction"
    rc = c1.json()["room_code"]
    t1 = c1.json()["player_token"]
    c2 = client.post(f"/api/rooms/{rc}/join", json={"player_name": "Guest"})
    assert c2.status_code == 200
    assert c2.json()["state"]["auction_mode"] == "open_auction"
    t2 = c2.json()["player_token"]

    with client.websocket_connect(f"/ws/rooms/{rc}?token={t1}") as ws1:
        _recv_until(ws1, lambda m: m["type"] == "connected")
        with client.websocket_connect(f"/ws/rooms/{rc}?token={t2}") as ws2:
            _recv_until(ws2, lambda m: m["type"] == "connected")

            # Guest cannot switch auction_mode
            ws2.send_json({"type": "update_profile", "auction_mode": "classic"})
            err = _recv_until(ws2, lambda m: m["type"] == "error")
            assert err["code"] == "HOST_ONLY"

            # Both ready -> starts IMMEDIATELY in bidding phase with no coin toss/starter
            ws1.send_json({"type": "ready", "ready": True})
            ws2.send_json({"type": "ready", "ready": True})
            r1 = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update" and m["state"]["phase"] == "bidding",
            )
            assert r1["state"]["auction_mode"] == "open_auction"
            assert r1["state"]["starting_player_id"] is None
            assert r1["state"]["leading_player_id"] is None
            _assert_no_grade_leak(r1)

            # Both pass with no bid -> UNSOLD synchronized to both clients!
            ws1.send_json({"type": "pass", "round_number": 1, "turn_seq": r1["state"]["turn_seq"]})
            after_p1 = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update"
                and m["state"]["players"]["player_1"]["passed_this_round"] is True,
            )
            ws2.send_json(
                {"type": "pass", "round_number": 1, "turn_seq": after_p1["state"]["turn_seq"]}
            )
            unsold_1 = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update"
                and len(m["state"]["unsold_movies"]) == 1,
            )
            unsold_2 = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update"
                and len(m["state"]["unsold_movies"]) == 1,
            )
            assert unsold_1["state"]["unsold_movies"][0]["is_unsold"] is True
            assert unsold_2["state"]["unsold_movies"][0]["winner_id"] is None
            assert unsold_1["state"]["players"]["player_1"]["budget"] == 25
            assert unsold_1["state"]["players"]["player_2"]["budget"] == 25

            # Guest bids 25 on Round 2 -> wins immediately, becomes eliminated
            r2 = _recv_until(
                ws2,
                lambda m: m["type"] == "state_update"
                and m["state"]["phase"] == "bidding"
                and m["state"]["round_number"] == 2,
            )
            ws2.send_json(
                {
                    "type": "bid",
                    "amount": 25,
                    "round_number": 2,
                    "turn_seq": r2["state"]["turn_seq"],
                    "bid_id": "oa-allin-1",
                }
            )
            r3 = _recv_until(
                ws1,
                lambda m: m["type"] == "state_update"
                and m["state"]["phase"] == "bidding"
                and m["state"]["round_number"] == 3,
            )
            assert r3["state"]["players"]["player_2"]["is_eliminated"] is True
            assert r3["state"]["auction_mode"] == "open_auction"

        # Verify reconnect restores exact Open Auction Mode state including unsold_movies!
        with client.websocket_connect(f"/ws/rooms/{rc}?token={t2}") as ws2_re:
            re = _recv_until(ws2_re, lambda m: m["type"] == "connected")
            st_re = re["state"]
            assert st_re["auction_mode"] == "open_auction"
            assert st_re["players"]["player_2"]["is_eliminated"] is True
            assert len(st_re["unsold_movies"]) == 1
            assert st_re["unsold_movies"][0]["is_unsold"] is True
            assert st_re["starting_player_id"] is None
            _assert_no_grade_leak(st_re)
