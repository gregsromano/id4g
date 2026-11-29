"use client";

import { createContext, useContext, useEffect, useState } from "react";

/**
 * Drop countdowns, shared by the product page (DropPanel), the homepage
 * "Next Drop" section, the banner strip and the shop card.
 */

/**
 * Milliseconds until `iso`, ticking every second; null until mounted. The
 * server can't know the visitor's clock, so nothing time-based renders until
 * the browser takes over (otherwise the HTML and the first paint disagree).
 */
export function useRemaining(iso: string): number | null {
  const target = Date.parse(iso);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return now === null ? null : Math.max(0, target - now);
}

function split(ms: number) {
  return {
    days: Math.floor(ms / 86_400_000),
    hours: Math.floor(ms / 3_600_000) % 24,
    minutes: Math.floor(ms / 60_000) % 60,
    seconds: Math.floor(ms / 1000) % 60,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Big numerals between hairlines: the product page and the homepage section. */
export function CountdownLarge({ launchAt, label }: { launchAt: string; label: string }) {
  const remaining = useRemaining(launchAt);
  const parts = remaining === null ? null : split(remaining);
  const units: { label: string; value: number | null }[] = [
    { label: "Days", value: parts?.days ?? null },
    { label: "Hours", value: parts?.hours ?? null },
    { label: "Min", value: parts?.minutes ?? null },
    { label: "Sec", value: parts?.seconds ?? null },
  ];
  return (
    <div className="grid grid-cols-4" role="timer" aria-label={label}>
      {units.map((unit, index) => (
        <div key={unit.label} className={index === 0 ? "pr-3" : "border-l border-[var(--border)] px-3"}>
          <p className="font-[family-name:var(--font-block)] text-5xl leading-none tabular-nums text-[var(--text-primary)] sm:text-6xl">
            {unit.value === null ? "--" : pad(unit.value)}
          </p>
          <p className="mt-2 text-[10px] uppercase tracking-[0.25em] text-[var(--text-muted)]">
            {unit.label}
          </p>
        </div>
      ))}
    </div>
  );
}

/** One line, "13D 05H 41M 09S": the banner strip and the shop card. */
export function CountdownInline({
  launchAt,
  seconds = true,
}: {
  launchAt: string;
  /** Leave off on small cards, where a ticking digit is busy. */
  seconds?: boolean;
}) {
  const remaining = useRemaining(launchAt);
  if (remaining === null) return <span className="tabular-nums">--</span>;
  const { days, hours, minutes, seconds: secs } = split(remaining);
  const text = [
    days > 0 ? `${days}D` : null,
    `${pad(hours)}H`,
    `${pad(minutes)}M`,
    seconds ? `${pad(secs)}S` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return <span className="tabular-nums">{text}</span>;
}

/**
 * Whether shop cards show a live countdown on coming-soon drops (admin
 * switch, provided by the store layout). Off, they show "Drops Dec 12".
 */
const CardCountdownContext = createContext(false);

export function CardCountdownProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  return <CardCountdownContext.Provider value={enabled}>{children}</CardCountdownContext.Provider>;
}

export function useCardCountdown(): boolean {
  return useContext(CardCountdownContext);
}
