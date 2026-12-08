import { notFound } from "next/navigation";

import { getProductWithVariants, productDeleteImpact } from "@/lib/products";
import { formatPrice } from "@/lib/product";
import { optionsToText, PRODUCT_CATEGORIES } from "@/lib/product-options";
import ImageReorderGrid from "@/components/admin/ImageReorderGrid";
import SeoField from "@/components/admin/SeoField";
import RichTextEditor from "@/components/admin/RichTextEditor";
import SaleFields from "@/components/admin/SaleFields";
import DropFields from "@/components/admin/DropFields";
import DeleteProductButton from "@/components/admin/DeleteProductButton";
import { waitlistCount } from "@/lib/waitlist";
import SaveButton from "@/components/admin/SaveButton";
import SizeOptionsField from "@/components/admin/SizeOptionsField";
import UnsavedChangesForm, { GuardedLink } from "@/components/admin/UnsavedChangesForm";
import {
  removeProductImageAction,
  saveProductDetails,
  saveVariantPrices,
  setCoverImageAction,
  setProductSoldAction,
  setProductStatusAction,
} from "../actions";

export const dynamic = "force-dynamic";

/** The "Product facts" inputs; `name` is the form field saveProductDetails reads. */
const DETAIL_FIELDS = [
  { name: "material", key: "material", label: "Material", placeholder: "e.g. 100% cotton, heavyweight" },
  { name: "fit", key: "fit", label: "Fit", placeholder: "e.g. Runs true to size; relaxed fit" },
  { name: "care", key: "care", label: "Care", placeholder: "e.g. Wash cold inside out, hang dry" },
  { name: "made_in", key: "madeIn", label: "Made", placeholder: "e.g. Hand-finished in Los Angeles, CA" },
] as const;

export default async function AdminProductEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = await getProductWithVariants(id);
  const [waiting, deleteImpact] = product
    ? await Promise.all([waitlistCount(product.id), productDeleteImpact(product.id)])
    : [0, { orders: 0, reviews: 0, waitlist: 0 }];

  if (!product) notFound();

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* The Details form wraps everything down through the images grid and
          the size picker (using `contents` so it doesn't affect layout) so
          the save button in the sticky bar is a true descendant —
          useFormStatus() only reports pending state for a form's own
          descendants, not an element merely associated via the HTML `form`
          attribute. Image labels are plain fields in this same form (no
          separate save button); "Set as cover" and "Remove" override the
          submission to their own action via `formAction` + a per-button
          `name="url"`, so they stay independent, immediate actions within
          the one form. The size picker's hidden "options" input lives here
          too, so one Save persists both details and sizes — see
          saveProductDetails' handling of the "options" field. Per-variant
          price editing and status are distinct concerns and keep their own
          forms below. */}
      <UnsavedChangesForm action={saveProductDetails} className="contents">
        <input type="hidden" name="id" value={product.id} />

        {/* Sticky save bar */}
        <div className="sticky top-0 z-10 -mx-6 mb-6 flex items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--bg-primary)] px-6 py-4 sm:-mx-10 sm:px-10">
          <GuardedLink
            href="/admin/products"
            className="text-xs uppercase tracking-widest text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
          >
            &larr; Back to products
          </GuardedLink>
          <div className="flex items-center gap-3">
            <SaveButton />
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-outline !py-2 !px-6"
            >
              Live Site
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="section-label">Product</span>
            <h1 className="!text-3xl mt-1 text-[var(--text-primary)]">{product.name}</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">/{product.slug}</p>
          </div>
          <span className="border border-[var(--border)] px-3 py-1 text-xs uppercase tracking-widest text-[var(--text-muted)]">
            {product.status}
          </span>
        </div>

        {/* Core details */}
        <section className="mt-8 border border-[var(--border)] p-6">
          <span className="section-label">Details</span>
          <div className="mt-4">
            <Field label="Name">
            <input
              name="name"
              defaultValue={product.name}
              required
              className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </Field>

          <Field label="Slug">
            <input
              name="slug"
              defaultValue={product.slug}
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </Field>

          <Field label="Description">
            <RichTextEditor name="description" defaultValue={product.description ?? ""} />
          </Field>

          <Field label="Category">
            <select
              name="category"
              defaultValue={product.category ?? ""}
              className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              <option value="">No category</option>
              {PRODUCT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Base price (USD)">
              <input
                name="price"
                defaultValue={(product.priceCents / 100).toFixed(2)}
                required
                inputMode="decimal"
                className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </Field>
            <Field label="Shipping (USD)">
              <input
                name="shipping"
                defaultValue={(product.shippingCents / 100).toFixed(2)}
                inputMode="decimal"
                className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Weight (oz)">
              <input
                name="weight_oz"
                defaultValue={product.weightOz ?? ""}
                inputMode="numeric"
                className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </Field>
            <Field label="Stripe tax code">
              <input
                name="tax_code"
                defaultValue={product.taxCode}
                className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </Field>
          </div>
          </div>
        </section>

        {/* Sale — inside the same form, saved by the top Save button. */}
        <section className="mt-6 border border-[var(--border)] p-6">
          <span className="section-label">Sale</span>
          <p className="mt-2 max-w-prose text-sm text-[var(--text-muted)]">
            Put this product on sale — with the switch, or for a set time with
            dates. Shoppers see the regular price crossed out next to the sale
            price.
          </p>
          {/* The tag color is one setting for every product, so it lives on
              the Products page — this link is how you find it from here. */}
          <GuardedLink
            href="/admin/products#sale-tag-color"
            className="mt-2 inline-flex min-h-11 items-center text-xs uppercase tracking-widest text-[var(--accent)] hover:underline"
          >
            Change the SALE tag&rsquo;s color &rarr;
          </GuardedLink>
          <div className="mt-4">
            <SaleFields
              salePriceCents={product.salePriceCents}
              saleStartsAt={product.saleStartsAt}
              saleEndsAt={product.saleEndsAt}
              saleShippingCents={product.saleShippingCents}
              saleEnabled={product.saleEnabled}
              productId={product.id}
              regularPriceCents={product.priceCents}
            />
          </div>
        </section>

        {/* Drop + limited edition — inside the same form, saved by the top
            Save button. */}
        <section className="mt-6 border border-[var(--border)] p-6">
          <span className="section-label">Drop &amp; limited edition</span>
          <p className="mt-2 max-w-prose text-sm text-[var(--text-muted)]">
            Set a launch date to show this piece as coming soon, with a countdown and a
            &ldquo;Notify me&rdquo; signup. It goes on sale by itself at that moment, and
            everyone who signed up gets an email.
          </p>
          <div className="mt-4">
            <DropFields
              launchAt={product.launchAt}
              editionSize={product.editionSize}
              waitlistCount={waiting}
            />
          </div>
        </section>

        {/* Product facts — inside the same form, saved by the top Save
            button. Each is optional; a blank one is left off the product
            page. */}
        <section className="mt-6 border border-[var(--border)] p-6">
          <span className="section-label">Product facts</span>
          <p className="mt-2 max-w-prose text-sm text-[var(--text-muted)]">
            Shown as a short &ldquo;Details&rdquo; list on the product page. These are the
            facts shoppers, Google and AI assistants like ChatGPT look for. Leave any
            blank to hide that line.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {DETAIL_FIELDS.map((field) => (
              <div key={field.name}>
                <label
                  htmlFor={`detail-${field.name}`}
                  className="mb-1 block text-xs uppercase tracking-widest text-[var(--text-muted)]"
                >
                  {field.label}
                </label>
                <input
                  id={`detail-${field.name}`}
                  name={field.name}
                  defaultValue={product[field.key] ?? ""}
                  placeholder={field.placeholder}
                  maxLength={200}
                  className="w-full border border-[var(--border)] bg-[var(--bg-section-alt)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            ))}
          </div>
        </section>

        {/* SEO overrides — inside the same form, saved by the top Save
            button. Both optional: blank means the page title falls back to
            the product name and the description to the product description,
            which is what generateMetadata does. */}
        <section className="mt-6 border border-[var(--border)] p-6">
          <span className="section-label">Search engines</span>
          <p className="mt-2 max-w-prose text-sm text-[var(--text-muted)]">
            How this product appears in Google. Leave both blank to use the
            product name and description automatically — only fill these in to
            override.
          </p>
          <div className="mt-4 space-y-4">
            <SeoField
              name="meta_title"
              label="Page title"
              defaultValue={product.metaTitle ?? ""}
              placeholder={`${product.name} — I'm Down For The Gospel`}
              recommended={60}
            />
            <SeoField
              name="meta_description"
              label="Search description"
              defaultValue={product.metaDescription ?? ""}
              placeholder="A short sentence describing this piece for search results."
              recommended={155}
              multiline
            />
          </div>
        </section>

        {/* Images — inside the same form: labels and drag order save with
            the top button; Set as cover / Remove override to their own
            action per-click via formAction + a button-scoped name="url", so
            only the clicked image's url is submitted for that action. The
            "+" upload tile is not part of this form — uploads are immediate,
            not deferred to Save. */}
        <section className="mt-6 border border-[var(--border)] p-6">
          <span className="section-label">Images</span>
          <div className="mt-4">
            <ImageReorderGrid
              productId={product.id}
              images={product.images}
              setCoverAction={setCoverImageAction}
              removeAction={removeProductImageAction}
            />
          </div>
        </section>

        {/* Options -> variants. Saved by the same top Save button as
            everything else above — see saveProductDetails' handling of the
            "options" field. */}
        <section className="mt-6 border border-[var(--border)] p-6">
          <span className="section-label">Options</span>
          <div className="mt-4">
            <SizeOptionsField name="options" defaultValue={optionsToText(product.options)} />
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Changing this regenerates the variant list below — existing combinations keep their
              price, new ones start at the base price, removed ones are deleted.
            </p>
          </div>
        </section>
      </UnsavedChangesForm>

      {product.variants.length > 0 && (
        <section className="mt-6 border border-[var(--border)] p-6">
          <span className="section-label">Variant Prices</span>
          <form action={saveVariantPrices} className="mt-4">
            <input type="hidden" name="id" value={product.id} />
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr>
                  <th className="pb-2 text-xs uppercase tracking-widest text-[var(--text-muted)]">
                    Variant
                  </th>
                  <th className="pb-2 text-xs uppercase tracking-widest text-[var(--text-muted)]">
                    Price (USD)
                  </th>
                  <th className="pb-2 text-xs uppercase tracking-widest text-[var(--text-muted)]">
                    SKU
                  </th>
                </tr>
              </thead>
              <tbody>
                {product.variants.map((variant) => (
                  <tr key={variant.id} className="border-t border-[var(--border)]">
                    <td className="py-2 pr-4 text-[var(--text-body)]">
                      {Object.entries(variant.optionValues)
                        .map(([k, v]) => `${k} ${v}`)
                        .join(" / ") || "Default"}
                    </td>
                    <td className="py-2 pr-4">
                      <input
                        name={`price_${variant.id}`}
                        defaultValue={(variant.priceCents / 100).toFixed(2)}
                        inputMode="decimal"
                        className="w-28 border border-[var(--border)] bg-[var(--bg-section-alt)] px-2 py-1 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                    </td>
                    <td className="py-2">
                      <input
                        name={`sku_${variant.id}`}
                        defaultValue={variant.sku ?? ""}
                        className="w-32 border border-[var(--border)] bg-[var(--bg-section-alt)] px-2 py-1 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button
              type="submit"
              className="mt-4 border border-[var(--border)] px-4 py-2 text-xs uppercase tracking-widest text-[var(--text-body)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              Save variant prices
            </button>
          </form>
        </section>
      )}

      {/* Status */}
      <section className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-[var(--border)] p-6">
        <div>
          <span className="section-label">Status</span>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            {product.status === "active"
              ? `Live on the storefront at /products/${product.slug}.`
              : product.status === "draft"
                ? "Not visible on the storefront."
                : "Archived — no longer sold. Past orders referencing it still display correctly."}
          </p>
          {product.status === "active" && (
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Base price {formatPrice(product.priceCents)}
            </p>
          )}
        </div>
        <div className="flex gap-3">
          {product.status !== "active" && (
            <StatusButton id={product.id} status="active" label="Publish" />
          )}
          {product.status !== "draft" && (
            <StatusButton id={product.id} status="draft" label="Unpublish to draft" />
          )}
          {product.status !== "archived" && (
            <StatusButton id={product.id} status="archived" label="Archive" danger />
          )}
        </div>
      </section>

      {/* Availability — only meaningful for one-of-one pieces: a sold one
          stays active and visible, just with a sold-out treatment, rather
          than disappearing the way archiving does. */}
      {product.category === "One of One" && (
        <section className="mt-6 flex flex-wrap items-center justify-between gap-4 border border-[var(--border)] p-6">
          <div>
            <span className="section-label">Availability</span>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {product.sold
                ? "Shown with a SOLD OUT overlay; no longer purchasable as the original."
                : "Visible and purchasable as the original one-of-one piece."}
            </p>
          </div>
          <div className="flex gap-3">
            <SoldButton id={product.id} sold={!product.sold} label={product.sold ? "Mark as Available" : "Mark as Sold"} />
          </div>
        </section>
      )}

      {/* Permanent delete, last on the page and behind a typed confirmation.
          Archive (above) is the reversible way to take a piece down. */}
      <section className="mt-6 border border-[var(--border)] p-6">
        <span className="section-label">Delete</span>
        <p className="mb-4 mt-2 max-w-prose text-sm text-[var(--text-muted)]">
          Remove this product for good, with its photos, sizes and reviews. Past orders keep
          their details.
        </p>
        <DeleteProductButton id={product.id} name={product.name} impact={deleteImpact} />
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mb-5 block">
      <span className="mb-2 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
        {label}
      </span>
      {children}
    </label>
  );
}

function StatusButton({
  id,
  status,
  label,
  danger,
}: {
  id: string;
  status: "draft" | "active" | "archived";
  label: string;
  danger?: boolean;
}) {
  return (
    <form action={setProductStatusAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button
        type="submit"
        className={`border px-4 py-3 text-xs uppercase tracking-widest transition-colors ${
          danger
            ? "border-[var(--border)] text-[var(--text-muted)] hover:border-red-400 hover:text-red-400"
            : "border-[var(--border)] text-[var(--text-body)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
        }`}
      >
        {label}
      </button>
    </form>
  );
}

function SoldButton({
  id,
  sold,
  label,
}: {
  id: string;
  sold: boolean;
  label: string;
}) {
  return (
    <form action={setProductSoldAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="sold" value={String(sold)} />
      <button
        type="submit"
        className="border border-[var(--border)] px-4 py-3 text-xs uppercase tracking-widest text-[var(--text-body)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        {label}
      </button>
    </form>
  );
}
