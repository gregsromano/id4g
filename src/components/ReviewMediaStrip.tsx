"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";

export type ReviewMediaView = { path: string; kind: "image" | "video"; url: string };

/**
 * A review's photos and clip as small thumbnails; tapping one opens it full
 * size (videos play there). Used on product pages and in /admin/reviews,
 * where `onRemove` adds a Remove button under each thumbnail.
 *
 * Nothing is drawn on top of a thumbnail: a video says "Play" under it
 * instead of a play icon over the picture.
 */
export default function ReviewMediaStrip({
  media,
  authorName,
  onRemove,
  removing,
}: {
  media: ReviewMediaView[];
  authorName: string;
  onRemove?: (path: string) => void;
  removing?: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    if (open === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : (i + 1) % media.length));
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : (i - 1 + media.length) % media.length));
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close, media.length]);

  if (media.length === 0) return null;
  const current = open === null ? null : media[open];

  return (
    <>
      <ul className="mt-4 flex flex-wrap gap-3">
        {media.map((m, i) => (
          <li key={m.path} className="w-20 sm:w-24">
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={`Open ${m.kind === "video" ? "video" : "photo"} ${i + 1} from ${authorName}`}
              className="relative block h-20 w-20 overflow-hidden border border-[var(--border)] bg-[var(--bg-section-alt)] sm:h-24 sm:w-24"
            >
              {m.kind === "image" ? (
                <Image src={m.url} alt="" fill sizes="96px" className="object-cover" />
              ) : (
                <video
                  // #t= asks for a frame just past the start, so the
                  // thumbnail isn't a black first frame.
                  src={`${m.url}#t=0.1`}
                  muted
                  playsInline
                  preload="metadata"
                  className="pointer-events-none h-full w-full object-cover"
                />
              )}
            </button>
            {m.kind === "video" && (
              <button
                type="button"
                onClick={() => setOpen(i)}
                className="mt-1 text-xs uppercase tracking-widest text-[var(--text-muted)] hover:text-[var(--accent)]"
              >
                ▶ Play
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                disabled={removing}
                onClick={() => onRemove(m.path)}
                className="mt-1 block min-h-[44px] text-xs uppercase tracking-widest text-red-400 disabled:opacity-40"
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      {current && open !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${current.kind === "video" ? "Video" : "Photo"} from ${authorName}`}
          className="fixed inset-0 z-[100] flex flex-col bg-black"
          onClick={close}
        >
          <div className="flex shrink-0 items-center justify-between px-4 py-3 text-white">
            <span className="text-xs uppercase tracking-widest text-white/70">
              {authorName}
              {media.length > 1 ? ` · ${open + 1} of ${media.length}` : ""}
            </span>
            <button
              type="button"
              onClick={close}
              className="min-h-[44px] min-w-[44px] text-xs uppercase tracking-widest text-white"
            >
              Close
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
            {current.kind === "image" ? (
              // Full size, any aspect: a plain img keeps the photo's own shape.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={current.url} alt={`Photo from ${authorName}`} className="max-h-full max-w-full object-contain" />
            ) : (
              <video
                key={current.path}
                src={current.url}
                controls
                autoPlay
                playsInline
                className="max-h-full max-w-full"
              />
            )}
          </div>
          {media.length > 1 ? (
            <div className="flex shrink-0 justify-center gap-8 py-3" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setOpen((open - 1 + media.length) % media.length)}
                className="min-h-[44px] px-4 text-xs uppercase tracking-widest text-white"
              >
                ← Previous
              </button>
              <button
                type="button"
                onClick={() => setOpen((open + 1) % media.length)}
                className="min-h-[44px] px-4 text-xs uppercase tracking-widest text-white"
              >
                Next →
              </button>
            </div>
          ) : (
            <div className="h-4 shrink-0" />
          )}
        </div>
      )}
    </>
  );
}
