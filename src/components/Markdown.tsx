import Link from "next/link";
import type { ReactNode } from "react";

import { SITE_URL } from "@/lib/seo";

/**
 * Renders a blog article's Markdown as React elements.
 *
 * Deliberately small and deliberately not a library that emits HTML: the
 * article text arrives from outside the site (Social Hub, through /api/blog),
 * and building elements instead of an HTML string means nothing in it can
 * become markup. Text is always a React text node, and a link's address is
 * only used when it is http(s) or a path on this site.
 *
 * Supported, because it is what the articles use: ## and ### headings,
 * paragraphs, bulleted and numbered lists, block quotes, rules, **bold**,
 * *italic*, `code` and [links](address).
 */

/** A path on this site for an address that points at it, else null. */
function internalPath(href: string): string | null {
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  try {
    const url = new URL(href);
    const site = new URL(SITE_URL);
    const bare = (host: string) => host.replace(/^www\./, "");
    if (bare(url.host) === bare(site.host)) return url.pathname + url.search + url.hash;
  } catch {
    // Not an address at all; the caller treats it as plain text.
  }
  return null;
}

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string, keyPrefix: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link;
      const path = internalPath(href);
      if (path) {
        return (
          <Link key={key} href={path} className="text-[var(--accent)] underline underline-offset-4">
            {label}
          </Link>
        );
      }
      if (/^https?:\/\//i.test(href)) {
        return (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--accent)] underline underline-offset-4"
          >
            {label}
          </a>
        );
      }
      // Any other scheme (javascript:, data:, mailto:...) is shown as text.
      return label;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

type Block =
  | { type: "h2" | "h3" | "p" | "quote"; text: string }
  | { type: "ul" | "ol"; items: string[] }
  | { type: "hr" };

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;
  let quote: string[] = [];

  const flush = () => {
    if (paragraph.length) blocks.push({ type: "p", text: paragraph.join(" ") });
    if (list) blocks.push(list);
    if (quote.length) blocks.push({ type: "quote", text: quote.join(" ") });
    paragraph = [];
    list = null;
    quote = [];
  };

  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const quoted = /^>\s?(.*)$/.exec(line);

    if (!line.trim()) {
      flush();
    } else if (heading) {
      flush();
      // The page already has the one h1 (the title), so # and ## both become
      // h2 and everything deeper becomes h3.
      blocks.push({ type: heading[1].length <= 2 ? "h2" : "h3", text: heading[2].trim() });
    } else if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
      flush();
      blocks.push({ type: "hr" });
    } else if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      if (!list || list.type !== type) {
        flush();
        list = { type, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]);
    } else if (quoted) {
      if (!quote.length) flush();
      quote.push(quoted[1]);
    } else {
      if (list || quote.length) flush();
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks;
}

export default function Markdown({ source }: { source: string }) {
  return (
    <div className="space-y-5 text-lg leading-relaxed text-[var(--text-body)]">
      {parse(source).map((block, i) => {
        const key = `b${i}`;
        switch (block.type) {
          case "h2":
            return (
              <h2 key={key} className="!mt-12 !text-2xl text-[var(--text-primary)] sm:!text-3xl">
                {inline(block.text, key)}
              </h2>
            );
          case "h3":
            return (
              <h3 key={key} className="!mt-8 text-xl font-bold text-[var(--text-primary)]">
                {inline(block.text, key)}
              </h3>
            );
          case "ul":
            return (
              <ul key={key} className="list-disc space-y-2 pl-6">
                {block.items.map((item, j) => (
                  <li key={`${key}-${j}`}>{inline(item, `${key}-${j}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={key} className="list-decimal space-y-2 pl-6">
                {block.items.map((item, j) => (
                  <li key={`${key}-${j}`}>{inline(item, `${key}-${j}`)}</li>
                ))}
              </ol>
            );
          case "quote":
            return (
              <blockquote key={key} className="border-l-2 border-[var(--accent)] pl-6">
                {inline(block.text, key)}
              </blockquote>
            );
          case "hr":
            return <hr key={key} className="border-[var(--border)]" />;
          default:
            return <p key={key}>{inline(block.text, key)}</p>;
        }
      })}
    </div>
  );
}
