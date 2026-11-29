import type { Metadata } from "next";
import Link from "next/link";

import { SITE_NAME } from "@/lib/seo";
import { VERSES } from "@/lib/verses";

export const metadata: Metadata = {
  alternates: { canonical: "/verses" },
  title: `The Verses Behind the Designs | ${SITE_NAME}`,
  description:
    "The Bible verses behind ID4G Christian streetwear — John 3:16, Psalm 34:18, Ephesians 6:12 and Proverbs 16:20 — and what they mean to artist Greg Romano.",
};

/** Index of the verse pages (see lib/verses.ts). */
export default function VersesPage() {
  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <div className="mx-auto max-w-4xl px-6 py-16 sm:py-24">
        <span className="section-label mb-3">Scripture</span>
        <h1 className="!text-4xl text-[var(--text-primary)] sm:!text-5xl">The Verses</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--text-body)]">
          Every design starts with Scripture. Here are the verses behind the pieces, and what
          they mean to me.
        </p>

        <ul className="mt-12 space-y-4">
          {VERSES.map((verse) => (
            <li key={verse.slug}>
              <Link
                href={`/verses/${verse.slug}`}
                className="block border border-[var(--border)] p-6 transition-colors hover:border-[var(--accent)]"
              >
                <span className="text-xs uppercase tracking-widest text-[var(--text-muted)]">
                  {verse.reference}
                </span>
                <span className="mt-1 block text-xl text-[var(--text-primary)]">{verse.title}</span>
                <span className="mt-2 block text-sm leading-relaxed text-[var(--text-body)]">
                  &ldquo;{verse.text}&rdquo;
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
