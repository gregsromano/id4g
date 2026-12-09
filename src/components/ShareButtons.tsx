"use client";

import { useState, useSyncExternalStore } from "react";

import { trackShare } from "@/lib/analytics";

/** Whether a browser can share never changes while the page is open. */
const noSubscription = () => () => {};

/**
 * Share row for a product or a blog article.
 *
 * Plain links to each network's own share page, not their embedded widgets:
 * those load third-party scripts that track every visitor whether or not
 * they share anything, and slow the page down for all of them.
 *
 * "Share" opens the phone's own share sheet (Messages, Instagram, AirDrop...)
 * and only appears where the browser has one, which in practice means phones.
 * It can't be known on the server, so it appears once the page is running.
 */
export default function ShareButtons({
  url,
  title,
  image,
  kind,
  id,
}: {
  /** Absolute address of the page being shared. */
  url: string;
  title: string;
  /** Absolute image address; Pinterest needs one, so its button hides without it. */
  image?: string;
  kind: "product" | "article";
  /** The product or article slug, for analytics. */
  id: string;
}) {
  // False on the server and during hydration, then the browser's real answer.
  const canNativeShare = useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === "function",
    () => false,
  );
  const [copied, setCopied] = useState(false);

  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const networks: { name: string; href: string }[] = [
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { name: "X", href: `https://twitter.com/intent/tweet?url=${u}&text=${t}` },
    ...(image
      ? [
          {
            name: "Pinterest",
            href: `https://pinterest.com/pin/create/button/?url=${u}&media=${encodeURIComponent(image)}&description=${t}`,
          },
        ]
      : []),
    { name: "Email", href: `mailto:?subject=${t}&body=${u}` },
  ];

  async function nativeShare() {
    try {
      await navigator.share({ title, url });
      trackShare("native", kind, id);
    } catch {
      // Closing the share sheet without choosing rejects; nothing to do.
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      trackShare("copy_link", kind, id);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (old browser, or not a secure page): show the
      // address so it can still be copied by hand.
      window.prompt("Copy this link:", url);
    }
  }

  const item =
    "text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]";

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-share>
      <span className="text-xs font-bold uppercase tracking-widest text-[var(--text-body)]">
        Share
      </span>
      {canNativeShare && (
        <button type="button" onClick={nativeShare} className={item}>
          Send&hellip;
        </button>
      )}
      <button type="button" onClick={copyLink} className={item} aria-live="polite">
        {copied ? "Link copied" : "Copy link"}
      </button>
      {networks.map((network) => (
        <a
          key={network.name}
          href={network.href}
          // mailto opens the mail app; a new tab would be left blank behind it.
          {...(network.name === "Email" ? {} : { target: "_blank", rel: "noopener noreferrer" })}
          onClick={() => trackShare(network.name.toLowerCase(), kind, id)}
          className={item}
        >
          {network.name}
        </a>
      ))}
    </div>
  );
}
