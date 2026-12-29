import { Check } from "lucide-react";
import { HERO_INITIALS } from "../lib/format";
import type { HeroInfo } from "../types/game";

interface HeroCardProps {
  hero: HeroInfo;
  selected: boolean;
  accent?: "gold" | "emerald" | "ink";
  onSelect: (heroId: string) => void;
}

const ACCENT_STYLES = {
  gold: {
    selected: "border-[#C9A24B]/70 bg-[#C9A24B]/10",
    badge: "bg-[#C9A24B] text-[#11100B]",
    check: "bg-[#C9A24B] text-[#11100B]",
  },
  emerald: {
    selected: "border-emerald-500/55 bg-emerald-500/10",
    badge: "bg-emerald-500 text-[#071510]",
    check: "bg-emerald-500 text-[#071510]",
  },
  ink: {
    selected: "border-[#C9A24B]/70 bg-[#C9A24B]/10",
    badge: "bg-[#C9A24B] text-[#11100B]",
    check: "bg-[#C9A24B] text-[#11100B]",
  },
};

export function HeroCard({ hero, selected, accent = "gold", onSelect }: HeroCardProps) {
  const styles = ACCENT_STYLES[accent];
  const initials = HERO_INITIALS[hero.id] ?? hero.name.slice(0, 2).toUpperCase();

  return (
    <button
      type="button"
      onClick={() => onSelect(hero.id)}
      aria-pressed={selected}
      className={`group flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition active:scale-[0.985] ${
        selected
          ? styles.selected
          : "border-[#26262F] bg-[#18181E] hover:border-[#3A3A47] hover:bg-[#1D1D25]"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold tracking-tight transition ${
            selected
              ? styles.badge
              : "bg-[#23232C] text-[#B4B2AC] group-hover:text-[#F4F3EF]"
          }`}
        >
          {initials}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#F4F3EF]">{hero.name}</p>
          <p className="font-mono text-[11px] text-[#7F7E79]">{hero.movie_count} films</p>
        </div>
      </div>

      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
          selected ? `${styles.check} border-transparent` : "border-[#3C3C48] bg-transparent"
        }`}
      >
        {selected && <Check className="h-3 w-3 stroke-[3]" />}
      </span>
    </button>
  );
}
