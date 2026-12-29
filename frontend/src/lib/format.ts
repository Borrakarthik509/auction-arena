import type { Grade } from "../types/game";

export const GRADE_POINTS: Record<Grade, number> = {
  E: 10,
  D: 25,
  C: 40,
  B: 60,
  A: 80,
  S: 100,
};

export const GRADE_BADGE_CLASSES: Record<Grade, string> = {
  S: "bg-[#C9A24B]/18 text-[#E2C275] border-[#C9A24B]/45",
  A: "bg-emerald-500/14 text-emerald-300 border-emerald-500/35",
  B: "bg-emerald-500/10 text-emerald-200/90 border-emerald-400/25",
  C: "bg-zinc-500/15 text-zinc-300 border-zinc-500/35",
  D: "bg-amber-600/14 text-amber-300 border-amber-500/35",
  E: "bg-rose-500/14 text-rose-300 border-rose-500/35",
};

export const HERO_INITIALS: Record<string, string> = {
  prabhas: "PR",
  "allu-arjun": "AA",
  "jr-ntr": "NTR",
  "ram-charan": "RC",
  "mahesh-babu": "MB",
  "pawan-kalyan": "PK",
  chiranjeevi: "CH",
  "nandamuri-balakrishna": "NBK",
  nani: "NN",
  "vijay-deverakonda": "VD",
  "ravi-teja": "RT",
  venkatesh: "VN",
  nagarjuna: "NG",
  "ram-pothineni": "RP",
  "naga-chaitanya": "NC",
  gopichand: "GP",
};

export function makeBidId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `bid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatPts(value: number): string {
  return `${value} ${value === 1 ? "pt" : "pts"}`;
}

export function allocationReasonLabel(reason: string): string {
  switch (reason) {
    case "uncontested_opening":
      return "Opening bid won";
    case "opponent_passed":
      return "Opponent passed";
    case "opponent_timeout":
      return "Timer expired";
    case "opponent_full_free":
      return "Free — opponent full";
    case "fallback_free":
      return "Free — fallback rule";
    case "starter_zero_budget":
      return "Opponent had 0 pts";
    case "solo_take":
      return "Taken for 1 pt";
    case "solo_pass_free":
      return "Passed — given FREE";
    case "unsold_no_bids":
      return "Unsold — no bids";
    case "unsold_all_passed":
      return "Unsold — all passed";
    default:
      return "Won";
  }
}
