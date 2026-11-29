import type { Metadata } from "next";

import { listActiveProducts } from "@/lib/products";
import { SITE_NAME } from "@/lib/seo";
import ShopCategorySection from "@/components/ShopCategorySection";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/shop/headwear" },
  title: `Christian Hats & Beanies | Headwear | ${SITE_NAME}`,
  description:
    "Christian headwear: snapback hats and hand-bleached beanies with cross designs, from I'm Down For The Gospel, faith streetwear by artist Greg Romano.",
};

export default async function HeadwearPage() {
  const products = await listActiveProducts("Headwear");

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <ShopCategorySection
        eyebrow="The Drop"
        title="Headwear"
        intro="Christian hats and beanies with cross designs, from snapbacks to hand-bleached knit beanies: a simple way to wear your faith every day. Faith streetwear by artist Greg Romano."
        products={products}
      />
    </main>
  );
}
