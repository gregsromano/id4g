import type { Metadata } from "next";

import { listActiveProducts } from "@/lib/products";
import { SITE_NAME } from "@/lib/seo";
import ShopCategorySection from "@/components/ShopCategorySection";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/shop/hoodies" },
  title: `Christian Hoodies & Faith Streetwear | ${SITE_NAME}`,
  description:
    "Christian hoodies with Bible verses and hand-done bleach and graffiti art by Greg Romano: John 3:16, Psalm 34:18, Ephesians 6:12. No two alike.",
};

export default async function HoodiesPage() {
  const products = await listActiveProducts("Hoodie");

  return (
    <main className="flex-1 bg-[var(--bg-primary)]">
      <ShopCategorySection
        eyebrow="The Drop"
        title="Hoodies"
        intro="Christian hoodies built around Scripture, including John 3:16, Psalm 34:18 and Ephesians 6:12, with hand-done bleach and graffiti details by artist Greg Romano. Each one is finished by hand, so no two are exactly alike."
        products={products}
      />
    </main>
  );
}
