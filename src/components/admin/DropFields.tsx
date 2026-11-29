"use client";

import { useState, useSyncExternalStore } from "react";

import { isUpcoming } from "@/lib/drops";
import { formatWhen, isoToLocalInput, localInputToIso, localTimeZoneName } from "@/lib/schedule";
import DateTimeField from "./DateTimeField";
import { useDirty } from "./UnsavedChangesForm";

const inputClass =
  "w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";

/**
 * Launch date and edition size, inside the product editor's main form (saved
 * by its Save button). Like SaleFields, the visible date picker has no name:
 * the browser converts it to an exact ISO moment in a hidden input, so 6 PM
 * typed in California stays 6 PM California on a server that runs in UTC.
 */
export default function DropFields({
  launchAt,
  editionSize,
  waitlistCount,
}: {
  launchAt: string | null;
  editionSize: number | null;
  waitlistCount: number;
}) {
  const dirtyCtx = useDirty();
  const [launchIso, setLaunchIso] = useState(launchAt ?? "");
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  // What is SAVED, i.e. what shoppers see right now. Browser clock only.
  const savedUpcoming = mounted && isUpcoming({ launchAt });
  const savedLaunched = mounted && launchAt !== null && !savedUpcoming;

  return (
    <div>
      {savedUpcoming && launchAt && (
        <p className="mb-4 border-l-2 border-[var(--accent)] pl-3 text-sm text-[var(--text-primary)]">
          <strong className="text-[var(--accent)]">Coming soon</strong> — drops{" "}
          {formatWhen(launchAt)}. Shoppers see a countdown and can tap Notify me; it can&rsquo;t be
          bought until then. {waitlistCount} {waitlistCount === 1 ? "person is" : "people are"}{" "}
          waiting.
        </p>
      )}
      {savedLaunched && launchAt && (
        <p className="mb-4 border-l-2 border-[var(--border)] pl-3 text-sm text-[var(--text-muted)]">
          <strong className="text-[var(--text-primary)]">Launched</strong> {formatWhen(launchAt)}.{" "}
          {waitlistCount > 0
            ? `${waitlistCount} ${waitlistCount === 1 ? "person" : "people"} signed up to be emailed when it dropped.`
            : ""}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
            Launch date{mounted && localTimeZoneName() ? ` (${localTimeZoneName()})` : ""}
          </span>
          <DateTimeField
            label="Launch date"
            value={mounted ? isoToLocalInput(launchIso || null) : ""}
            onChange={(v) => {
              setLaunchIso(localInputToIso(v));
              dirtyCtx?.setDirty(true);
            }}
            className={inputClass}
          />
          <span className="mt-1 block text-xs text-[var(--text-muted)]">
            Blank = on sale now. The product must also be Active to show.
          </span>
        </label>

        <label className="block">
          <span className="mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
            Edition size
          </span>
          <input
            name="edition_size"
            type="number"
            min={1}
            step={1}
            defaultValue={editionSize ?? ""}
            placeholder="Not limited"
            className={inputClass}
          />
          <span className="mt-1 block text-xs text-[var(--text-muted)]">
            Shows &ldquo;Limited edition of N.&rdquo; Only use a number you&rsquo;ll stick to.
          </span>
        </label>
      </div>

      <input type="hidden" name="launch_at" value={launchIso} />
    </div>
  );
}
