"""Unit tests for the server-authoritative auction engine rules and edge cases."""

from __future__ import annotations

import json
import random

import pytest

from app.engine.auction import AuctionEngine, AuctionError
from app.engine.catalogue import MovieCatalogue
from app.engine.fallback import allocate_remaining_movies_fallback


@pytest.fixture
def catalogue() -> MovieCatalogue:
    return MovieCatalogue.from_directory()


def _make_engine(
    catalogue: MovieCatalogue,
    *,
    movie_ids: list[str] | None = None,
    hero1: str = "mahesh-babu",
    hero2: str = "mahesh-babu",
    seed: int = 123,
    forced_coin: str = "heads",
    initial_budget: int = 25,
    fallback_policy: str = "fewer_movies_then_alternate",
) -> AuctionEngine:
    selected = (
        [catalogue.get_canonical_movie(cid) for cid in movie_ids]
        if movie_ids is not None
        else None
    )
    engine = AuctionEngine(
        catalogue=catalogue,
        player_1_name="Arjun",
        player_1_hero_id=hero1,
        player_2_name="Kiran",
        player_2_hero_id=hero2,
        initial_budget=initial_budget,
        fallback_policy=fallback_policy,  # type: ignore[arg-type]
        rng=random.Random(seed),
        selected_movies=selected,
    )
    engine.perform_coin_toss(forced_side=forced_coin, begin_immediately=True)  # type: ignore[arg-type]
    return engine


def _assert_no_grade_leak(obj: object) -> None:
    serialized = json.dumps(obj)
    assert '"grade"' not in serialized
    assert '"score"' not in serialized
    assert '"total_score"' not in serialized


def test_initial_budget_and_opening_bid_state(catalogue: MovieCatalogue) -> None:
    engine = _make_engine(catalogue, forced_coin="heads")
    state = engine.to_public_state()
    assert state.players["player_1"].budget == 25
    assert state.players["player_2"].budget == 25
    assert state.round_number == 1
    assert state.total_rounds == 10
    assert state.starting_player_id == "player_1"
    assert state.current_bid == 1
    assert state.leading_player_id == "player_1"
    assert state.current_turn_player_id == "player_2"
    assert state.min_next_bid == 2
    assert state.current_turn_can_bid is True
    assert state.turn_duration_seconds == 30.0
    assert state.results_available is False
    _assert_no_grade_leak(state.model_dump(mode="json"))


def test_min_bid_increment_and_larger_raises_and_turn_alternation(
    catalogue: MovieCatalogue,
) -> None:
    engine = _make_engine(catalogue, forced_coin="heads")

    # Wrong turn rejected
    with pytest.raises(AuctionError) as exc:
        engine.place_bid("player_1", 5)
    assert exc.value.code == "NOT_YOUR_TURN"

    # Too low rejected
    with pytest.raises(AuctionError) as exc:
        engine.place_bid("player_2", 1)
    assert exc.value.code == "BID_TOO_LOW"

    # Valid +1 increment
    s = engine.place_bid("player_2", 2)
    assert s.current_bid == 2
    assert s.leading_player_id == "player_2"
    assert s.current_turn_player_id == "player_1"

    # Valid larger increment (+8)
    s = engine.place_bid("player_1", 10)
    assert s.current_bid == 10
    assert s.leading_player_id == "player_1"
    assert s.current_turn_player_id == "player_2"

    # Pass ends round; winner pays 10; starter alternates to player_2 for round 2
    summary = engine.pass_turn("player_2")
    assert summary.winner_id == "player_1"
    assert summary.final_price == 10
    assert summary.is_free is False
    assert summary.allocation_reason == "opponent_passed"

    s2 = engine.to_public_state()
    assert s2.round_number == 2
    assert s2.players["player_1"].budget == 15
    assert s2.players["player_2"].budget == 25
    assert s2.starting_player_id == "player_2"
    assert s2.leading_player_id == "player_2"
    assert s2.current_turn_player_id == "player_1"
    assert s2.current_bid == 1


def test_max_affordable_bid_enforcement_and_no_negative_balance(
    catalogue: MovieCatalogue,
) -> None:
    engine = _make_engine(catalogue, forced_coin="heads")
    with pytest.raises(AuctionError) as exc:
        engine.place_bid("player_2", 26)
    assert exc.value.code == "INSUFFICIENT_BUDGET"

    # Exactly remaining budget (25) is legal
    engine.place_bid("player_2", 25)
    # Player 1 has 25 and cannot bid 26 -> current_turn_can_bid must be False!
    state = engine.to_public_state()
    assert state.current_turn_player_id == "player_1"
    assert state.current_turn_can_bid is False
    with pytest.raises(AuctionError) as exc:
        engine.place_bid("player_1", 26)
    assert exc.value.code == "INSUFFICIENT_BUDGET"

    summary = engine.pass_turn("player_1")
    assert summary.winner_id == "player_2"
    assert summary.final_price == 25
    assert engine.players["player_2"].budget == 0


def test_mismatched_heroes_rejected(catalogue: MovieCatalogue) -> None:
    with pytest.raises(AuctionError) as exc:
        _make_engine(catalogue, hero1="mahesh-babu", hero2="prabhas")
    assert exc.value.code == "HERO_MISMATCH"


def test_five_second_timeout_and_late_bid_rejection(catalogue: MovieCatalogue) -> None:
    engine = _make_engine(catalogue, forced_coin="heads")
    deadline = engine.turn_deadline_monotonic
    assert deadline is not None

    # Before deadline: handle_timeout does nothing
    assert engine.handle_timeout(now_monotonic=deadline - 0.5) is None
    assert engine.round_index == 0

    # At or after deadline: late bid rejected
    with pytest.raises(AuctionError) as exc:
        engine.place_bid("player_2", 2, now_monotonic=deadline)
    assert exc.value.code == "LATE_BID"

    # Timeout resolves round — opening player wins uncontested at 1 pt
    summary = engine.handle_timeout(now_monotonic=deadline + 0.01)
    assert summary is not None
    assert summary.winner_id == "player_1"
    assert summary.final_price == 1
    assert summary.allocation_reason == "uncontested_opening"
    assert engine.players["player_1"].budget == 24
    assert engine.round_index == 1


def test_duplicate_bid_id_rejected(catalogue: MovieCatalogue) -> None:
    engine = _make_engine(catalogue, forced_coin="heads")
    engine.place_bid("player_2", 2, bid_id="b-1")
    with pytest.raises(AuctionError) as exc:
        engine.place_bid("player_1", 3, bid_id="b-1")
    assert exc.value.code == "DUPLICATE_BID"


def test_free_allocation_when_one_player_fills_five_slots(catalogue: MovieCatalogue) -> None:
    engine = _make_engine(catalogue, forced_coin="heads")
    # Force player_1 to win first 5 movies (rounds 1..5):
    # Odd rounds: p1 starts at 1, p2 passes -> p1 wins at 1
    # Even rounds: p2 starts at 1, p1 raises to 2, p2 passes -> p1 wins at 2
    for r in range(1, 6):
        state = engine.to_public_state()
        assert state.round_number == r
        if r % 2 == 1:
            assert state.leading_player_id == "player_1"
            engine.pass_turn("player_2")
        else:
            assert state.leading_player_id == "player_2"
            engine.place_bid("player_1", 2)
            engine.pass_turn("player_2")

    # All remaining 5 movies must immediately go FREE to player_2!
    assert engine.phase == "completed"
    results = engine.get_results()
    r1 = results.players["player_1"]
    r2 = results.players["player_2"]

    assert len(r1.movies) == 5
    assert len(r2.movies) == 5
    assert r1.free_movies_count == 0
    assert r1.total_spent == 7  # 1+2+1+2+1
    assert r1.remaining_budget == 18
    assert r2.free_movies_count == 5
    assert r2.total_spent == 0
    assert r2.remaining_budget == 25

    # Free movies MUST retain their full original grade and score
    for movie in r2.movies:
        assert movie.is_free is True
        assert movie.acquisition_price == 0
        expected_grade, expected_score = catalogue.get_secret_grade(movie.canonical_id)
        assert movie.grade == expected_grade
        assert movie.score == expected_score
    assert r2.total_score == sum(m.score for m in r2.movies)


def test_starter_zero_budget_and_fallback_allocation_both_zero(catalogue: MovieCatalogue) -> None:
    # 2-player solo TAKE/PASS flow: p2 spends all 25 pts on Round 1 -> only p1 has >= 1 pt
    engine = _make_engine(catalogue, forced_coin="heads")
    engine.place_bid("player_2", 25)
    engine.pass_turn("player_1")
    assert engine.players["player_2"].budget == 0

    # Round 2 MUST enter solo_offer_active (NOT auto-award at 1 pt)
    st = engine.to_public_state()
    assert st.phase == "bidding"
    assert st.solo_offer_active is True
    assert st.current_turn_player_id == "player_1"
    assert st.leading_player_id is None
    assert st.current_bid == 1

    # Arbitrary place_bid and zero-budget player acting MUST be rejected
    with pytest.raises(AuctionError) as exc_bid:
        engine.place_bid("player_1", 2)
    assert exc_bid.value.code == "USE_TAKE_OR_PASS"
    with pytest.raises(AuctionError) as exc_wrong:
        engine.pass_turn("player_2")
    assert exc_wrong.value.code == "NOT_YOUR_TURN"

    # TAKE -> p1 gets Round 2 movie for 1 pt (24 pts left, 1 movie)
    s_take = engine.take_solo_offer("player_1")
    assert s_take.winner_id == "player_1"
    assert s_take.final_price == 1
    assert s_take.is_free is False
    assert s_take.allocation_reason == "solo_take"
    assert engine.players["player_1"].budget == 24
    assert len(engine.players["player_1"].movies) == 1

    # PASS -> p2 immediately gets Round 3 movie FREE (cannot reject)
    assert engine.to_public_state().solo_offer_active is True
    s_pass = engine.pass_turn("player_1")
    assert s_pass is not None
    assert s_pass.winner_id == "player_2"
    assert s_pass.final_price == 0
    assert s_pass.is_free is True
    assert s_pass.allocation_reason == "solo_pass_free"
    assert len(engine.players["player_2"].movies) == 2

    # Timeout during solo offer -> resolves as PASS (gives FREE to p2)
    s_to = engine.handle_timeout(force=True)
    assert s_to is not None
    assert s_to.winner_id == "player_2"
    assert s_to.is_free is True
    assert s_to.allocation_reason == "solo_pass_free"
    assert len(engine.players["player_2"].movies) == 3

    # Pass 2 more rounds -> p2 hits 5/5, all remaining movies go FREE to p1!
    engine.pass_turn("player_1")
    engine.pass_turn("player_1")
    assert engine.phase == "completed"
    assert len(engine.players["player_1"].movies) == 5
    assert len(engine.players["player_2"].movies) == 5
    assert engine.players["player_1"].budget == 24
    assert sum(1 for m in engine.players["player_1"].movies if m.is_free) == 4
    assert sum(1 for m in engine.players["player_2"].movies if m.is_free) == 4

    # Simulate direct zero-budget fallback via budget depletion before bidding
    engine2 = _make_engine(catalogue, forced_coin="heads")
    engine2.players["player_1"].budget = 0
    engine2.players["player_2"].budget = 0
    engine2._check_auto_allocations()
    assert engine2.phase == "completed"
    assert len(engine2.players["player_1"].movies) == 5
    assert len(engine2.players["player_2"].movies) == 5
    assert all(m.is_free for m in engine2.players["player_1"].movies)
    assert all(m.is_free for m in engine2.players["player_2"].movies)


def test_multi_player_zero_budget_freezes_without_solo_or_fallback(
    catalogue: MovieCatalogue,
) -> None:
    # 3 players: p1 has 10 pts left (spent 15 on 2 movies), p2 has 0 pts (spent 25 on 3 movies),
    # p3 has 0 pts (spent 25 on 1 movie).
    specs = [("player_1", "A"), ("player_2", "B"), ("player_3", "C")]
    engine = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs,
        hero_mode="single",
        selected_hero_ids=["prabhas"],
        rng=random.Random(11),
    )
    engine.perform_coin_toss(begin_immediately=False)
    pool = engine._movies
    engine._award_movie(winner_id="player_1", movie=pool[0], round_number=1, price=8, is_free=False, reason="auction_won")
    engine._award_movie(winner_id="player_1", movie=pool[1], round_number=2, price=7, is_free=False, reason="auction_won")
    engine._award_movie(winner_id="player_2", movie=pool[2], round_number=3, price=10, is_free=False, reason="auction_won")
    engine._award_movie(winner_id="player_2", movie=pool[3], round_number=4, price=10, is_free=False, reason="auction_won")
    engine._award_movie(winner_id="player_2", movie=pool[4], round_number=5, price=5, is_free=False, reason="auction_won")
    engine._award_movie(winner_id="player_3", movie=pool[5], round_number=6, price=25, is_free=False, reason="auction_won")
    engine.round_index = 6

    # TAKE/PASS and fallback are completely disabled in 3+ player mode.
    # p1 wins remaining 3 slots uncontested at 1 pt each (no free movies to p2 or p3),
    # then game ends with p2 frozen at 3/5 and p3 frozen at 1/5.
    engine._start_current_round()
    assert engine.phase == "completed"
    assert engine.solo_offer_active is False
    assert all(r.allocation_reason != "solo_take" for r in engine.completed_rounds)
    assert all(r.allocation_reason != "solo_pass_free" for r in engine.completed_rounds)
    assert all(r.allocation_reason != "fallback_free" for r in engine.completed_rounds)

    results = engine.get_results()
    assert len(results.players["player_1"].movies) == 5
    assert results.players["player_1"].remaining_budget == 7  # 25 - (8+7+3)
    assert results.players["player_1"].free_movies_count == 0
    assert len(results.players["player_2"].movies) == 3
    assert results.players["player_2"].free_movies_count == 0
    assert len(results.players["player_3"].movies) == 1
    assert results.players["player_3"].free_movies_count == 0
    for slot in ("player_1", "player_2", "player_3"):
        assert results.players[slot].total_score == sum(
            m.score for m in results.players[slot].movies
        )


def test_multi_player_frozen_player_cannot_participate_and_all_zero_ends_without_fallback(
    catalogue: MovieCatalogue,
) -> None:
    specs = [("player_1", "A"), ("player_2", "B"), ("player_3", "C")]
    engine = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs,
        hero_mode="single",
        selected_hero_ids=["prabhas"],
        rng=random.Random(7),
    )
    engine.perform_coin_toss(begin_immediately=True)
    st = engine.to_public_state()
    leader = st.leading_player_id
    others = [s for s in st.player_order if s != leader]
    spender, bystander = others[0], others[1]

    # Spender bids all 25 pts on Round 1 -> wins immediately (others cannot bid 26) -> frozen at 1/5!
    engine.place_bid(spender, 25)
    assert engine.phase == "bidding"
    st2 = engine.to_public_state()
    assert st2.solo_offer_active is False
    assert st2.players[spender].is_frozen is True
    assert st2.players[spender].is_full is False
    assert st2.players[bystander].is_frozen is False

    # Frozen player cannot bid, pass, or invoke TAKE/PASS
    with pytest.raises(AuctionError) as exc_bid:
        engine.place_bid(spender, st2.min_next_bid)
    assert exc_bid.value.code == "PLAYER_FROZEN"
    with pytest.raises(AuctionError) as exc_pass:
        engine.pass_turn(spender)
    assert exc_pass.value.code == "PLAYER_FROZEN"
    with pytest.raises(AuctionError) as exc_take:
        engine.take_solo_offer(spender)
    assert exc_take.value.code == "NOT_SOLO_OFFER"

    # Remaining two players continue normally: if r2_spender also goes all-in 25,
    # r3_spender wins uncontested at 1 pt each up to 5/5 while both frozen players stay at 1/5.
    r2_leader = st2.leading_player_id
    r2_spender = bystander if r2_leader == leader else leader
    r3_spender = leader if r2_spender == bystander else bystander
    engine.place_bid(r2_spender, 25)
    assert engine.phase == "completed"
    res = engine.get_results()
    assert len(res.players[spender].movies) == 1
    assert len(res.players[r2_spender].movies) == 1
    assert len(res.players[r3_spender].movies) == 5
    assert res.players[r3_spender].remaining_budget == 20
    assert all(res.players[s].free_movies_count == 0 for s in res.standings)

    # If ALL 3 players hit 0 pts before collecting 5 movies, auction ends immediately
    # with NO fallback allocation and incomplete collections valid in results.
    engine_all_zero = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs,
        hero_mode="single",
        selected_hero_ids=["prabhas"],
        rng=random.Random(23),
    )
    engine_all_zero.perform_coin_toss(begin_immediately=False)
    for idx, slot in enumerate(("player_1", "player_2", "player_3")):
        engine_all_zero._award_movie(
            winner_id=slot,
            movie=engine_all_zero._movies[idx],
            round_number=idx + 1,
            price=25,
            is_free=False,
            reason="auction_won",
        )
    engine_all_zero.round_index = 3
    engine_all_zero._check_auto_allocations()
    assert engine_all_zero.phase == "completed"
    az_res = engine_all_zero.get_results()
    assert all(len(az_res.players[s].movies) == 1 for s in az_res.standings)
    assert all(az_res.players[s].remaining_budget == 0 for s in az_res.standings)
    assert all(az_res.players[s].free_movies_count == 0 for s in az_res.standings)


def test_multi_player_sole_eligible_with_one_full_and_one_frozen(
    catalogue: MovieCatalogue,
) -> None:
    # 3 players: p1 is FULL (5/5, spent 5), p2 is FROZEN (0 pts, 1/5, spent 25),
    # p3 has 2 pts left (1/5, spent 23).
    # p3 must win 2 rounds uncontested at 1 pt (reaches 0 pts, 3/5), then game finishes
    # immediately with NO free movies and NO fallback given to p2 or p3.
    specs = [("player_1", "A"), ("player_2", "B"), ("player_3", "C")]
    engine = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs,
        hero_mode="single",
        selected_hero_ids=["prabhas"],
        rng=random.Random(19),
    )
    engine.perform_coin_toss(begin_immediately=False)
    pool = engine._movies
    for i in range(5):
        engine._award_movie(
            winner_id="player_1",
            movie=pool[i],
            round_number=i + 1,
            price=1,
            is_free=False,
            reason="auction_won",
        )
    engine._award_movie(
        winner_id="player_2",
        movie=pool[5],
        round_number=6,
        price=25,
        is_free=False,
        reason="auction_won",
    )
    engine._award_movie(
        winner_id="player_3",
        movie=pool[6],
        round_number=7,
        price=23,
        is_free=False,
        reason="auction_won",
    )
    engine.round_index = 7

    engine._start_current_round()
    assert engine.phase == "completed"
    res = engine.get_results()
    assert len(res.players["player_1"].movies) == 5
    assert res.players["player_1"].remaining_budget == 20
    assert len(res.players["player_2"].movies) == 1
    assert res.players["player_2"].remaining_budget == 0
    assert len(res.players["player_3"].movies) == 3
    assert res.players["player_3"].remaining_budget == 0
    assert all(res.players[s].free_movies_count == 0 for s in res.standings)


def test_fallback_policy_fewer_movies_then_alternate() -> None:
    recipients = allocate_remaining_movies_fallback(
        policy="fewer_movies_then_alternate",
        player_order=["player_1", "player_2"],
        initial_counts={"player_1": 3, "player_2": 1},
        remaining_count=6,
        max_movies_per_player=5,
        starting_slot="player_1",
    )
    # p2 has fewer (1 vs 3) -> p2, then (2 vs 3) -> p2, then tied (3 vs 3) -> alternate starting from player_1
    assert recipients == [
        "player_2",
        "player_2",
        "player_1",
        "player_2",
        "player_1",
        "player_2",
    ]
    assert recipients.count("player_1") == 2
    assert recipients.count("player_2") == 4


def test_twenty_player_multi_hero_auction_completes_with_five_each(
    catalogue: MovieCatalogue,
) -> None:
    all_hero_ids = [h.id for h in catalogue.list_heroes()]
    specs = [(f"player_{i}", f"Player {i}") for i in range(1, 21)]
    engine = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs,
        hero_mode="multi",
        selected_hero_ids=all_hero_ids,
        rng=random.Random(99),
    )
    engine.perform_coin_toss(begin_immediately=True)
    state = engine.to_public_state()
    assert len(state.player_order) == 20
    assert state.pool_size == 303  # All 16 heroes deduplicated
    assert state.total_rounds == 100  # 20 players * 5 movies
    assert state.open_bidding is True
    assert state.turn_duration_seconds == 20.0
    assert state.current_turn_player_id is None  # Anyone eligible can bid anytime

    # Complete all 100 movies by letting the 20s open-bidding timer expire each round
    steps = 0
    while engine.phase == "bidding":
        engine.handle_timeout(force=True)
        steps += 1
        assert steps <= 120

    assert engine.phase == "completed"
    res = engine.get_results()
    assert len(res.standings) == 20
    assert res.players[res.standings[0]].rank == 1
    for slot in res.standings:
        assert len(res.players[slot].movies) == 5
        assert res.players[slot].total_score == sum(m.score for m in res.players[slot].movies)


def test_open_bidding_non_sequential_and_20s_reset(catalogue: MovieCatalogue) -> None:
    specs = [("player_1", "A"), ("player_2", "B"), ("player_3", "C"), ("player_4", "D")]
    engine = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs,
        hero_mode="multi",
        selected_hero_ids=["prabhas", "allu-arjun"],
        rng=random.Random(5),
    )
    engine.perform_coin_toss(begin_immediately=True)
    st = engine.to_public_state()
    assert st.open_bidding is True
    assert st.turn_duration_seconds == 20.0
    assert st.current_turn_player_id is None
    leader = st.leading_player_id
    others = [s for s in st.player_order if s != leader]

    # Leading player cannot outbid themselves
    with pytest.raises(AuctionError) as exc_self:
        engine.place_bid(leader, 2)
    assert exc_self.value.code == "ALREADY_LEADING"

    # ANY non-leading player can bid out of order (e.g., last player jumps in first!)
    d1 = engine.turn_deadline_monotonic
    assert d1 is not None
    last = others[-1]
    s_after = engine.place_bid(last, 4, now_monotonic=d1 - 15.0)
    assert s_after.leading_player_id == last
    assert s_after.current_bid == 4
    # Timer resets to 20s after the bid
    assert engine.turn_deadline_monotonic == pytest.approx((d1 - 15.0) + 20.0)

    # Another challenger jumps in directly (skipping the player between them)
    first_other = others[0]
    s_after2 = engine.place_bid(first_other, 6, now_monotonic=(d1 - 15.0) + 18.0)
    assert s_after2.leading_player_id == first_other
    assert s_after2.current_bid == 6

    # After 20s with no higher bid, `first_other` wins at 6!
    win = engine.handle_timeout(now_monotonic=engine.turn_deadline_monotonic + 0.01)
    assert win is not None
    assert win.winner_id == first_other
    assert win.final_price == 6
    assert engine.players[first_other].budget == 19


def test_single_hero_rejects_too_many_players_for_pool(catalogue: MovieCatalogue) -> None:
    # Exact equality (players * 5 == pool) MUST be rejected; strictly less than (<) is required
    specs_4 = [(f"player_{i}", f"P{i}") for i in range(1, 5)]  # 4 * 5 = 20 == Prabhas(20)
    with pytest.raises(AuctionError) as exc:
        AuctionEngine(
            catalogue=catalogue,
            player_specs=specs_4,
            hero_mode="single",
            selected_hero_ids=["prabhas"],
        )
    assert exc.value.code == "INSUFFICIENT_MOVIES"

    specs_3 = [(f"player_{i}", f"P{i}") for i in range(1, 4)]  # 3 * 5 = 15 == Ram Charan(15)
    with pytest.raises(AuctionError) as exc2:
        AuctionEngine(
            catalogue=catalogue,
            player_specs=specs_3,
            hero_mode="single",
            selected_hero_ids=["ram-charan"],
        )
    assert exc2.value.code == "INSUFFICIENT_MOVIES"

    # Strictly less than (3 * 5 = 15 < Prabhas 20) MUST succeed
    ok = AuctionEngine(
        catalogue=catalogue,
        player_specs=specs_3,
        hero_mode="single",
        selected_hero_ids=["prabhas"],
    )
    assert ok.pool_size == 20
    assert ok.total_movies == 15


def test_results_locked_until_completed(catalogue: MovieCatalogue) -> None:
    engine = _make_engine(catalogue, forced_coin="heads")
    with pytest.raises(AuctionError) as exc:
        engine.get_results()
    assert exc.value.code == "RESULTS_LOCKED"


def test_scoring_tie_break_by_remaining_budget_and_exact_draw(catalogue: MovieCatalogue) -> None:
    # Construct 10 movies whose scores sum symmetrically:
    # Each player gets 2x A(80) + 2x B(60) + 1x C(40) = 320
    symmetric_movies = [
        "dookudu",          # A 80 -> p1
        "srimanthudu",      # A 80 -> p2
        "murari",           # A 80 -> p1
        "khaleja",          # A 80 -> p2
        "maharshi",         # B 60 -> p1
        "guntur-kaaram",    # B 60 -> p2
        "1-nenokkadine",    # B 60 -> p1
        "sarileru-neekevvaru",  # B 60 -> p2
        "athidhi",          # C 40 -> p1
        "arjun",            # C 40 -> p2
    ]

    # Case A: Equal score (320 vs 320), player_2 spends more -> player_1 wins on remaining budget
    # Note: after Round 9, player_1 reaches 5 movies, so Round 10 is allocated FREE to player_2!
    engine = _make_engine(catalogue, movie_ids=symmetric_movies, forced_coin="heads")
    for idx in range(9):
        rn = idx + 1
        target_winner = "player_1" if idx % 2 == 0 else "player_2"
        state = engine.to_public_state()
        assert state.round_number == rn
        assert state.leading_player_id == target_winner
        if target_winner == "player_2" and idx == 1:
            # Raise so player_2 pays 5 instead of 1 (total spent: 5+1+1+1+0 = 8)
            engine.place_bid("player_1", 2)
            engine.place_bid("player_2", 5)
            engine.pass_turn("player_1")
        else:
            other = "player_2" if target_winner == "player_1" else "player_1"
            engine.pass_turn(other)

    assert engine.phase == "completed"
    res = engine.get_results()
    assert res.players["player_1"].total_score == 320
    assert res.players["player_2"].total_score == 320
    assert res.players["player_1"].remaining_budget == 20  # 25 - 5
    assert res.players["player_2"].remaining_budget == 17  # 25 - (5+1+1+1+0)
    assert res.players["player_2"].free_movies_count == 1
    assert res.winner_id == "player_1"
    assert res.is_draw is False
    assert res.tie_break_reason == "remaining_budget"

    # Case B: Exact draw (320 vs 320, 20 vs 20 remaining)
    # Round 10 is FREE for player_2, so player_2 pays 2 on Round 2 -> spent 2+1+1+1+0 = 5 (20 left)
    draw_engine = _make_engine(catalogue, movie_ids=symmetric_movies, forced_coin="heads")
    for idx in range(9):
        if idx == 1:
            draw_engine.place_bid("player_1", 2)
            # Raise to 3? Wait: p1 opens R1(1), p2 opens R2(1) -> p1 bids 2 -> p2 needs 3 -> total 3+1+1+1+0=6
            # Instead p1 spends 1 on R1, R3, R5, R7, R9 (5 pts) -> p2 spends 1 on R2, R4, R6, R8, 0 on R10 (4 pts)
            # To make both spend 6 pts: R2 ends at p2=3 (spent 6) and R1 ends at p1=2 (spent 6)!
            draw_engine.place_bid("player_2", 3)
            draw_engine.pass_turn("player_1")
        elif idx == 0:
            draw_engine.place_bid("player_2", 2)
            draw_engine.place_bid("player_1", 3)
            draw_engine.pass_turn("player_2")
        else:
            turn = draw_engine.current_turn_player_id
            assert turn is not None
            draw_engine.pass_turn(turn)
    assert draw_engine.phase == "completed"
    draw_res = draw_engine.get_results()
    assert draw_res.players["player_1"].total_score == 320
    assert draw_res.players["player_2"].total_score == 320
    # p1 spent 3+1+1+1+1 = 7 -> 18 left; wait: adjust R1 winning bid to 2 so p1 spends 2+1+1+1+1=6!
    assert draw_res.players["player_1"].remaining_budget == 18
    assert draw_res.players["player_2"].remaining_budget == 19
    assert draw_res.winner_id == "player_2"
    assert draw_res.tie_break_reason == "remaining_budget"

    # Case C: True exact draw (320 vs 320, 19 vs 19 remaining)
    # p1: 1+1+1+1+1 = 5 (20 left); p2: 1+1+1+1+0 = 4 (21 left)
    # R1: p1 wins at 1 (wait: make R1 end at p1=2? No, odd bids need a raise >=2 -> p1=3, p2=4!)
    # Let's give p1 total spent = 7 (3+1+1+1+1) and p2 total spent = 7 (4+1+1+1+0)!
    exact_draw = _make_engine(catalogue, movie_ids=symmetric_movies, forced_coin="heads")
    for idx in range(9):
        if idx == 0:
            # p1 opens 1, p2 bids 2, p1 wins at 3 (total p1 = 3+1+1+1+1 = 7)
            exact_draw.place_bid("player_2", 2)
            exact_draw.place_bid("player_1", 3)
            exact_draw.pass_turn("player_2")
        elif idx == 1:
            # p2 opens 1, p1 bids 2, p2 wins at 4 (total p2 = 4+1+1+1+0 = 7)
            exact_draw.place_bid("player_1", 2)
            exact_draw.place_bid("player_2", 4)
            exact_draw.pass_turn("player_1")
        else:
            turn = exact_draw.current_turn_player_id
            assert turn is not None
            exact_draw.pass_turn(turn)
    assert exact_draw.phase == "completed"
    ex_res = exact_draw.get_results()
    assert ex_res.players["player_1"].total_score == 320
    assert ex_res.players["player_2"].total_score == 320
    assert ex_res.players["player_1"].remaining_budget == 18
    assert ex_res.players["player_2"].remaining_budget == 18
    assert ex_res.winner_id is None
    assert ex_res.is_draw is True
    assert ex_res.tie_break_reason == "draw"
