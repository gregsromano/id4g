import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { assertServiceRoleConfigured, getSupabaseAdmin } from "./supabase";

/**
 * Blog articles (table: articles, see migration 20261208000001).
 *
 * Articles are written in Greg's Social Hub app and arrive through
 * /api/blog. This file is the only thing that touches the table: the blog
 * pages read through it and the API route writes through it.
 */

export type Article = {
  slug: string;
  title: string;
  description: string;
  /** Markdown. Rendered by components/Markdown.tsx, never as raw HTML. */
  body: string;
  publishedAt: string;
  updatedAt: string;
};

type ArticleRow = {
  slug: string;
  title: string;
  description: string;
  body: string;
  published_at: string;
  updated_at: string;
};

const COLUMNS = "slug, title, description, body, published_at, updated_at";

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SLUG = 90;
export const MAX_TITLE = 160;
export const MAX_DESCRIPTION = 300;
export const MAX_BODY = 100_000;

function toArticle(row: ArticleRow): Article {
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    body: row.body,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

function fail(context: string, error: { code?: string; message?: string }): never {
  console.error(`[articles] ${context}`, { code: error.code, message: error.message });
  throw new Error(`Failed to ${context}`);
}

/**
 * Whether there is anything to link to. Used by the footer, the site map page
 * and sitemap.xml, which leave the blog out while it is empty.
 *
 * Never throws: it runs in the storefront layout on every page, and a blog
 * hiccup must not take the store down. A failure reads as "no articles".
 */
export async function hasArticles(): Promise<boolean> {
  try {
    assertServiceRoleConfigured();
    const { count, error } = await getSupabaseAdmin()
      .from("articles")
      .select("slug", { count: "exact", head: true });
    if (error) {
      console.error("[articles] count failed", { code: error.code, message: error.message });
      return false;
    }
    return (count ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Newest first. */
export async function listArticles(): Promise<Article[]> {
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("articles")
    .select(COLUMNS)
    .order("published_at", { ascending: false });
  if (error) fail("list articles", error);
  return (data as ArticleRow[]).map(toArticle);
}

export async function getArticle(slug: string): Promise<Article | null> {
  // Checked before the query so a junk address is a plain 404, not a lookup.
  if (!SLUG_RE.test(slug) || slug.length > MAX_SLUG) return null;
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("articles")
    .select(COLUMNS)
    .eq("slug", slug)
    .maybeSingle();
  if (error) fail("load article", error);
  return data ? toArticle(data as ArticleRow) : null;
}

/**
 * Create the article, or replace the one with the same slug. Publishing again
 * keeps the original published_at, so an edit doesn't make an old article
 * look new; only updated_at moves.
 */
export async function saveArticle(input: {
  slug: string;
  title: string;
  description: string;
  body: string;
}): Promise<{ article: Article; created: boolean }> {
  assertServiceRoleConfigured();
  const supabase = getSupabaseAdmin();
  const existing = await getArticle(input.slug);
  const now = new Date().toISOString();

  if (existing) {
    const { data, error } = await supabase
      .from("articles")
      .update({
        title: input.title,
        description: input.description,
        body: input.body,
        updated_at: now,
      })
      .eq("slug", input.slug)
      .select(COLUMNS)
      .single();
    if (error) fail("update article", error);
    return { article: toArticle(data as ArticleRow), created: false };
  }

  const { data, error } = await supabase
    .from("articles")
    .insert({ ...input, published_at: now, updated_at: now })
    .select(COLUMNS)
    .single();
  if (error) fail("create article", error);
  return { article: toArticle(data as ArticleRow), created: true };
}

/** True when a row was removed. */
export async function deleteArticle(slug: string): Promise<boolean> {
  if (!SLUG_RE.test(slug) || slug.length > MAX_SLUG) return false;
  assertServiceRoleConfigured();
  const { data, error } = await getSupabaseAdmin()
    .from("articles")
    .delete()
    .eq("slug", slug)
    .select("slug");
  if (error) fail("delete article", error);
  return (data ?? []).length > 0;
}

// ---------------------------------------------------------------------------
// The publish key
// ---------------------------------------------------------------------------

/**
 * Whether a request carries the publish key (BLOG_PUBLISH_KEY, sent as
 * `Authorization: Bearer <key>`).
 *
 * Fails closed: with the variable unset or shorter than 32 characters,
 * nothing can publish. Both sides are hashed first so timingSafeEqual gets
 * equal-length input whatever was sent.
 *
 * "unconfigured" is reported apart from "denied" so Social Hub can say the
 * site isn't set up rather than that the key is wrong.
 */
export function checkPublishKey(headers: Headers): "ok" | "denied" | "unconfigured" {
  const expected = process.env.BLOG_PUBLISH_KEY ?? "";
  if (expected.length < 32) return "unconfigured";

  const match = /^Bearer\s+(.+)$/i.exec(headers.get("authorization") ?? "");
  if (!match) return "denied";

  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(match[1].trim()), digest(expected)) ? "ok" : "denied";
}
