import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BiddingControls } from "../components/BiddingControls";
import { AuctionRoomPage } from "../pages/AuctionRoomPage";
import { OnlineLobbyPage } from "../pages/OnlineLobbyPage";
import { ResultsPage } from "../pages/ResultsPage";
import { WelcomePage } from "../pages/WelcomePage";
import type { AuctionPublicState, GameResults } from "../types/game";

const baseState: AuctionPublicState = {
  game_id: "test-game-1",
  mode: "local",
  room_code: null,
  phase: "bidding",
  round_number: 3,
  total_rounds: 10,
  initial_budget: 25,
  movies_per_player: 5,
  min_bid_increment: 1,
  turn_duration_seconds: 30,
  turn_seq: 5,
  turn_deadline_epoch_ms: Date.now() + 4500,
  server_now_epoch_ms: Date.now(),
  players: {
    player_1: {
      player_id: "player_1",
      name: "Ravi",
      hero_id: "mahesh-babu",
      hero_name: "Mahesh Babu",
      budget: 20,
      movies: [
        {
          canonical_id: "pokiri-2006",
          title: "Pokiri",
          release_year: 2006,
          hero_names: ["Mahesh Babu"],
          acquisition_price: 5,
          is_free: false,
          allocation_reason: "opponent_passed",
          round_number: 1,
        },
      ],
      movies_count: 1,
      empty_slots: 4,
      is_full: false,
      connected: true,
      ready: true,
    },
    player_2: {
      player_id: "player_2",
      name: "Meera",
      hero_id: "mahesh-babu",
      hero_name: "Mahesh Babu",
      budget: 4,
      movies: [
        {
          canonical_id: "mirchi-2013",
          title: "Mirchi",
          release_year: 2013,
          hero_names: ["Prabhas"],
          acquisition_price: 21,
          is_free: false,
          allocation_reason: "opponent_passed",
          round_number: 2,
        },
      ],
      movies_count: 1,
      empty_slots: 4,
      is_full: false,
      connected: true,
      ready: true,
    },
  },
  coin_toss: {
    result: "heads",
    starting_player_id: "player_1",
    starting_player_name: "Ravi",
  },
  current_movie: {
    canonical_id: "athadu-2005",
    title: "Athadu",
    release_year: 2005,
    hero_ids: ["mahesh-babu"],
    hero_names: ["Mahesh Babu"],
  },
  starting_player_id: "player_1",
  current_bid: 3,
  leading_player_id: "player_1",
  current_turn_player_id: "player_2",
  min_next_bid: 4,
  current_turn_can_bid: true,
  last_round_result: null,
  history: [],
  completed_rounds: [],
  pool_size: 26,
  unique_movies_selected: 10,
  results_available: false,
};

describe("Telugu Movie Auction UI", () => {
  it("renders welcome screen with required navigation options", () => {
    render(
      <WelcomePage
        heroes={[
          { id: "mahesh-babu", name: "Mahesh Babu", movie_count: 12 },
          { id: "prabhas", name: "Prabhas", movie_count: 14 },
        ]}
        onStartLocal={vi.fn()}
        onStartOnline={vi.fn()}
        onOpenRules={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("heading", { name: /Telugu Movie Auction/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Start Game")).toBeInTheDocument();
    expect(screen.getByText("Local Multiplayer")).toBeInTheDocument();
    expect(screen.getByText("Online Multiplayer")).toBeInTheDocument();
    expect(screen.getByText("Game Rules")).toBeInTheDocument();
  });

  it("supports minus/plus stepper and enforces remaining budget", () => {
    const onBid = vi.fn();
    const onPass = vi.fn();

    render(
      <BiddingControls
        state={baseState}
        myPlayerId={null}
        busy={false}
        errorMessage={null}
        onBid={onBid}
        onPass={onPass}
      />,
    );

    // Meera has 4 pts remaining and current bid is 3 -> starts at 4 (minNext == maxBudget)
    const decrease = screen.getByRole("button", { name: /Decrease bid/i });
    const increase = screen.getByRole("button", { name: /Increase bid/i });
    const input = screen.getByLabelText("Bid amount") as HTMLInputElement;
    expect(input.value).toBe("4");
    expect(decrease).toBeDisabled();
    expect(increase).toBeDisabled();

    // Entering above remaining budget shows inline validation error
    fireEvent.change(input, { target: { value: "6" } });
    fireEvent.submit(input.closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent(/budget/i);
    expect(onBid).not.toHaveBeenCalled();

    // Entering valid value and submitting sends bid
    fireEvent.change(input, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /Bid 4 pts/i }));
    expect(onBid).toHaveBeenCalledWith(4, "player_2");
  });

  it("increments and decrements bid within budget bounds", () => {
    const roomyState: AuctionPublicState = {
      ...baseState,
      current_turn_player_id: "player_1", // Ravi has 20 pts
      current_bid: 3,
      min_next_bid: 4,
    };
    const onBid = vi.fn();

    render(
      <BiddingControls
        state={roomyState}
        myPlayerId={null}
        busy={false}
        errorMessage={null}
        onBid={onBid}
        onPass={vi.fn()}
      />,
    );

    const decrease = screen.getByRole("button", { name: /Decrease bid/i });
    const increase = screen.getByRole("button", { name: /Increase bid/i });
    const input = screen.getByLabelText("Bid amount") as HTMLInputElement;

    expect(input.value).toBe("4");
    expect(decrease).toBeDisabled();
    fireEvent.click(increase);
    expect(input.value).toBe("5");
    expect(decrease).not.toBeDisabled();
    fireEvent.click(increase);
    expect(input.value).toBe("6");
    fireEvent.click(decrease);
    expect(input.value).toBe("5");
    fireEvent.click(screen.getByRole("button", { name: /Bid 5 pts/i }));
    expect(onBid).toHaveBeenCalledWith(5, "player_1");
  });

  it("forces pass hint when player cannot afford next bid", () => {
    const brokeState: AuctionPublicState = {
      ...baseState,
      current_bid: 5,
      min_next_bid: 6,
      current_turn_can_bid: false,
    };

    render(
      <BiddingControls
        state={brokeState}
        myPlayerId="player_2"
        busy={false}
        errorMessage={null}
        onBid={vi.fn()}
        onPass={vi.fn()}
      />,
    );
    expect(screen.getByText(/you must pass/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pass/i })).not.toBeDisabled();
  });

  it("keeps grades sealed inside the auction room UI", () => {
    render(
      <AuctionRoomPage
        state={baseState}
        myPlayerId={null}
        serverClockOffsetMs={0}
        busy={false}
        errorMessage={null}
        onBid={vi.fn()}
        onPass={vi.fn()}
      />,
    );
    expect(screen.getByText("Athadu")).toBeInTheDocument();
    expect(screen.getByText("Sealed")).toBeInTheDocument();
    expect(screen.queryByText(/80 pts/i)).not.toBeInTheDocument();
  });

  it("supports open bidding for 3+ players where leader cannot outbid self", () => {
    const openState: AuctionPublicState = {
      ...baseState,
      open_bidding: true,
      turn_duration_seconds: 20,
      current_turn_player_id: null,
      leading_player_id: "player_1",
      player_order: ["player_1", "player_2", "player_3"],
      players: {
        ...baseState.players,
        player_3: {
          player_id: "player_3",
          name: "Sai",
          hero_id: "mahesh-babu",
          hero_name: "Mahesh Babu",
          budget: 18,
          movies: [],
          movies_count: 0,
          empty_slots: 5,
          is_full: false,
          connected: true,
          ready: true,
        },
      },
    };
    const onBid = vi.fn();
    const { rerender } = render(
      <BiddingControls
        state={openState}
        myPlayerId="player_3"
        busy={false}
        errorMessage={null}
        onBid={onBid}
        onPass={vi.fn()}
      />,
    );
    // Player 3 is NOT leading and can bid anytime!
    fireEvent.click(screen.getByRole("button", { name: /Bid 4 pts/i }));
    expect(onBid).toHaveBeenCalledWith(4, "player_3");

    // Player 1 IS leading so cannot outbid themselves
    rerender(
      <BiddingControls
        state={openState}
        myPlayerId="player_1"
        busy={false}
        errorMessage={null}
        onBid={onBid}
        onPass={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Leading/i })).toBeDisabled();
  });

  it("expands player dropdown in multi-player sidebar to show won movies", () => {
    const multiState: AuctionPublicState = {
      ...baseState,
      open_bidding: true,
      turn_duration_seconds: 20,
      current_turn_player_id: null,
      player_order: ["player_1", "player_2", "player_3"],
      players: {
        ...baseState.players,
        player_3: {
          player_id: "player_3",
          name: "Sai",
          hero_id: "mahesh-babu",
          hero_name: "Mahesh Babu",
          budget: 18,
          movies: [],
          movies_count: 0,
          empty_slots: 5,
          is_full: false,
          connected: true,
          ready: true,
        },
      },
    };
    render(
      <AuctionRoomPage
        state={multiState}
        myPlayerId={null}
        serverClockOffsetMs={0}
        busy={false}
        errorMessage={null}
        onBid={vi.fn()}
        onPass={vi.fn()}
      />,
    );

    // Click Ravi's row button in the sidebar (aria-expanded toggle)
    const raviButtons = screen.getAllByRole("button", { name: /Ravi/i });
    fireEvent.click(raviButtons[raviButtons.length - 1]);
    expect(screen.getAllByText("Pokiri").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/80 pts/i)).not.toBeInTheDocument();
  });

  it("shows dedicated Take (1 pt) and Pass (Give Free) buttons on solo offer", () => {
    const soloState: AuctionPublicState = {
      ...baseState,
      solo_offer_active: true,
      current_bid: 1,
      min_next_bid: 1,
      leading_player_id: null,
      current_turn_player_id: "player_1",
      players: {
        ...baseState.players,
        player_2: { ...baseState.players.player_2, budget: 0 },
      },
    };
    const onTake = vi.fn();
    const onPass = vi.fn();

    const { rerender } = render(
      <BiddingControls
        state={soloState}
        myPlayerId="player_1"
        busy={false}
        errorMessage={null}
        onBid={vi.fn()}
        onTake={onTake}
        onPass={onPass}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Take \(1 pt\)/i }));
    expect(onTake).toHaveBeenCalledWith("player_1");

    fireEvent.click(screen.getByRole("button", { name: /Pass \(Give Free\)/i }));
    expect(onPass).toHaveBeenCalledWith("player_1");

    // Zero-budget recipient cannot act or reject
    rerender(
      <BiddingControls
        state={soloState}
        myPlayerId="player_2"
        busy={false}
        errorMessage={null}
        onBid={vi.fn()}
        onTake={onTake}
        onPass={onPass}
      />,
    );
    expect(screen.getByRole("button", { name: /Take \(1 pt\)/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Pass \(Give Free\)/i })).toBeDisabled();
    expect(screen.getByText(/cannot reject it/i)).toBeInTheDocument();
  });

  it("disables solo TAKE/PASS UI in 3+ player games and displays frozen player status", () => {
    const multiFrozenState: AuctionPublicState = {
      ...baseState,
      open_bidding: true,
      solo_offer_active: true, // Even if somehow flagged true, 3+ player UI must suppress it
      turn_duration_seconds: 20,
      current_turn_player_id: null,
      leading_player_id: "player_1",
      player_order: ["player_1", "player_2", "player_3"],
      players: {
        ...baseState.players,
        player_2: {
          ...baseState.players.player_2,
          budget: 0,
          is_frozen: true,
          is_full: false,
        },
        player_3: {
          player_id: "player_3",
          name: "Sai",
          hero_id: "mahesh-babu",
          hero_name: "Mahesh Babu",
          budget: 18,
          movies: [],
          movies_count: 0,
          empty_slots: 5,
          is_full: false,
          is_frozen: false,
          connected: true,
          ready: true,
        },
      },
    };

    render(
      <AuctionRoomPage
        state={multiFrozenState}
        myPlayerId="player_2"
        serverClockOffsetMs={0}
        busy={false}
        errorMessage={null}
        onBid={vi.fn()}
        onTake={vi.fn()}
        onPass={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /Take \(1 pt\)/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pass \(Give Free\)/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Collection frozen/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Frozen/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: /Pass/i })).toBeDisabled();
  });

  it("renders incomplete frozen collections cleanly on 3+ player results screen", () => {
    const mpResults: GameResults = {
      game_id: "g-mp-1",
      mode: "online",
      room_code: "ABC234",
      max_possible_score: 500,
      standings: ["player_1", "player_2", "player_3"],
      winner_id: "player_1",
      winner_ids: ["player_1"],
      winner_name: "Ravi",
      is_draw: false,
      tie_break_reason: "score",
      summary_text: "Ravi wins with 180 points!",
      players: {
        player_1: {
          player_id: "player_1",
          name: "Ravi",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          rank: 1,
          total_score: 180,
          total_spent: 5,
          remaining_budget: 20,
          free_movies_count: 0,
          movies: [
            {
              canonical_id: "baahubali-2-the-conclusion-2017",
              title: "Baahubali 2: The Conclusion",
              release_year: 2017,
              hero_ids: ["prabhas"],
              hero_names: ["Prabhas"],
              grade: "S",
              score: 100,
              acquisition_price: 1,
              is_free: false,
              allocation_reason: "uncontested_opening",
              round_number: 1,
            },
            {
              canonical_id: "mirchi-2013",
              title: "Mirchi",
              release_year: 2013,
              hero_ids: ["prabhas"],
              hero_names: ["Prabhas"],
              grade: "A",
              score: 80,
              acquisition_price: 4,
              is_free: false,
              allocation_reason: "auction_won",
              round_number: 2,
            },
          ],
        },
        player_2: {
          player_id: "player_2",
          name: "Meera",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          rank: 2,
          total_score: 80,
          total_spent: 25,
          remaining_budget: 0,
          free_movies_count: 0,
          movies: [
            {
              canonical_id: "varsham-2004",
              title: "Varsham",
              release_year: 2004,
              hero_ids: ["prabhas"],
              hero_names: ["Prabhas"],
              grade: "A",
              score: 80,
              acquisition_price: 25,
              is_free: false,
              allocation_reason: "auction_won",
              round_number: 3,
            },
          ],
        },
        player_3: {
          player_id: "player_3",
          name: "Sai",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          rank: 3,
          total_score: 0,
          total_spent: 0,
          remaining_budget: 0,
          free_movies_count: 0,
          movies: [],
        },
      },
    };

    render(<ResultsPage results={mpResults} onReplay={vi.fn()} onHome={vi.fn()} />);
    expect(screen.getByText("Movies")).toBeInTheDocument();
    expect(screen.getByText("Frozen (1/5)")).toBeInTheDocument();
    expect(screen.getByText("Frozen (0/5)")).toBeInTheDocument();
    expect(screen.getByText(/No movies acquired/i)).toBeInTheDocument();
  });

  it("allows only the host to edit hero selection in the online lobby", () => {
    const lobbyState: AuctionPublicState = {
      ...baseState,
      mode: "online",
      room_code: "XYZ789",
      phase: "waiting",
      hero_mode: "single",
      selected_hero_ids: ["prabhas"],
      selected_hero_names: ["Prabhas"],
      players: {
        player_1: { ...baseState.players.player_1, is_host: true, movies: [], movies_count: 0 },
        player_2: { ...baseState.players.player_2, is_host: false, movies: [], movies_count: 0 },
      },
    };
    const heroes = [
      { id: "prabhas", name: "Prabhas", movie_count: 20 },
      { id: "mahesh-babu", name: "Mahesh Babu", movie_count: 20 },
    ];
    const onUpdateConfig = vi.fn();
    const { rerender } = render(
      <OnlineLobbyPage
        heroes={heroes}
        loading={false}
        error={null}
        roomState={lobbyState}
        myPlayerId="player_2"
        onBack={vi.fn()}
        onCreateRoom={vi.fn()}
        onJoinRoom={vi.fn()}
        onToggleReady={vi.fn()}
        onUpdateConfig={onUpdateConfig}
        onStartGame={vi.fn()}
        onLeaveRoom={vi.fn()}
      />,
    );

    expect(screen.getByText(/Only the room host can change the hero pool/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Single Hero" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Multi-Hero" })).not.toBeInTheDocument();

    rerender(
      <OnlineLobbyPage
        heroes={heroes}
        loading={false}
        error={null}
        roomState={lobbyState}
        myPlayerId="player_1"
        onBack={vi.fn()}
        onCreateRoom={vi.fn()}
        onJoinRoom={vi.fn()}
        onToggleReady={vi.fn()}
        onUpdateConfig={onUpdateConfig}
        onStartGame={vi.fn()}
        onLeaveRoom={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Multi-Hero" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Mahesh Babu/i }));
    expect(onUpdateConfig).toHaveBeenCalledWith({
      hero_mode: "single",
      selected_hero_ids: ["mahesh-babu"],
    });
  });

  it("renders tie-break winner and free movie full score on results screen", () => {
    const mockResults: GameResults = {
      game_id: "g1",
      mode: "local",
      room_code: null,
      max_possible_score: 500,
      winner_id: "player_1",
      winner_name: "Ravi",
      is_draw: false,
      tie_break_reason: "remaining_budget",
      summary_text: "Scores tied at 320! Ravi wins on unspent budget (12 vs 4 pts).",
      players: {
        player_1: {
          player_id: "player_1",
          name: "Ravi",
          hero_id: "mahesh-babu",
          hero_name: "Mahesh Babu",
          total_score: 320,
          total_spent: 13,
          remaining_budget: 12,
          free_movies_count: 1,
          movies: [
            {
              canonical_id: "pokiri-2006",
              title: "Pokiri",
              release_year: 2006,
              hero_ids: ["mahesh-babu"],
              hero_names: ["Mahesh Babu"],
              grade: "A",
              score: 80,
              acquisition_price: 0,
              is_free: true,
              allocation_reason: "opponent_full_free",
              round_number: 10,
            },
          ],
        },
        player_2: {
          player_id: "player_2",
          name: "Meera",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          total_score: 320,
          total_spent: 21,
          remaining_budget: 4,
          free_movies_count: 0,
          movies: [
            {
              canonical_id: "baahubali-2-the-conclusion-2017",
              title: "Baahubali 2: The Conclusion",
              release_year: 2017,
              hero_ids: ["prabhas"],
              hero_names: ["Prabhas"],
              grade: "S",
              score: 100,
              acquisition_price: 21,
              is_free: false,
              allocation_reason: "opponent_passed",
              round_number: 1,
            },
          ],
        },
      },
    };

    render(
      <ResultsPage
        results={mockResults}
        onReplay={vi.fn()}
        onHome={vi.fn()}
      />,
    );
    expect(screen.getByText(/Tie-break by Remaining Budget/i)).toBeInTheDocument();
    expect(screen.getByText("FREE")).toBeInTheDocument();
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
  });
});
