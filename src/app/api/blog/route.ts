import { NextRequest, NextResponse } from "next/server";

import {
  checkPublishKey,
  deleteArticle,
  MAX_BODY,
  MAX_DESCRIPTION,
  MAX_SLUG,
  MAX_TITLE,
  saveArticle,
  SLUG_RE,
} from "@/lib/articles";
import { pingIndexNow } from "@/lib/indexnow";
import { clientKey } from "@/lib/rate-limit";
import { absoluteUrl, SITE_NAME } from "@/lib/seo";

/**
 * The door Greg's Social Hub app publishes blog articles through.
 *
 *   GET    /api/blog              check the key (Social Hub's "Test" button)
 *   POST   /api/blog              create an article, or replace the one with the same slug
 *   DELETE /api/blog?slug=<slug>  take an article down
 *
 * Every method needs `Authorization: Bearer <BLOG_PUBLISH_KEY>`. Without the
 * variable set, all of them answer 503 and nothing can be published.
 *
 * CORS is open (`*`) on purpose. Social Hub is a Mac app whose page has no
 * web origin to allow-list, and the key travels in a header the caller must
 * already know, not in a cookie a browser would attach by itself, so another
 * site's script gains nothing from being allowed to call this.
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...CORS, ...extra } });
}

/**
 * Wrong-key attempts per address. A speed bump like the login limiter
 * (per-instance memory); the real defense is the key's length.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_BAD_KEYS = 10;
const badKeys = new Map<string, { count: number; resetAt: number }>();

function authorize(req: NextRequest): NextResponse | null {
  const who = clientKey(req.headers);
  const now = Date.now();
  for (const [k, b] of badKeys) if (b.resetAt <= now) badKeys.delete(k);

  const bucket = badKeys.get(who);
  if (bucket && bucket.count >= MAX_BAD_KEYS) {
    return json({ error: "Too many wrong keys. Try again later." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))),
    });
  }

  const result = checkPublishKey(req.headers);
  if (result === "ok") return null;
  if (result === "unconfigured") {
    return json({ error: "Publishing isn't set up on this site (BLOG_PUBLISH_KEY is missing)." }, 503);
  }
  if (bucket) bucket.count += 1;
  else badKeys.set(who, { count: 1, resetAt: now + WINDOW_MS });
  return json({ error: "That publish key isn't right." }, 401);
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export function GET(req: NextRequest) {
  return authorize(req) ?? json({ ok: true, site: SITE_NAME, blog: absoluteUrl("/blog") });
}

export async function POST(req: NextRequest) {
  const denied = authorize(req);
  if (denied) return denied;

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "The article didn't arrive in a readable form." }, 400);
  }
  const field = (name: string) => {
    const value = (payload as Record<string, unknown> | null)?.[name];
    return typeof value === "string" ? value.trim() : "";
  };
  const slug = field("slug");
  const title = field("title");
  const description = field("description");
  const body = field("body");

  if (!SLUG_RE.test(slug) || slug.length > MAX_SLUG) {
    return json(
      { error: "The web address ending can only use lower-case letters, numbers and hyphens." },
      400,
    );
  }
  if (!title || title.length > MAX_TITLE) {
    return json({ error: `The title must be 1 to ${MAX_TITLE} characters.` }, 400);
  }
  if (description.length > MAX_DESCRIPTION) {
    return json({ error: `The description must be ${MAX_DESCRIPTION} characters or fewer.` }, 400);
  }
  if (!body || body.length > MAX_BODY) {
    return json({ error: "The article is empty or too long." }, 400);
  }
  // Drafts mark facts the writer didn't know as [ADD: ...]. One of those on
  // the live site would be an obvious unfinished page, so it never gets there.
  if (/\[ADD:/i.test(`${title}\n${description}\n${body}`)) {
    return json({ error: "Fill in every [ADD: …] spot before publishing." }, 422);
  }

  try {
    const { article, created } = await saveArticle({ slug, title, description, body });
    const path = `/blog/${article.slug}`;
    await pingIndexNow([path, "/blog"]);
    return json({ ok: true, created, slug: article.slug, url: absoluteUrl(path) });
  } catch {
    return json({ error: "The site couldn't save the article. Try again." }, 500);
  }
}

export async function DELETE(req: NextRequest) {
  const denied = authorize(req);
  if (denied) return denied;

  const slug = req.nextUrl.searchParams.get("slug") ?? "";
  try {
    const removed = await deleteArticle(slug);
    if (removed) await pingIndexNow([`/blog/${slug}`, "/blog"]);
    // Already gone counts as done: the caller wanted it off the site.
    return json({ ok: true, removed });
  } catch {
    return json({ error: "The site couldn't remove the article. Try again." }, 500);
  }
}
