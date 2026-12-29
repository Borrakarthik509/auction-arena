import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BiddingControls } from "../components/BiddingControls";
import { Header } from "../components/Header";
import { RulesModal } from "../components/RulesModal";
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
  it("renders welcome screen with two primary categories: Local Play and Multiplayer", () => {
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
    expect(screen.getByText("Enter Multiplayer")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Local Play" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Multiplayer" })).toBeInTheDocument();
    expect(screen.getByText("Game Rules")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Open Auction/i })).not.toBeInTheDocument();
  });

  it("offers Classic Auction and Open Auction inside Multiplayer room creation", () => {
    const onCreateRoom = vi.fn();
    render(
      <OnlineLobbyPage
        heroes={[
          { id: "prabhas", name: "Prabhas", movie_count: 20 },
          { id: "mahesh-babu", name: "Mahesh Babu", movie_count: 20 },
        ]}
        loading={false}
        error={null}
        roomState={null}
        myPlayerId={null}
        onBack={vi.fn()}
        onCreateRoom={onCreateRoom}
        onJoinRoom={vi.fn()}
        onToggleReady={vi.fn()}
        onUpdateConfig={vi.fn()}
        onStartGame={vi.fn()}
        onLeaveRoom={vi.fn()}
      />,
    );

    expect(screen.getByText("Classic Auction")).toBeInTheDocument();
    expect(screen.getByText("Open Auction")).toBeInTheDocument();
    expect(
      screen.getByText("Bid freely. No assigned starter. Unsold movies are allowed."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Enter your name"), {
      target: { value: "Karthik" },
    });
    fireEvent.click(screen.getByText("Open Auction"));
    const createButtons = screen.getAllByRole("button", { name: /^Create Room$/i });
    fireEvent.click(createButtons[createButtons.length - 1]);
    expect(onCreateRoom).toHaveBeenCalledWith(
      expect.objectContaining({
        player_name: "Karthik",
        auction_mode: "open_auction",
      }),
    );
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

    // Entering above remaining purse shows inline validation error
    fireEvent.change(input, { target: { value: "6" } });
    fireEvent.submit(input.closest("form")!);
    expect(screen.getByRole("alert")).toHaveTextContent(/purse/i);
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
    expect(screen.getByRole("columnheader", { name: "Movies" })).toBeInTheDocument();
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

  it("keeps home screen focused on Online and Local options and documents Open Auction in rules", () => {
    render(
      <WelcomePage
        heroes={[{ id: "prabhas", name: "Prabhas", movie_count: 20 }]}
        onStartLocal={vi.fn()}
        onStartOnline={vi.fn()}
        onOpenRules={vi.fn()}
      />,
    );
    expect(screen.queryByText("Open Auction Mode")).not.toBeInTheDocument();

    render(<RulesModal open onClose={vi.fn()} />);
    expect(screen.getByText(/no designated starting bidder/i)).toBeInTheDocument();
    expect(screen.getByText("UNSOLD")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Open Auction/i })).not.toBeInTheDocument();
  });

  it("renders Open Auction Mode auction room with no starter, unsold list, and full vs eliminated badges", () => {
    const oaState: AuctionPublicState = {
      ...baseState,
      auction_mode: "open_auction",
      open_bidding: true,
      coin_toss: null,
      starting_player_id: null,
      leading_player_id: null,
      current_turn_player_id: null,
      current_bid: 0,
      min_next_bid: 1,
      player_order: ["player_1", "player_2", "player_3"],
      unsold_movies: [
        {
          round_number: 1,
          movie: {
            canonical_id: "eeswar-2002",
            title: "Eeswar",
            release_year: 2002,
            hero_ids: ["prabhas"],
            hero_names: ["Prabhas"],
          },
          winner_id: null,
          winner_name: null,
          final_price: 0,
          is_free: false,
          is_unsold: true,
          allocation_reason: "unsold_no_bids",
        },
      ],
      players: {
        player_1: {
          ...baseState.players.player_1,
          movies_count: 5,
          empty_slots: 0,
          is_full: true,
          is_eliminated: false,
          budget: 12,
        },
        player_2: {
          ...baseState.players.player_2,
          movies_count: 1,
          empty_slots: 4,
          is_full: false,
          is_eliminated: true,
          budget: 0,
        },
        player_3: {
          player_id: "player_3",
          name: "Sai",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          budget: 19,
          movies: [],
          movies_count: 0,
          empty_slots: 5,
          is_full: false,
          is_eliminated: false,
          connected: true,
          ready: true,
        },
      },
    };
    const onBid = vi.fn();
    render(
      <>
        <Header
          roundNumber={3}
          totalRounds={20}
          mode="online"
          auctionMode="open_auction"
          onOpenRules={vi.fn()}
        />
        <AuctionRoomPage
          state={oaState}
          myPlayerId="player_3"
          serverClockOffsetMs={0}
          busy={false}
          errorMessage={null}
          onBid={onBid}
          onPass={vi.fn()}
        />
      </>,
    );
    expect(screen.queryByText("Open Auction Mode")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Bid freely. No forced purchases. Unsold movies are allowed."),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText("Round 3").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/\/ 20/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Movie 3 of/i)).not.toBeInTheDocument();
    expect(screen.getByText("No bids yet")).toBeInTheDocument();
    expect(screen.getAllByText(/Waiting for first bid/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(screen.getByText("Eliminated")).toBeInTheDocument();
    expect(screen.getByText("Eligible")).toBeInTheDocument();
    expect(screen.getByText("Eeswar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Bid 1 pt$/i }));
    expect(onBid).toHaveBeenCalledWith(1, "player_3");
  });

  it("renders unsold movies and incomplete collections in Open Auction Mode results", () => {
    const oaResults: GameResults = {
      game_id: "g-oa-1",
      mode: "online",
      auction_mode: "open_auction",
      room_code: "OPEN99",
      max_possible_score: 500,
      standings: ["player_1", "player_2"],
      winner_id: "player_1",
      winner_ids: ["player_1"],
      winner_name: "Ravi",
      is_draw: false,
      tie_break_reason: "score",
      summary_text: "Ravi wins with 80 points!",
      unsold_movies: [
        {
          round_number: 2,
          movie: {
            canonical_id: "munna-2007",
            title: "Munna",
            release_year: 2007,
            hero_ids: ["prabhas"],
            hero_names: ["Prabhas"],
          },
          winner_id: null,
          winner_name: null,
          final_price: 0,
          is_free: false,
          is_unsold: true,
          allocation_reason: "unsold_no_bids",
        },
      ],
      players: {
        player_1: {
          player_id: "player_1",
          name: "Ravi",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          rank: 1,
          total_score: 80,
          total_spent: 4,
          remaining_budget: 21,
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
              acquisition_price: 4,
              is_free: false,
              allocation_reason: "auction_won",
              round_number: 1,
            },
          ],
        },
        player_2: {
          player_id: "player_2",
          name: "Meera",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          rank: 2,
          total_score: 0,
          total_spent: 0,
          remaining_budget: 0,
          free_movies_count: 0,
          movies: [],
        },
      },
    };
    render(<ResultsPage results={oaResults} onReplay={vi.fn()} onHome={vi.fn()} />);
    expect(screen.getByText(/Multiplayer · Open Auction/i)).toBeInTheDocument();
    expect(screen.getByText("Unsold Movies (1)")).toBeInTheDocument();
    expect(screen.getByText("Munna")).toBeInTheDocument();
    expect(screen.getByText("UNSOLD")).toBeInTheDocument();
    expect(screen.getByText("Eliminated (0/5)")).toBeInTheDocument();
  });

  it("shows host-only remove button in lobby, pause/resume in arena, and host rematch controls on results", () => {
    const lobbyState: AuctionPublicState = {
      ...baseState,
      mode: "online",
      room_code: "KICK12",
      phase: "waiting",
      player_order: ["player_1", "player_2"],
      players: {
        player_1: { ...baseState.players.player_1, is_host: true, movies: [], movies_count: 0 },
        player_2: { ...baseState.players.player_2, is_host: false, movies: [], movies_count: 0 },
      },
    };
    const onKick = vi.fn();
    render(
      <OnlineLobbyPage
        heroes={[{ id: "prabhas", name: "Prabhas", movie_count: 20 }]}
        loading={false}
        error={null}
        roomState={lobbyState}
        myPlayerId="player_1"
        onBack={vi.fn()}
        onCreateRoom={vi.fn()}
        onJoinRoom={vi.fn()}
        onToggleReady={vi.fn()}
        onUpdateConfig={vi.fn()}
        onStartGame={vi.fn()}
        onKickPlayer={onKick}
        onLeaveRoom={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Remove Meera/i }));
    expect(onKick).toHaveBeenCalledWith("player_2");

    // Pause / Resume state freezes controls and invokes callback
    const pausedState: AuctionPublicState = {
      ...baseState,
      is_paused: true,
      paused_remaining_ms: 14000,
      paused_by_name: "Ravi",
    };
    const onTogglePause = vi.fn();
    render(
      <AuctionRoomPage
        state={pausedState}
        myPlayerId="player_2"
        serverClockOffsetMs={0}
        busy={false}
        errorMessage={null}
        canPause
        onTogglePause={onTogglePause}
        onBid={vi.fn()}
        onPass={vi.fn()}
      />,
    );
    expect(screen.getByText(/14s left/i)).toBeInTheDocument();
    expect(screen.getByText(/waiting to resume/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Pass$/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Resume/i }));
    expect(onTogglePause).toHaveBeenCalled();

    // Results page host rematch & back to lobby actions
    const onStartRematchNow = vi.fn();
    const onReturnToLobby = vi.fn();
    const resObj: GameResults = {
      game_id: "g-rm-1",
      mode: "online",
      room_code: "KICK12",
      max_possible_score: 500,
      standings: ["player_1", "player_2"],
      winner_id: "player_1",
      winner_name: "Ravi",
      is_draw: false,
      tie_break_reason: "score",
      summary_text: "Ravi wins!",
      players: {
        player_1: {
          player_id: "player_1",
          name: "Ravi",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          total_score: 80,
          total_spent: 1,
          remaining_budget: 24,
          free_movies_count: 0,
          movies: [],
        },
        player_2: {
          player_id: "player_2",
          name: "Meera",
          hero_id: "prabhas",
          hero_name: "Prabhas",
          total_score: 40,
          total_spent: 1,
          remaining_budget: 24,
          free_movies_count: 0,
          movies: [],
        },
      },
    };
    render(
      <ResultsPage
        results={resObj}
        myPlayerId="player_1"
        isHost
        rematchReady
        rematchReadyCount={1}
        rematchTotalCount={2}
        onReplay={vi.fn()}
        onStartRematchNow={onStartRematchNow}
        onReturnToLobby={onReturnToLobby}
        onHome={vi.fn()}
      />,
    );
    expect(screen.getByText("1 / 2 ready for rematch")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Start Rematch Now/i }));
    expect(onStartRematchNow).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Back to Lobby/i }));
    expect(onReturnToLobby).toHaveBeenCalled();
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
