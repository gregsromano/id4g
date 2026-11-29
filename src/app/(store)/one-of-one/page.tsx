import type { Metadata } from "next";

import { listActiveProducts } from "@/lib/products";
import { SITE_NAME } from "@/lib/seo";
import ShopCategorySection from "@/components/ShopCategorySection";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/one-of-one" },
  title: `One-of-One Hand-Made Christian Streetwear | ${SITE_NAME}`,
  description:
    "One of One Originals — unique, hand-made pieces by Greg Romano. No two alike, each one a true original.",
};

export default async function OneOfOnePage() {
  const products = await listActiveProducts("One of One");

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <ShopCategorySection
        eyebrow="No Two Alike"
        title="One of One Originals"
        intro="Hand-made, one-of-a-kind Christian streetwear by Greg Romano, blending graffiti art with faith. Each original exists once, and when it's claimed, it's gone. Missed one? Order a custom version made just for you, in your size."
        products={products}
      />
    </main>
  );
}
