import { useCallback, useEffect, useRef, useState } from "react";
import { CoinToss } from "./components/CoinToss";
import { Header } from "./components/Header";
import { RulesModal } from "./components/RulesModal";
import {
  ApiError,
  beginLocalGame,
  buildRoomWsUrl,
  createLocalGame,
  createOnlineRoom,
  fetchHeroes,
  fetchLocalGame,
  fetchLocalResults,
  fetchOnlineResults,
  joinOnlineRoom,
  passLocalTurn,
  pauseLocalGame,
  placeLocalBid,
  resumeLocalGame,
  takeLocalOffer,
  triggerLocalTimeout,
} from "./lib/api";
import { makeBidId } from "./lib/format";
import { AuctionRoomPage } from "./pages/AuctionRoomPage";
import { LocalSetupPage } from "./pages/LocalSetupPage";
import { OnlineLobbyPage } from "./pages/OnlineLobbyPage";
import { ResultsPage } from "./pages/ResultsPage";
import { WelcomePage } from "./pages/WelcomePage";
import type {
  AuctionMode,
  AuctionPublicState,
  ConnectionStatus,
  GameResults,
  HeroInfo,
  HeroMode,
  PlayerSlot,
} from "./types/game";

type Screen = "welcome" | "local_setup" | "online_lobby" | "playing" | "results";

const FALLBACK_HEROES: HeroInfo[] = [
  { id: "prabhas", name: "Prabhas", movie_count: 20 },
  { id: "allu-arjun", name: "Allu Arjun", movie_count: 20 },
  { id: "jr-ntr", name: "Jr NTR", movie_count: 20 },
  { id: "ram-charan", name: "Ram Charan", movie_count: 15 },
  { id: "mahesh-babu", name: "Mahesh Babu", movie_count: 20 },
  { id: "pawan-kalyan", name: "Pawan Kalyan", movie_count: 20 },
  { id: "chiranjeevi", name: "Chiranjeevi", movie_count: 20 },
  { id: "nandamuri-balakrishna", name: "Nandamuri Balakrishna", movie_count: 20 },
  { id: "nani", name: "Nani", movie_count: 20 },
  { id: "vijay-deverakonda", name: "Vijay Deverakonda", movie_count: 15 },
  { id: "ravi-teja", name: "Ravi Teja", movie_count: 20 },
  { id: "venkatesh", name: "Venkatesh", movie_count: 20 },
  { id: "nagarjuna", name: "Nagarjuna", movie_count: 20 },
  { id: "ram-pothineni", name: "Ram Pothineni", movie_count: 20 },
  { id: "naga-chaitanya", name: "Naga Chaitanya", movie_count: 20 },
  { id: "gopichand", name: "Gopichand", movie_count: 20 },
];

const SESSION_KEY = "tma_online_session_v1";

interface SavedSession {
  room_code: string;
  player_id: PlayerSlot;
  player_token: string;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [heroes, setHeroes] = useState<HeroInfo[]>(FALLBACK_HEROES);
  const [rulesOpen, setRulesOpen] = useState(false);

  const [gameState, setGameState] = useState<AuctionPublicState | null>(null);
  const [results, setResults] = useState<GameResults | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Clock offset so countdown ring matches authoritative server clock
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0);

  // Online WebSocket session state
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("idle");
  const [myPlayerId, setMyPlayerId] = useState<PlayerSlot | null>(null);
  const [onlineSession, setOnlineSession] = useState<SavedSession | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const intentionalCloseRef = useRef(false);
  const lastLocalConfigRef = useRef<{
    players: Array<{ name: string }>;
    hero_mode: HeroMode;
    selected_hero_ids: string[];
    auction_mode: AuctionMode;
  } | null>(null);

  // Load hero catalogue from backend on mount
  useEffect(() => {
    fetchHeroes()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setHeroes(list);
      })
      .catch(() => {
        // Keep public hero names until user starts a game
      });
  }, []);

  const applyPublicState = useCallback((next: AuctionPublicState) => {
    setGameState(next);
    setServerClockOffsetMs(next.server_now_epoch_ms - Date.now());
  }, []);

  const closeSocket = useCallback(() => {
    intentionalCloseRef.current = true;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnectionStatus("idle");
  }, []);

  const connectOnlineSocket = useCallback(
    (session: SavedSession, attempt = 0) => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      intentionalCloseRef.current = false;
      setConnectionStatus(attempt === 0 ? "connecting" : "reconnecting");

      const ws = new WebSocket(buildRoomWsUrl(session.room_code, session.player_token));
      wsRef.current = ws;

      ws.onopen = () => {
        setConnectionStatus("connected");
        setError(null);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "connected" || msg.type === "state_update") {
            const st: AuctionPublicState = msg.state;
            applyPublicState(st);
            if (msg.player_id) setMyPlayerId(msg.player_id);
            if (st.phase === "waiting") {
              setResults(null);
              setScreen("online_lobby");
            } else if (st.phase === "coin_toss" || st.phase === "bidding" || st.phase === "round_transition") {
              setResults(null);
              setScreen("playing");
            } else if (st.phase === "completed") {
              setScreen("results");
              if (st.room_code) {
                fetchOnlineResults(st.room_code)
                  .then((r) => setResults(r))
                  .catch(() => {});
              }
            }
          } else if (msg.type === "game_results") {
            setResults(msg.results as GameResults);
            setScreen("results");
          } else if (msg.type === "kicked") {
            intentionalCloseRef.current = true;
            sessionStorage.removeItem(SESSION_KEY);
            setOnlineSession(null);
            setMyPlayerId(null);
            setGameState(null);
            setResults(null);
            setConnectionStatus("idle");
            setError(msg.message ?? "You were removed from the room by the host.");
            setScreen("welcome");
          } else if (msg.type === "error") {
            setError(msg.message ?? "Action rejected by server.");
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        if (
          intentionalCloseRef.current ||
          ev.code === 4401 ||
          ev.code === 4403 ||
          ev.code === 4404
        ) {
          setConnectionStatus("disconnected");
          if (ev.code === 4401 || ev.code === 4403 || ev.code === 4404) {
            sessionStorage.removeItem(SESSION_KEY);
          }
          return;
        }
        setConnectionStatus("reconnecting");
        const delay = Math.min(4000, 600 * Math.pow(1.5, attempt));
        reconnectTimerRef.current = window.setTimeout(() => {
          connectOnlineSocket(session, attempt + 1);
        }, delay);
      };

      ws.onerror = () => {
        // Error triggers onclose which handles reconnect
      };
    },
    [applyPublicState],
  );

  // Restore saved online session automatically if page refreshed during a live game
  useEffect(() => {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as SavedSession;
      if (saved.room_code && saved.player_token && saved.player_id) {
        setOnlineSession(saved);
        setMyPlayerId(saved.player_id);
        connectOnlineSocket(saved);
      }
    } catch {
      sessionStorage.removeItem(SESSION_KEY);
    }
    return () => {
      closeSocket();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Periodic keep-alive ping during online mode
  useEffect(() => {
    if (connectionStatus !== "connected") return;
    const id = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "ping" }));
      }
    }, 20000);
    return () => window.clearInterval(id);
  }, [connectionStatus]);

  // Fetch final results whenever local game enters completed phase
  useEffect(() => {
    if (
      gameState?.mode === "local" &&
      gameState.phase === "completed" &&
      (!results || results.game_id !== gameState.game_id)
    ) {
      fetchLocalResults(gameState.game_id)
        .then((res) => {
          setResults(res);
          setScreen("results");
        })
        .catch((err) => setError(err instanceof Error ? err.message : "Could not load results."));
    }
  }, [gameState, results]);

  const handleGoHome = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: "leave_room" }));
      } catch {
        // Ignore close race
      }
    }
    closeSocket();
    sessionStorage.removeItem(SESSION_KEY);
    setOnlineSession(null);
    setMyPlayerId(null);
    setGameState(null);
    setResults(null);
    setError(null);
    setScreen("welcome");
  }, [closeSocket]);

  // ------------------------------------------------------------------
  // Local multiplayer handlers
  // ------------------------------------------------------------------

  const handleStartLocalGame = async (config: {
    players: Array<{ name: string }>;
    hero_mode: HeroMode;
    selected_hero_ids: string[];
    auction_mode: AuctionMode;
  }) => {
    setBusy(true);
    setError(null);
    lastLocalConfigRef.current = config;
    try {
      const state = await createLocalGame(config);
      setMyPlayerId(null);
      setResults(null);
      applyPublicState(state);
      setScreen("playing");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach game server. Ensure the backend is running.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLocalCoinTossDone = useCallback(async () => {
    if (!gameState || gameState.mode !== "local" || gameState.phase !== "coin_toss") {
      return;
    }
    try {
      const next = await beginLocalGame(gameState.game_id);
      applyPublicState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start round 1.");
    }
  }, [gameState, applyPublicState]);

  const handleLocalTimeout = useCallback(
    async (roundNumber: number, turnSeq: number) => {
      if (!gameState || gameState.mode !== "local") return;
      try {
        const next = await triggerLocalTimeout(gameState.game_id, {
          round_number: roundNumber,
          turn_seq: turnSeq,
        });
        applyPublicState(next);
        // If server clock was a few milliseconds behind browser, retry once cleanly
        if (
          next.phase === "bidding" &&
          next.round_number === roundNumber &&
          next.turn_seq === turnSeq
        ) {
          window.setTimeout(() => {
            triggerLocalTimeout(gameState.game_id, {
              round_number: roundNumber,
              turn_seq: turnSeq,
            })
              .then(applyPublicState)
              .catch(() => {});
          }, 180);
        }
      } catch {
        // Ignore stale timeout
      }
    },
    [gameState, applyPublicState],
  );

  // ------------------------------------------------------------------
  // Online multiplayer handlers
  // ------------------------------------------------------------------

  const handleCreateOnlineRoom = async (payload: {
    player_name: string;
    hero_mode: HeroMode;
    selected_hero_ids: string[];
    auction_mode: AuctionMode;
  }) => {
    setBusy(true);
    setError(null);
    try {
      const resp = await createOnlineRoom(payload);
      const saved: SavedSession = {
        room_code: resp.room_code,
        player_id: resp.player_id,
        player_token: resp.player_token,
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(saved));
      setOnlineSession(saved);
      setMyPlayerId(resp.player_id);
      applyPublicState(resp.state);
      setScreen("online_lobby");
      connectOnlineSocket(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room.");
    } finally {
      setBusy(false);
    }
  };

  const handleJoinOnlineRoom = async (
    roomCode: string,
    payload: { player_name: string },
  ) => {
    setBusy(true);
    setError(null);
    try {
      const resp = await joinOnlineRoom(roomCode, payload);
      const saved: SavedSession = {
        room_code: resp.room_code,
        player_id: resp.player_id,
        player_token: resp.player_token,
      };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(saved));
      setOnlineSession(saved);
      setMyPlayerId(resp.player_id);
      applyPublicState(resp.state);
      setScreen("online_lobby");
      connectOnlineSocket(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setBusy(false);
    }
  };

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else if (onlineSession) {
      setError("Reconnecting to server… please wait a moment.");
    }
  };

  // ------------------------------------------------------------------
  // Shared bid / pass / replay actions
  // ------------------------------------------------------------------

  const handleBid = async (amount: number, actingPlayerId?: PlayerSlot) => {
    if (!gameState) return;
    const actor = actingPlayerId ?? gameState.current_turn_player_id ?? myPlayerId;
    if (!actor) return;
    setError(null);

    if (gameState.mode === "online") {
      sendWs({
        type: "bid",
        amount,
        round_number: gameState.round_number,
        turn_seq: gameState.turn_seq,
        bid_id: makeBidId(),
      });
      return;
    }

    setBusy(true);
    try {
      const next = await placeLocalBid(gameState.game_id, {
        player_id: actor,
        amount,
        round_number: gameState.round_number,
        turn_seq: gameState.turn_seq,
        bid_id: makeBidId(),
      });
      applyPublicState(next);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "LATE_BID" || err.code === "STALE_TURN" || err.code === "STALE_ROUND")
      ) {
        fetchLocalGame(gameState.game_id).then(applyPublicState).catch(() => {});
      }
      setError(err instanceof Error ? err.message : "Bid rejected.");
    } finally {
      setBusy(false);
    }
  };

  const handleTake = async (actingPlayerId?: PlayerSlot) => {
    if (!gameState) return;
    const actor = actingPlayerId ?? gameState.current_turn_player_id ?? myPlayerId;
    if (!actor) return;
    setError(null);

    if (gameState.mode === "online") {
      sendWs({
        type: "take",
        round_number: gameState.round_number,
        turn_seq: gameState.turn_seq,
      });
      return;
    }

    setBusy(true);
    try {
      const next = await takeLocalOffer(gameState.game_id, {
        player_id: actor,
        round_number: gameState.round_number,
        turn_seq: gameState.turn_seq,
      });
      applyPublicState(next);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "LATE_BID" || err.code === "STALE_TURN" || err.code === "STALE_ROUND")
      ) {
        fetchLocalGame(gameState.game_id).then(applyPublicState).catch(() => {});
      }
      setError(err instanceof Error ? err.message : "Could not take movie.");
    } finally {
      setBusy(false);
    }
  };

  const handlePass = async (actingPlayerId?: PlayerSlot) => {
    if (!gameState) return;
    const actor = actingPlayerId ?? gameState.current_turn_player_id ?? myPlayerId;
    if (!actor) return;
    setError(null);

    if (gameState.mode === "online") {
      sendWs({
        type: "pass",
        round_number: gameState.round_number,
        turn_seq: gameState.turn_seq,
      });
      return;
    }

    setBusy(true);
    try {
      const next = await passLocalTurn(gameState.game_id, {
        player_id: actor,
        round_number: gameState.round_number,
        turn_seq: gameState.turn_seq,
      });
      applyPublicState(next);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "LATE_BID" || err.code === "STALE_TURN" || err.code === "STALE_ROUND")
      ) {
        fetchLocalGame(gameState.game_id).then(applyPublicState).catch(() => {});
      }
      setError(err instanceof Error ? err.message : "Could not pass turn.");
    } finally {
      setBusy(false);
    }
  };

  const handleReplay = () => {
    if (gameState?.mode === "online" && myPlayerId) {
      const currentReady = gameState.players[myPlayerId]?.ready ?? false;
      sendWs({ type: "ready", ready: !currentReady });
      return;
    }
    if (lastLocalConfigRef.current) {
      handleStartLocalGame(lastLocalConfigRef.current);
    } else {
      setScreen("local_setup");
    }
  };

  const handleTogglePause = async () => {
    if (!gameState || gameState.phase !== "bidding") return;
    setError(null);
    if (gameState.mode === "online") {
      sendWs({ type: gameState.is_paused ? "resume_game" : "pause_game" });
      return;
    }
    setBusy(true);
    try {
      const next = gameState.is_paused
        ? await resumeLocalGame(gameState.game_id)
        : await pauseLocalGame(gameState.game_id);
      applyPublicState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update pause state.");
    } finally {
      setBusy(false);
    }
  };

  const showRoundInHeader =
    screen === "playing" &&
    gameState !== null &&
    (gameState.phase === "bidding" || gameState.phase === "round_transition");

  const isHostOnline = Boolean(
    gameState?.mode === "online" &&
      myPlayerId &&
      (gameState.players[myPlayerId]?.is_host || myPlayerId === "player_1"),
  );
  const onlineOrder = gameState?.player_order ?? Object.keys(gameState?.players ?? {});
  const rematchReadyCount =
    gameState?.mode === "online"
      ? onlineOrder.filter((s) => gameState.players[s]?.ready).length
      : 0;

  const opponentId: PlayerSlot | null =
    myPlayerId !== null && gameState
      ? (gameState.player_order ?? Object.keys(gameState.players)).find(
          (id) => id !== myPlayerId,
        ) ?? null
      : null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#0D0D10] text-[#F4F3EF]">
      <Header
        roundNumber={showRoundInHeader ? gameState.round_number : undefined}
        totalRounds={gameState?.total_rounds ?? 10}
        mode={screen === "playing" || screen === "results" || screen === "online_lobby" ? gameState?.mode ?? (screen === "online_lobby" ? "online" : undefined) : undefined}
        auctionMode={
          screen === "playing" || screen === "results" || screen === "online_lobby"
            ? gameState?.auction_mode
            : undefined
        }
        connectionStatus={connectionStatus}
        roomCode={gameState?.room_code}
        onOpenRules={() => setRulesOpen(true)}
        onGoHome={screen !== "welcome" ? handleGoHome : undefined}
      />

      {screen === "welcome" && (
        <WelcomePage
          heroes={heroes}
          onStartLocal={() => {
            setError(null);
            setScreen("local_setup");
          }}
          onStartOnline={() => {
            setError(null);
            setScreen("online_lobby");
          }}
          onOpenRules={() => setRulesOpen(true)}
        />
      )}

      {screen === "local_setup" && (
        <LocalSetupPage
          heroes={heroes}
          loading={busy}
          error={error}
          onBack={() => {
            setError(null);
            setScreen("welcome");
          }}
          onStart={handleStartLocalGame}
        />
      )}

      {screen === "online_lobby" && (
        <OnlineLobbyPage
          heroes={heroes}
          loading={busy}
          error={error}
          roomState={gameState?.mode === "online" ? gameState : null}
          myPlayerId={myPlayerId}
          onBack={handleGoHome}
          onCreateRoom={handleCreateOnlineRoom}
          onJoinRoom={handleJoinOnlineRoom}
          onToggleReady={(ready) => sendWs({ type: "ready", ready })}
          onUpdateConfig={(cfg) =>
            sendWs({
              type: "update_profile",
              ...(cfg.hero_mode !== undefined ? { hero_mode: cfg.hero_mode } : {}),
              ...(cfg.selected_hero_ids !== undefined
                ? { selected_hero_ids: cfg.selected_hero_ids }
                : {}),
              ...(cfg.auction_mode !== undefined ? { auction_mode: cfg.auction_mode } : {}),
            })
          }
          onStartGame={() => sendWs({ type: "start_game" })}
          onKickPlayer={(playerId) => sendWs({ type: "kick_player", player_id: playerId })}
          onLeaveRoom={handleGoHome}
        />
      )}

      {screen === "playing" && gameState && gameState.phase === "coin_toss" && gameState.coin_toss && (
        <CoinToss
          coinToss={gameState.coin_toss}
          player1Name={gameState.players[(gameState.player_order ?? ["player_1"])[0]]?.name ?? "Player 1"}
          player2Name={gameState.players[(gameState.player_order ?? ["player_1", "player_2"])[1]]?.name ?? "Player 2"}
          playerCount={(gameState.player_order ?? Object.keys(gameState.players)).length}
          onComplete={gameState.mode === "local" ? handleLocalCoinTossDone : undefined}
        />
      )}

      {screen === "playing" &&
        gameState &&
        (gameState.phase === "bidding" || gameState.phase === "round_transition") && (
          <AuctionRoomPage
            state={gameState}
            myPlayerId={gameState.mode === "online" ? myPlayerId : null}
            serverClockOffsetMs={serverClockOffsetMs}
            busy={busy}
            errorMessage={error}
            canPause={gameState.mode === "local" || isHostOnline}
            onTogglePause={handleTogglePause}
            onBid={handleBid}
            onTake={handleTake}
            onPass={handlePass}
            onLocalTimeout={handleLocalTimeout}
          />
        )}

      {screen === "results" && results && (
        <ResultsPage
          results={results}
          myPlayerId={myPlayerId}
          isHost={isHostOnline}
          rematchReady={
            gameState?.mode === "online" && myPlayerId
              ? gameState.players[myPlayerId]?.ready ?? false
              : false
          }
          rematchReadyCount={rematchReadyCount}
          rematchTotalCount={onlineOrder.length}
          opponentRematchReady={
            gameState?.mode === "online" && opponentId
              ? gameState.players[opponentId]?.ready ?? false
              : false
          }
          onReplay={handleReplay}
          onStartRematchNow={() => sendWs({ type: "start_game" })}
          onReturnToLobby={() => sendWs({ type: "return_to_lobby" })}
          onHome={handleGoHome}
        />
      )}

      <footer className="mt-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#26262F] bg-[#15151B]/90 px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wide text-[#9C9A94] backdrop-blur-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-[#C9A24B]" />
          made by <span className="font-bold text-[#F4F3EF]">kittynoir</span>
        </span>
      </footer>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
