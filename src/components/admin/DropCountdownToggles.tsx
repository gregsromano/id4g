"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { setDropCountdownAction } from "@/app/(admin)/admin/products/actions";
import type { DropCountdownSettings, DropCountdownSpot } from "@/lib/settings";

const SPOTS: { spot: DropCountdownSpot; title: string; on: string; off: string }[] = [
  {
    spot: "home",
    title: "Homepage “Next Drop” section",
    on: "A section near the top of the homepage shows the next drop with a big countdown and a Notify me signup.",
    off: "The homepage doesn't feature the next drop.",
  },
  {
    spot: "banner",
    title: "Countdown in the top banner",
    on: "The strip under the menu shows “Next drop · name · 3D 05H 41M” on every page, in place of your banner message.",
    off: "The strip shows your normal banner message.",
  },
  {
    spot: "card",
    title: "Countdown on the shop card",
    on: "The drop's photo in the shop shows a live “Drops in 3D 05H 41M”.",
    off: "The drop's photo in the shop shows “Drops Dec 12”.",
  },
];

/**
 * On/off switches for where the next drop's countdown shows. Optimistic like
 * the other admin switches, rolling back if the save fails. The drop's own
 * product page always has its countdown; these are the extra spots, and they
 * only appear while a drop is actually coming.
 */
export default function DropCountdownToggles({ settings }: { settings: DropCountdownSettings }) {
  const [state, setState] = useState(settings);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function toggle(spot: DropCountdownSpot) {
    const next = !state[spot];
    setState((prev) => ({ ...prev, [spot]: next }));
    setError(null);
    startTransition(async () => {
      const result = await setDropCountdownAction(spot, next);
      if (result && "error" in result) {
        setState((prev) => ({ ...prev, [spot]: !next }));
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {SPOTS.map(({ spot, title, on, off }) => (
        <div key={spot} className="flex items-start justify-between gap-6">
          <div>
            <h3 className="!text-base !normal-case text-[var(--text-primary)]">{title}</h3>
            <p className="mt-1 max-w-prose text-sm text-[var(--text-muted)]">{state[spot] ? on : off}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={state[spot]}
            aria-label={title}
            onClick={() => toggle(spot)}
            disabled={pending}
            className={`relative mt-1 h-11 w-[72px] shrink-0 border transition-colors disabled:opacity-50 ${
              state[spot] ? "border-[var(--accent)] bg-[var(--accent)]/20" : "border-[var(--border)] bg-transparent"
            }`}
          >
            <span
              className={`absolute top-1/2 h-8 w-8 -translate-y-1/2 transition-all ${
                state[spot] ? "left-[34px] bg-[var(--accent)]" : "left-1 bg-[var(--text-muted)]"
              }`}
            />
          </button>
        </div>
      ))}
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
