import { X } from "lucide-react";
import { GRADE_BADGE_CLASSES, GRADE_POINTS } from "../lib/format";
import type { Grade } from "../types/game";

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

const ORDERED_GRADES: Grade[] = ["S", "A", "B", "C", "D", "E"];

export function RulesModal({ open, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      onClick={onClose}
    >
      <div
        className="animate-pop-in max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#C4CAD4] bg-[#ECEFF4] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="rules-modal-title"
              className="text-lg font-bold tracking-tight text-[#141413]"
            >
              Game Rules
            </h2>
            <p className="mt-0.5 text-sm text-[#5F5C56]">
              Two players. Ten secret-grade Telugu films. Highest total wins.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#C4CAD4] text-[#5F5C56] transition hover:bg-[#D6DBE3] hover:text-[#141413]"
            aria-label="Close rules"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm text-[#5F5C56]">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
              Setup &amp; Pool
            </h3>
            <ul className="space-y-1.5 leading-relaxed">
              <li>• Play with <strong className="text-[#141413]">2 to 20 players</strong> in either <strong className="text-[#141413]">Single-Hero</strong> or <strong className="text-[#141413]">Multi-Hero</strong> mode.</li>
              <li>• Each player starts with <strong className="text-[#141413]">25 auction points</strong> and finishes with <strong className="text-[#141413]">5 movies</strong> (<code className="font-mono text-xs">players × 5 &lt; pool size</code> required to start).</li>
              <li>• Shared films across heroes (e.g., <em>RRR</em>, <em>Varsham</em>, <em>Manam</em>) are deduplicated so no movie appears twice.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
              Bidding Flow
            </h3>
            <ul className="space-y-1.5 leading-relaxed">
              <li>• A virtual coin toss decides who starts Movie 1; starting player alternates every movie.</li>
              <li>• <strong>2 players:</strong> turn-based bidding with <strong className="text-[#141413]">30 seconds</strong> per turn.</li>
              <li>• <strong>3–20 players:</strong> <strong className="text-[#141413]">Open bidding</strong> — anyone can bid at any time (non-sequential)! After each bid, a <strong className="text-[#141413]">20-second</strong> clock decides the winner.</li>
              <li>• Minimum raise is <strong className="text-[#141413]">+1 point</strong>; larger jumps are allowed up to your remaining budget.</li>
              <li>• No borrowing or negative balances. If you can’t raise, you must pass.</li>
              <li>• Passing or timing out awards the movie to the highest bidder (uncontested opening wins at 1 pt).</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
              Free Allocation, Freezing &amp; Tie-Breaks
            </h3>
            <ul className="space-y-1.5 leading-relaxed">
              <li>• <strong className="text-[#141413]">2-player mode:</strong> Once one player owns 5 movies, remaining movies go <strong className="text-[#141413]">FREE</strong> to the opponent. If only one player has points left, they must choose <strong className="text-[#141413]">TAKE (1 pt)</strong> or <strong className="text-[#141413]">PASS</strong> (gives the movie <strong className="text-[#141413]">FREE</strong> to the zero-budget opponent). If neither can bid, fallback allocation completes both collections at 5 movies each.</li>
              <li>• <strong className="text-[#141413]">3–20 player mode:</strong> TAKE/PASS and fallback allocation are disabled. Reaching <strong className="text-[#141413]">0 pts</strong> before 5 movies <strong className="text-[#141413]">permanently freezes</strong> that player’s collection (no bidding, no free movies, no further play). Incomplete collections are valid in final results; only players reaching 5 movies leave because their collection is full.</li>
              <li>• Higher combined score (max 500) wins. Ties break by <strong className="text-[#141413]">remaining unspent budget</strong>, then draw.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#141413]">
              Secret Grade Scale (Revealed at End)
            </h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {ORDERED_GRADES.map((grade) => (
                <div
                  key={grade}
                  className={`flex flex-col items-center rounded-xl border px-2 py-2 ${GRADE_BADGE_CLASSES[grade]}`}
                >
                  <span className="text-sm font-extrabold">{grade}</span>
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
          className="mt-6 h-11 w-full rounded-xl bg-[#141413] text-sm font-semibold text-white transition hover:bg-[#2a2a28]"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
