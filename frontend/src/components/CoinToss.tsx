import { useEffect, useState } from "react";
import type { CoinTossState } from "../types/game";

interface CoinTossProps {
  coinToss: CoinTossState;
  player1Name: string;
  player2Name: string;
  playerCount?: number;
  onComplete?: () => void;
  durationMs?: number;
}

export function CoinToss({
  coinToss,
  player1Name,
  player2Name,
  playerCount = 2,
  onComplete,
  durationMs = 2100,
}: CoinTossProps) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const revealTimer = window.setTimeout(() => setRevealed(true), 1200);
    const doneTimer = onComplete
      ? window.setTimeout(() => onComplete(), durationMs)
      : undefined;
    return () => {
      window.clearTimeout(revealTimer);
      if (doneTimer !== undefined) window.clearTimeout(doneTimer);
    };
  }, [durationMs, onComplete, coinToss.result]);

  const isHeads = coinToss.result === "heads";
  const isTwoPlayer = playerCount === 2;

  return (
    <div className="mx-auto flex min-h-[65dvh] max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C9A24B]">
        {isTwoPlayer ? "Opening Coin Toss" : `Opening Draw · ${playerCount} Players`}
      </p>
      <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F4F3EF]">
        Deciding who opens Round 1
      </h2>
      {isTwoPlayer && (
        <p className="mt-2 text-sm text-[#B4B2AC]">
          Heads: <span className="font-semibold text-emerald-400">{player1Name}</span>
          <span className="mx-2 text-[#3A3A47]">·</span>
          Tails: <span className="font-semibold text-[#DFC072]">{player2Name}</span>
        </p>
      )}

      <div className="coin-stage my-10">
        <div
          className={`coin-body h-32 w-32 ${
            isHeads ? "coin-spin-heads" : "coin-spin-tails"
          }`}
        >
          <div className="coin-face flex flex-col items-center justify-center rounded-full border-2 border-emerald-500/45 bg-[#17171D] shadow-xl">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
              {isTwoPlayer ? "Heads" : "Draw"}
            </span>
            <span className="mt-1 text-2xl font-bold text-[#F4F3EF]">
              {isTwoPlayer ? "H" : "★"}
            </span>
          </div>
          <div className="coin-face coin-face-back flex flex-col items-center justify-center rounded-full border-2 border-[#C9A24B]/55 bg-[#17171D] shadow-xl">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#C9A24B]">
              {isTwoPlayer ? "Tails" : "Start"}
            </span>
            <span className="mt-1 text-2xl font-bold text-[#F4F3EF]">
              {isTwoPlayer ? "T" : "1"}
            </span>
          </div>
        </div>
      </div>

      <div className="min-h-[68px]">
        {revealed ? (
          <div className="animate-fade-up rounded-2xl border border-[#C9A24B]/35 bg-[#17171D] px-6 py-4">
            {isTwoPlayer && (
              <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#C9A24B]">
                {isHeads ? "Heads" : "Tails"}
              </p>
            )}
            <p className="mt-1 text-base font-semibold text-[#F4F3EF]">
              {coinToss.starting_player_name} opens bidding at 1 pt
            </p>
          </div>
        ) : (
          <p className="text-sm font-medium text-[#7F7E79]">
            {isTwoPlayer ? "Tossing coin…" : "Drawing first bidder…"}
          </p>
        )}
      </div>
    </div>
  );
}
