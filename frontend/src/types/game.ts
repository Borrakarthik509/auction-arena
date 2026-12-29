/**
 * Public TypeScript types mirroring backend Pydantic schemas (2 to 20 players).
 * Note: NO grade or score fields exist on any live auction movie type.
 */

export type Grade = "E" | "D" | "C" | "B" | "A" | "S";
export type GamePhase = "waiting" | "coin_toss" | "bidding" | "round_transition" | "completed";
export type GameMode = "local" | "online";
export type AuctionMode = "classic" | "open_auction";
export type HeroMode = "single" | "multi";
export type CoinSide = "heads" | "tails";
export type PlayerSlot = string;

export interface HeroInfo {
  id: string;
  name: string;
  movie_count: number;
}

export interface PublicMovie {
  canonical_id: string;
  title: string;
  release_year: number | null;
  hero_ids: string[];
  hero_names: string[];
}

export interface OwnedMoviePublic {
  canonical_id: string;
  title: string;
  release_year: number | null;
  hero_names: string[];
  acquisition_price: number;
  is_free: boolean;
  allocation_reason: string;
  round_number: number;
}

export interface PlayerPublicState {
  player_id: PlayerSlot;
  name: string;
  hero_id: string;
  hero_name: string;
  budget: number;
  movies: OwnedMoviePublic[];
  movies_count: number;
  empty_slots: number;
  is_full: boolean;
  is_frozen?: boolean;
  is_eliminated?: boolean;
  passed_this_round?: boolean;
  is_host?: boolean;
  connected: boolean;
  ready: boolean;
}

export interface CoinTossState {
  result: CoinSide;
  starting_player_id: PlayerSlot;
  starting_player_name: string;
}

export interface AuctionEvent {
  event_id: number;
  round_number: number;
  kind:
    | "round_started"
    | "opening_bid"
    | "bid"
    | "pass"
    | "timeout"
    | "round_won"
    | "movie_unsold"
    | "auto_allocated"
    | "fallback_allocated"
    | "auction_paused"
    | "auction_resumed";
  player_id: PlayerSlot | null;
  player_name: string | null;
  amount: number | null;
  movie_title: string | null;
  message: string;
  timestamp_ms: number;
}

export interface RoundSummary {
  round_number: number;
  movie: PublicMovie;
  winner_id: PlayerSlot | null;
  winner_name: string | null;
  final_price: number;
  is_free: boolean;
  is_unsold?: boolean;
  allocation_reason:
    | "auction_won"
    | "uncontested_opening"
    | "opponent_passed"
    | "opponent_timeout"
    | "opponent_full_free"
    | "fallback_free"
    | "starter_zero_budget"
    | "solo_take"
    | "solo_pass_free"
    | "unsold_no_bids"
    | "unsold_all_passed";
}

export interface AuctionPublicState {
  game_id: string;
  mode: GameMode;
  auction_mode?: AuctionMode;
  room_code: string | null;
  hero_mode?: HeroMode;
  selected_hero_ids?: string[];
  selected_hero_names?: string[];
  max_players?: number;
  phase: GamePhase;
  round_number: number;
  total_rounds: number;
  initial_budget: number;
  movies_per_player: number;
  min_bid_increment: number;
  turn_duration_seconds: number;
  turn_seq: number;
  turn_deadline_epoch_ms: number | null;
  is_paused?: boolean;
  paused_remaining_ms?: number | null;
  paused_by_name?: string | null;
  server_now_epoch_ms: number;
  player_order?: PlayerSlot[];
  players: Record<PlayerSlot, PlayerPublicState>;
  coin_toss: CoinTossState | null;
  current_movie: PublicMovie | null;
  starting_player_id: PlayerSlot | null;
  current_bid: number;
  leading_player_id: PlayerSlot | null;
  current_turn_player_id: PlayerSlot | null;
  min_next_bid: number;
  current_turn_can_bid: boolean;
  open_bidding?: boolean;
  solo_offer_active?: boolean;
  active_bidders_count?: number;
  last_round_result: RoundSummary | null;
  history: AuctionEvent[];
  completed_rounds: RoundSummary[];
  unsold_movies?: RoundSummary[];
  pool_size: number;
  unique_movies_selected: number;
  results_available: boolean;
}

export interface RevealedMovie {
  canonical_id: string;
  title: string;
  release_year: number | null;
  hero_ids: string[];
  hero_names: string[];
  grade: Grade;
  score: number;
  acquisition_price: number;
  is_free: boolean;
  allocation_reason: string;
  round_number: number;
}

export interface PlayerResult {
  player_id: PlayerSlot;
  name: string;
  hero_id: string;
  hero_name: string;
  rank?: number;
  movies: RevealedMovie[];
  total_score: number;
  total_spent: number;
  remaining_budget: number;
  free_movies_count: number;
}

export interface GameResults {
  game_id: string;
  mode: GameMode;
  auction_mode?: AuctionMode;
  room_code: string | null;
  hero_mode?: HeroMode;
  selected_hero_names?: string[];
  max_possible_score: number;
  standings?: PlayerSlot[];
  players: Record<PlayerSlot, PlayerResult>;
  unsold_movies?: RoundSummary[];
  winner_id: PlayerSlot | null;
  winner_ids?: PlayerSlot[];
  winner_name: string | null;
  is_draw: boolean;
  tie_break_reason: "score" | "remaining_budget" | "draw";
  summary_text: string;
}

export interface OnlineSeatSession {
  room_code: string;
  game_id: string;
  player_id: PlayerSlot;
  player_token: string;
  state: AuctionPublicState;
}

export type ConnectionStatus = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected";
