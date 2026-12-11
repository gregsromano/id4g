import Link from "next/link";

import ManualOrderForm, { type ManualOrderProduct } from "@/components/admin/ManualOrderForm";
import { verifyAdminSession } from "@/lib/admin-dal";
import { listAllProductsForAdmin, listVariantsForProducts } from "@/lib/products";
import { buildVariantLabel } from "@/lib/variant";

export const dynamic = "force-dynamic";

/**
 * Add an order by hand: a sale made in person or before the store existed.
 * Its one purpose is to let that customer be sent a review link, since every
 * review is tied to an order.
 */
export default async function NewManualOrderPage() {
  await verifyAdminSession();

  // Archived products stay in the list: someone may have bought a piece that
  // has since been retired. Drafts were never for sale, so they're left out.
  const products = (await listAllProductsForAdmin("all")).filter((p) => p.status !== "draft");
  const variants = await listVariantsForProducts(products.map((p) => p.id));

  const options: ManualOrderProduct[] = products.map((product) => ({
    id: product.id,
    name: product.status === "archived" ? `${product.name} (archived)` : product.name,
    variants: variants
      .filter((variant) => variant.productId === product.id)
      .map((variant) => ({
        id: variant.id,
        label: buildVariantLabel(variant.optionValues, product.options),
      }))
      // A one-of-one has a single variant with no options: nothing to choose.
      .filter((variant) => variant.label !== ""),
  }));

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link
        href="/admin"
        className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
      >
        &larr; Back to orders
      </Link>

      <span className="section-label mt-4 block">Orders</span>
      <h1 className="!text-4xl mt-1 text-[var(--text-primary)]">Add an order by hand</h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-muted)]">
        For someone who really bought from you outside the website, so you can ask them for a
        review. Nothing is charged and no email goes out when you save. You send the review
        request yourself from the order&rsquo;s page.
      </p>

      <ManualOrderForm products={options} />
    </div>
  );
}
