import { listArticles } from "@/lib/articles";
import { isUpcoming } from "@/lib/drops";
import { compareAtPriceCents, currentPriceCents, formatPrice } from "@/lib/product";
import { listActiveProducts } from "@/lib/products";
import { absoluteUrl, SITE_NAME, toMetaDescription } from "@/lib/seo";
import { getSiteSettings } from "@/lib/settings";
import { VERSES } from "@/lib/verses";

/**
 * /llms.txt: a plain-text summary of the store for AI assistants (ChatGPT,
 * Perplexity, Claude, Google's AI answers), following the llms.txt proposal
 * at https://llmstxt.org.
 *
 * An assistant answering "where can I buy a Psalm 34:18 shirt?" reads pages
 * the way a crawler does. This gives it the facts in one place: what the
 * store is, its policies, and every product with its live price and link.
 *
 * Built from the live catalog on every request, like /feed.xml, so a new
 * product or a sale shows up here without anyone editing this file. Prices
 * come from currentPriceCents, the same helper the product page and checkout
 * use, so this can't quote a price the store doesn't charge.
 *
 * The policy lines must match /returns. If that page changes, change them
 * here too.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const [products, { sitewideSale }] = await Promise.all([
    listActiveProducts(),
    getSiteSettings(),
  ]);
  const now = Date.now();

  // Coming-soon drops can't be bought yet, so they stay out (same as the feed).
  const productLines = products
    .filter((product) => !isUpcoming(product, now))
    .map((product) => {
      const current = currentPriceCents(product, sitewideSale, now);
      const regular = compareAtPriceCents(product, sitewideSale, now);
      const price = regular
        ? `${formatPrice(current)} (on sale, regularly ${formatPrice(regular)})`
        : formatPrice(current);
      const status = product.sold
        ? `The original is sold; a made-to-order custom version is available for ${price}`
        : price;
      const summary = toMetaDescription(product.description, 240);
      const category = product.category ? ` [${product.category}]` : "";
      return `- [${product.name}](${absoluteUrl(`/products/${product.slug}`)})${category}: ${status}.${summary ? ` ${summary}` : ""}`;
    });

  // A failed read leaves the section out rather than failing the whole file.
  const articles = await listArticles().catch(() => []);
  const blogSection = articles.length
    ? `## Blog\n\n${articles
        .map(
          (article) =>
            `- [${article.title}](${absoluteUrl(`/blog/${article.slug}`)})${article.description ? `: ${article.description}` : ""}`,
        )
        .join("\n")}\n\n`
    : "";

  const verseLines = VERSES.map(
    (verse) => `- [${verse.reference}](${absoluteUrl(`/verses/${verse.slug}`)})`,
  );

  const body = `# ${SITE_NAME} (ID4G)

> Christian streetwear and faith apparel, designed and finished by hand by Greg Romano. Tees, hoodies and headwear carrying Bible verses, plus one-of-one original pieces. Sold online at ${absoluteUrl("/")} and shipped within the United States.

## About the brand

- ${SITE_NAME} (ID4G) is a Christian streetwear brand founded by artist and designer Greg Romano.
- Pieces are finished by hand, with details such as hand-done bleach fades, so no two are exactly alike.
- One-of-one pieces are single originals. Once one sells, a made-to-order custom version can still be ordered.
- Many designs carry a Bible verse, and each verse has its own page explaining it.
- Instagram: https://instagram.com/id4gospel. TikTok: https://tiktok.com/@id4gospel. YouTube: https://www.youtube.com/@id4gospel.

## Shipping and returns

- Ships within the United States only. Shipping is currently free on every order; if that ever changes, the cost is shown at checkout.
- In-stock items ship within 7-10 business days of the order, then usually arrive 2-5 business days later.
- Custom versions of one-of-one pieces are made to order and take up to about a month before they ship.
- All sales are final; there are no refunds. Regular items can be exchanged for a different size within 14 days of delivery if unworn with tags on. The customer pays return shipping.
- One-of-one pieces and custom versions can't be exchanged.
- A damaged or wrong item should be reported within 14 days of delivery, and the store will make it right.
- Full policy: ${absoluteUrl("/returns")}

## Products

${productLines.join("\n")}

## Shop

- [Shop all](${absoluteUrl("/")})
- [Tees](${absoluteUrl("/shop/tees")})
- [Hoodies](${absoluteUrl("/shop/hoodies")})
- [Headwear](${absoluteUrl("/shop/headwear")})
- [One of One originals](${absoluteUrl("/one-of-one")})

## The verses

${verseLines.join("\n")}

${blogSection}## More

- [About Greg Romano](${absoluteUrl("/about")})
- [Contact](${absoluteUrl("/contact")})
- [Shipping & Returns](${absoluteUrl("/returns")})
- [Lookbook](${absoluteUrl("/lookbook")})
`;

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
