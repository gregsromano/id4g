import "server-only";

import { absoluteUrl, SITE_URL } from "@/lib/seo";

/**
 * IndexNow: tells Bing (and the other engines that share IndexNow) that a
 * page changed, so it's re-crawled in hours instead of whenever Bing next
 * gets around to it. Bing's index feeds ChatGPT search and Copilot, so this
 * is how a new product or a price change reaches AI answers quickly.
 *
 * The key isn't a secret. IndexNow proves site ownership by fetching it from
 * /<key>.txt (public/33ec43d29efe32a0f40cd2899f8e9f0c.txt), so it has to be
 * public. Changing it means changing that file too.
 *
 * https://www.indexnow.org/documentation
 */
const INDEXNOW_KEY = "33ec43d29efe32a0f40cd2899f8e9f0c";
const ENDPOINT = "https://api.indexnow.org/indexnow";

/**
 * Ping IndexNow with site-relative paths. Never throws: a failed ping must
 * never fail the admin save that triggered it. Production only, so previews
 * and local dev don't tell Bing about URLs on the live domain that didn't
 * change.
 */
export async function pingIndexNow(paths: string[]): Promise<void> {
  if (process.env.VERCEL_ENV !== "production" || paths.length === 0) return;

  const host = new URL(SITE_URL).host;
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key: INDEXNOW_KEY,
        keyLocation: absoluteUrl(`/${INDEXNOW_KEY}.txt`),
        urlList: [...new Set(paths)].map((path) => absoluteUrl(path)),
      }),
      signal: AbortSignal.timeout(5000),
    });
    // 200 and 202 both mean accepted.
    if (!response.ok) {
      console.error("[indexnow] ping rejected", response.status, await response.text());
    }
  } catch (error) {
    console.error("[indexnow] ping failed", error);
  }
}
