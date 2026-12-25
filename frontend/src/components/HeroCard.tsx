import { Check } from "lucide-react";
import { HERO_INITIALS } from "../lib/format";
import type { HeroInfo } from "../types/game";

interface HeroCardProps {
  hero: HeroInfo;
  selected: boolean;
  accent?: "teal" | "indigo" | "ink";
  onSelect: (heroId: string) => void;
}

const ACCENT_STYLES = {
  teal: {
    selected: "border-emerald-700 bg-emerald-100/60/70 ring-1 ring-emerald-700/25",
    badge: "bg-emerald-700 text-white",
    check: "bg-emerald-700 text-white",
  },
  indigo: {
    selected: "border-rose-800 bg-rose-100/60 ring-1 ring-rose-700/25",
    badge: "bg-rose-800 text-white",
    check: "bg-rose-800 text-white",
  },
  ink: {
    selected: "border-rose-800 bg-rose-100/55 ring-1 ring-rose-700/25",
    badge: "bg-gradient-to-br from-rose-800 to-rose-950 text-white",
    check: "bg-rose-800 text-white",
  },
};

export function HeroCard({ hero, selected, accent = "ink", onSelect }: HeroCardProps) {
  const styles = ACCENT_STYLES[accent];
  const initials = HERO_INITIALS[hero.id] ?? hero.name.slice(0, 2).toUpperCase();

  return (
    <button
      type="button"
      onClick={() => onSelect(hero.id)}
      aria-pressed={selected}
      className={`group flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition active:scale-[0.98] ${
        selected
          ? styles.selected
          : "border-zinc-400/50 bg-[#ECEFF4] hover:border-rose-400/70 hover:bg-rose-100/35"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-[11px] font-bold tracking-tight transition ${
            selected ? styles.badge : "bg-[#D6DBE3] text-zinc-600 group-hover:bg-rose-200/70 group-hover:text-rose-800"
          }`}
        >
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-zinc-900">{hero.name}</p>
          <p className="font-mono text-[11px] text-zinc-600">
            {hero.movie_count} films
          </p>
        </div>
      </div>

      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
          selected
            ? `${styles.check} border-transparent`
            : "border-zinc-400/70 bg-[#ECEFF4]"
        }`}
      >
        {selected && <Check className="h-3 w-3 stroke-[3]" />}
      </span>
    </button>
  );
}
