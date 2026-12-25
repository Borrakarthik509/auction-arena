interface CountdownRingProps {
  remainingSeconds: number;
  totalSeconds: number;
  active: boolean;
}

export function CountdownRing({
  remainingSeconds,
  totalSeconds,
  active,
}: CountdownRingProps) {
  const clamped = Math.max(0, Math.min(totalSeconds, remainingSeconds));
  const wholeSeconds = Math.ceil(clamped);
  const ratio = totalSeconds > 0 ? clamped / totalSeconds : 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - ratio);

  const isLow = active && wholeSeconds <= 5;
  const strokeColor = !active
    ? "#AEB5C2"
    : isLow
      ? "#E11D48"
      : wholeSeconds <= 10
        ? "#F59E0B"
        : "#9F1239";

  return (
    <div
      className={`relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#E1E5EC] sm:h-24 sm:w-24 ${
        isLow ? "ring-4 ring-rose-100" : "ring-1 ring-slate-200/80"
      }`}
      aria-label={`Timer ${wholeSeconds} seconds remaining`}
    >
      <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84">
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="#C8CFD9"
          strokeWidth="6.5"
        />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          style={{ transition: "stroke-dashoffset 120ms linear, stroke 180ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-mono text-2xl font-bold tabular-nums leading-none sm:text-[26px] ${
            isLow ? "text-rose-600" : "text-zinc-900"
          }`}
        >
          {active ? wholeSeconds : "—"}
        </span>
        <span className="mt-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-600">
          sec
        </span>
      </div>
    </div>
  );
}
