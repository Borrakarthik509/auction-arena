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
    ? "#3A3A47"
    : isLow
      ? "#EF4444"
      : wholeSeconds <= 10
        ? "#D97706"
        : "#C9A24B";

  return (
    <div
      className={`relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#111115] transition-colors sm:h-24 sm:w-24 ${
        isLow
          ? "ring-2 ring-rose-500/40"
          : active
            ? "ring-1 ring-[#2E2E3A]"
            : "ring-1 ring-[#23232C] opacity-75"
      }`}
      aria-label={`Timer ${wholeSeconds} seconds remaining`}
    >
      <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84">
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="#23232C"
          strokeWidth="5.5"
        />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          style={{ transition: "stroke-dashoffset 120ms linear, stroke 180ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-mono text-2xl font-bold tabular-nums leading-none sm:text-[26px] ${
            isLow ? "text-rose-400" : active ? "text-[#F4F3EF]" : "text-[#7F7E79]"
          }`}
        >
          {active ? wholeSeconds : "—"}
        </span>
        <span className="mt-0.5 font-mono text-[9px] font-medium uppercase tracking-wider text-[#7F7E79]">
          sec
        </span>
      </div>
    </div>
  );
}
