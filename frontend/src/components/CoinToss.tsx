import { useEffect, useState } from "react";
import type { CoinTossState } from "../types/game";

interface CoinTossProps {
  coinToss: CoinTossState;
  player1Name: string;
  player2Name: string;
  playerCount?: number;
  /** Called once the coin animation & reveal finish (local mode triggers /begin). */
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
    <div className="mx-auto flex min-h-[65vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#8E8A82]">
        {isTwoPlayer ? "Opening Coin Toss" : `Opening Draw · ${playerCount} Players`}
      </p>
      <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#141413]">
        Deciding who opens Movie 1
      </h2>
      {isTwoPlayer && (
        <p className="mt-2 text-sm text-[#5F5C56]">
          Heads: <span className="font-semibold text-[#0F766E]">{player1Name}</span>
          <span className="mx-2 text-[#D1CCC0]">·</span>
          Tails: <span className="font-semibold text-rose-800">{player2Name}</span>
        </p>
      )}

      <div className="coin-stage my-10">
        <div
          className={`coin-body h-32 w-32 ${
            isHeads ? "coin-spin-heads" : "coin-spin-tails"
          }`}
        >
          <div className="coin-face flex flex-col items-center justify-center rounded-full border-4 border-[#0F766E]/25 bg-[#ECEFF4] shadow-lg">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#0F766E]">
              {isTwoPlayer ? "Heads" : "Draw"}
            </span>
            <span className="mt-1 text-2xl font-extrabold text-[#141413]">
              {isTwoPlayer ? "H" : "★"}
            </span>
          </div>
          <div className="coin-face coin-face-back flex flex-col items-center justify-center rounded-full border-4 border-rose-800/25 bg-[#ECEFF4] shadow-lg">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-rose-800">
              {isTwoPlayer ? "Tails" : "Start"}
            </span>
            <span className="mt-1 text-2xl font-extrabold text-[#141413]">
              {isTwoPlayer ? "T" : "1"}
            </span>
          </div>
        </div>
      </div>

      <div className="min-h-[68px]">
        {revealed ? (
          <div className="animate-fade-up rounded-2xl border border-[#C4CAD4] bg-[#ECEFF4] px-6 py-4 shadow-sm">
            {isTwoPlayer && (
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#B45309]">
                {isHeads ? "Heads" : "Tails"}
              </p>
            )}
            <p className="mt-1 text-base font-bold text-[#141413]">
              {coinToss.starting_player_name} starts the opening bid at 1 pt
            </p>
          </div>
        ) : (
          <p className="text-sm font-medium text-[#8E8A82]">
            {isTwoPlayer ? "Tossing coin…" : "Drawing first bidder…"}
          </p>
        )}
      </div>
    </div>
  );
}
