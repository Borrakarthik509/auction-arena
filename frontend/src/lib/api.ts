import type {
  AuctionMode,
  AuctionPublicState,
  GameResults,
  HeroInfo,
  HeroMode,
  OnlineSeatSession,
  PlayerSlot,
} from "../types/game";

const rawApiBase = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
const rawWsBase = (import.meta.env.VITE_WS_BASE_URL ?? "").trim().replace(/\/+$/, "");

export function apiUrl(path: string): string {
  return rawApiBase ? `${rawApiBase}${path}` : path;
}

export function buildRoomWsUrl(roomCode: string, token: string): string {
  const encodedCode = encodeURIComponent(roomCode.toUpperCase());
  const encodedToken = encodeURIComponent(token);

  if (rawWsBase) {
    return `${rawWsBase}/ws/rooms/${encodedCode}?token=${encodedToken}`;
  }
  if (rawApiBase) {
    const wsOrigin = rawApiBase.replace(/^http/i, "ws");
    return `${wsOrigin}/ws/rooms/${encodedCode}?token=${encodedToken}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws/rooms/${encodedCode}?token=${encodedToken}`;
}

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let code = "REQUEST_FAILED";
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail?.code) code = data.detail.code;
      if (data?.detail?.message) message = data.detail.message;
      else if (typeof data?.detail === "string") message = data.detail;
    } catch {
      // Keep fallback message
    }
    throw new ApiError(res.status, code, message);
  }
  return (await res.json()) as T;
}

export function fetchHeroes(): Promise<HeroInfo[]> {
  return requestJson<HeroInfo[]>("/api/heroes");
}

export function createLocalGame(payload: {
  players?: Array<{ name: string }>;
  hero_mode?: HeroMode;
  selected_hero_ids?: string[];
  auction_mode?: AuctionMode;
  player_1_name?: string;
  player_1_hero_id?: string;
  player_2_name?: string;
  player_2_hero_id?: string;
}): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>("/api/local/games", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchLocalGame(gameId: string): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}`);
}

export function beginLocalGame(gameId: string): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}/begin`, {
    method: "POST",
  });
}

export function placeLocalBid(
  gameId: string,
  payload: {
    player_id: PlayerSlot;
    amount: number;
    round_number: number;
    turn_seq: number;
    bid_id: string;
  },
): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}/bid`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function takeLocalOffer(
  gameId: string,
  payload: {
    player_id: PlayerSlot;
    round_number: number;
    turn_seq: number;
  },
): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}/take`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function passLocalTurn(
  gameId: string,
  payload: {
    player_id: PlayerSlot;
    round_number: number;
    turn_seq: number;
  },
): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}/pass`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function triggerLocalTimeout(
  gameId: string,
  payload: { round_number: number; turn_seq: number },
): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}/timeout`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function pauseLocalGame(gameId: string): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}/pause`, {
    method: "POST",
  });
}

export function resumeLocalGame(gameId: string): Promise<AuctionPublicState> {
  return requestJson<AuctionPublicState>(`/api/local/games/${gameId}/resume`, {
    method: "POST",
  });
}

export function fetchLocalResults(gameId: string): Promise<GameResults> {
  return requestJson<GameResults>(`/api/local/games/${gameId}/results`);
}

export function createOnlineRoom(payload: {
  player_name: string;
  hero_id?: string;
  hero_mode?: HeroMode;
  selected_hero_ids?: string[];
  auction_mode?: AuctionMode;
}): Promise<OnlineSeatSession> {
  return requestJson<OnlineSeatSession>("/api/rooms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function joinOnlineRoom(
  roomCode: string,
  payload: { player_name: string; hero_id?: string },
): Promise<OnlineSeatSession> {
  return requestJson<OnlineSeatSession>(`/api/rooms/${roomCode.trim().toUpperCase()}/join`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchOnlineResults(roomCode: string): Promise<GameResults> {
  return requestJson<GameResults>(`/api/rooms/${roomCode.trim().toUpperCase()}/results`);
}
