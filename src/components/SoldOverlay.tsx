/**
 * Label for a claimed one-of-one: the original is gone, but a custom version
 * can still be ordered.
 *
 * A strip along the bottom of the photo rather than a full-image overlay: the
 * piece itself is what sells the custom version, and the old darkened
 * overlay with two boxes hid most of it, especially on small cards.
 */
export default function SoldOverlay({ size = "lg" }: { size?: "sm" | "lg" }) {
  const lg = size === "lg";
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-0 bg-black/80 text-center backdrop-blur-[2px] ${
        lg ? "px-4 py-3 sm:py-4" : "px-2 py-1.5"
      }`}
    >
      <p
        className={`font-[family-name:var(--font-block)] uppercase leading-none tracking-[0.2em] text-white ${
          lg ? "text-2xl sm:text-3xl" : "text-base"
        }`}
      >
        Sold
      </p>
      <p
        className={`font-bold uppercase tracking-widest text-[var(--accent)] ${
          lg ? "mt-1.5 text-xs sm:text-sm" : "mt-1 text-[9px] sm:text-[10px]"
        }`}
      >
        Custom version available
      </p>
    </div>
  );
}
