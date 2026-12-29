import { useEffect } from "react";
import { X } from "lucide-react";
import { GRADE_BADGE_CLASSES, GRADE_POINTS } from "../lib/format";
import type { Grade } from "../types/game";

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

const ORDERED_GRADES: Grade[] = ["S", "A", "B", "C", "D", "E"];

export function RulesModal({ open, onClose }: RulesModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-[4px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up overscroll-contain max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#2A2A34] bg-[#15151A] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:animate-pop-in sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#3A3A47] sm:hidden" />
        <div className="flex items-start justify-between gap-4 border-b border-[#24242E] pb-4">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C9A24B]">
              Telugu Movie Auction
            </p>
            <h2
              id="rules-modal-title"
              className="mt-0.5 text-lg font-bold tracking-tight text-[#F4F3EF]"
            >
              Game Rules
            </h2>
            <p className="mt-0.5 text-xs text-[#9C9A94]">
              Local Play or Multiplayer (Classic Auction &amp; Open Auction). Highest secret-grade total wins.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#2C2C36] bg-[#1C1C24] text-[#9C9A94] transition hover:border-[#C9A24B]/45 hover:text-[#F4F3EF]"
            aria-label="Close rules"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm text-[#B4B2AC]">
          <section className="space-y-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C9A24B]">
              Game Hierarchy &amp; Setup
            </h3>
            <ul className="space-y-1.5 text-[13px] leading-relaxed">
              <li>
                • <strong className="text-[#F4F3EF]">Local Play:</strong> 2 to 20 players on one shared device using classic rules (Single-Hero or Multi-Hero pool).
              </li>
              <li>
                • <strong className="text-[#F4F3EF]">Multiplayer:</strong> Create or join an online room (2–20 players) and choose <strong className="text-[#F4F3EF]">Classic Auction</strong> or <strong className="text-[#F4F3EF]">Open Auction</strong> inside the lobby.
              </li>
              <li>
                • Each player starts with <strong className="text-[#F4F3EF]">25 auction points</strong> and can own up to <strong className="text-[#F4F3EF]">5 movies</strong> (<code className="font-mono text-xs text-[#DFC072]">players × 5 &lt; pool size</code> required in Classic).
              </li>
              <li>
                • Shared films across heroes (e.g., <em>RRR</em>, <em>Varsham</em>, <em>Manam</em>) are deduplicated so no movie appears twice.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C9A24B]">
              Bidding Flow
            </h3>
            <ul className="space-y-1.5 text-[13px] leading-relaxed">
              <li>
                • <strong className="text-[#F4F3EF]">Classic Auction (2 players):</strong> Coin toss decides Movie 1 starter; turns alternate with <strong className="text-[#F4F3EF]">30 seconds</strong> per turn.
              </li>
              <li>
                • <strong className="text-[#F4F3EF]">Classic Auction (3–20 players):</strong> Open bidding — anyone eligible can bid anytime with a <strong className="text-[#F4F3EF]">20-second</strong> clock after each bid.
              </li>
              <li>
                • <strong className="text-[#F4F3EF]">Open Auction (Multiplayer sub-mode):</strong> Bid freely. No assigned starter. Unsold movies are allowed. There is no coin toss, no designated starting bidder, and no forced opening bid — any eligible player can place the first bid (min 1 pt) or pass, with a <strong className="text-[#F4F3EF]">20-second</strong> clock.
              </li>
              <li>
                • Minimum raise is <strong className="text-[#F4F3EF]">+1 point</strong>; larger jumps are allowed up to your remaining purse. No borrowing or negative balances.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C9A24B]">
              Allocations, Player Status &amp; Tie-Breaks
            </h3>
            <ul className="space-y-1.5 text-[13px] leading-relaxed">
              <li>
                • <strong className="text-[#F4F3EF]">Classic 2-player:</strong> Once one player reaches 5/5 movies, remaining movies go <strong className="text-emerald-300">FREE</strong> to the opponent. If only one player has points left, they choose <strong className="text-[#F4F3EF]">TAKE (1 pt)</strong> or <strong className="text-[#F4F3EF]">PASS</strong> (gives the movie <strong className="text-emerald-300">FREE</strong> to the zero-budget opponent). Fallback completes both at 5 movies if neither can bid.
              </li>
              <li>
                • <strong className="text-[#F4F3EF]">Classic 3–20 player:</strong> TAKE/PASS and fallback are disabled. Reaching <strong className="text-[#F4F3EF]">0 pts</strong> before 5 movies marks that player <strong className="text-slate-300">Frozen</strong> permanently (no bidding, no free movies). Incomplete collections are valid in results.
              </li>
              <li>
                • <strong className="text-[#F4F3EF]">Open Auction:</strong> If nobody bids before the timer expires or all eligible players pass, the movie is marked <strong className="text-[#F4F3EF]">UNSOLD</strong> with 0 pts deducted. Reaching 0 pts marks a player <strong className="text-rose-300">Eliminated</strong>; reaching 5/5 marks them <strong className="text-emerald-300">Collection Complete</strong>. No free, fallback, or TAKE/PASS allocations ever occur, and incomplete collections are valid.
              </li>
              <li>
                • Higher combined score (max 500) wins. Ties break by <strong className="text-[#F4F3EF]">remaining purse</strong>, then draw.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C9A24B]">
              Secret Grade Scale (Revealed at End)
            </h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {ORDERED_GRADES.map((grade) => (
                <div
                  key={grade}
                  className={`flex flex-col items-center rounded-xl border px-2 py-2 ${GRADE_BADGE_CLASSES[grade]}`}
                >
                  <span className="font-mono text-sm font-bold">{grade}</span>
                  <span className="font-mono text-[11px] font-semibold">
                    {GRADE_POINTS[grade]}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 h-11 w-full rounded-xl bg-[#C9A24B] text-sm font-bold text-[#11100B] transition hover:bg-[#D8B767] active:scale-[0.98]"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
