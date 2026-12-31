import type { OrderItem } from "./fulfillment";
import { formatPrice } from "./product";
import { absoluteUrl } from "./seo";

/**
 * The "you got an order" email to the store owner, sent by the Stripe
 * webhook once the order is saved. Everything needed to fulfil it without
 * opening the admin: what was bought, what was paid, where it goes, and how
 * to reach the buyer.
 *
 * Sent through Resend's HTTP API (no SDK). Configured by two env vars:
 *   RESEND_API_KEY       — from resend.com → API Keys
 *   ORDER_NOTIFY_EMAIL   — where to send it (comma-separate for several)
 * Optional ORDER_EMAIL_FROM overrides the sender; the default,
 * onboarding@resend.dev, works without verifying a domain but can only send
 * to the email address the Resend account was created with.
 *
 * The customer's own confirmation (buildCustomerEmail) is sent only when
 * ORDER_EMAIL_FROM is set — i.e. from a verified domain — since the
 * unverified default can't reach anyone but the owner. Customer replies go
 * to ORDER_REPLY_TO, else the first ORDER_NOTIFY_EMAIL address.
 */

export type OrderEmailDetails = {
  orderId: string | null;
  stripeSessionId: string;
  paymentIntentId: string | null;
  createdAt: Date;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  items: OrderItem[];
  subtotalCents: number | null;
  discountCents: number;
  discountCode: string | null;
  shippingCents: number | null;
  taxCents: number | null;
  totalCents: number | null;
  deliveryMethod: "shipping" | "pickup";
  shippingName: string | null;
  shippingAddress: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;
    country?: string | null;
  } | null;
};

const esc = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const money = (cents: number | null | undefined) => (cents === null || cents === undefined ? "—" : formatPrice(cents));

/** Short reference shared with the admin, which shows the same first 8 characters of the order id. */
export function orderReference(orderId: string | null, stripeSessionId: string): string {
  return (orderId ?? stripeSessionId.replace(/^cs_(live|test)_/, "")).slice(0, 8).toUpperCase();
}

function addressLines(details: OrderEmailDetails): string[] {
  const a = details.shippingAddress;
  if (!a) return [];
  const cityLine = [a.city, [a.state, a.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [details.shippingName, a.line1, a.line2, cityLine, a.country && a.country !== "US" ? a.country : null].filter(
    (line): line is string => Boolean(line && line.trim()),
  );
}

export function buildOrderEmail(details: OrderEmailDetails): { subject: string; html: string; text: string } {
  const units = details.items.reduce((sum, item) => sum + item.quantity, 0);
  const who = details.customerName || details.customerEmail || "a customer";
  const pickup = details.deliveryMethod === "pickup";
  const subject = `New order: ${money(details.totalCents)} from ${who} (${units} item${units === 1 ? "" : "s"})${pickup ? " — LOCAL PICKUP" : ""}`;

  const adminUrl = details.orderId ? absoluteUrl(`/admin/orders/${details.orderId}`) : absoluteUrl("/admin");
  const stripeUrl = details.paymentIntentId
    ? `https://dashboard.stripe.com/payments/${details.paymentIntentId}`
    : null;
  const when = details.createdAt.toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const address = addressLines(details);

  const lineTotal = (item: OrderItem) => (item.unitPriceCents === null ? null : item.unitPriceCents * item.quantity);

  const totals: [string, string][] = [
    ["Subtotal", money(details.subtotalCents)],
    ...(details.discountCents > 0
      ? [[`Discount${details.discountCode ? ` (code ${details.discountCode})` : ""}`, `−${money(details.discountCents)}`] as [string, string]]
      : []),
    [pickup ? "Shipping (local pickup)" : "Shipping", money(details.shippingCents)],
    ["Sales tax", money(details.taxCents)],
  ];

  // ---- plain text (also what shows in notification previews) ----
  const text = [
    `New order — ${when} (Pacific)`,
    ``,
    `CUSTOMER`,
    `${details.customerName ?? "(no name)"}`,
    `Email: ${details.customerEmail ?? "(none)"}`,
    ...(details.customerPhone ? [`Phone: ${details.customerPhone}`] : []),
    ``,
    `ITEMS`,
    ...details.items.map(
      (item) =>
        `${item.quantity} × ${item.name}${item.variantLabel ? ` — ${item.variantLabel}` : ""}  @ ${money(item.unitPriceCents)} = ${money(lineTotal(item))}`,
    ),
    ``,
    ...totals.map(([label, value]) => `${label}: ${value}`),
    `TOTAL PAID: ${money(details.totalCents)}`,
    ``,
    pickup ? `DELIVERY: LOCAL PICKUP — arrange the handover with the customer.` : `SHIP TO`,
    ...(pickup ? (address.length ? [`Address on file:`, ...address] : []) : address.length ? address : ["(no address)"]),
    ``,
    `Order in admin: ${adminUrl}`,
    ...(stripeUrl ? [`Payment in Stripe: ${stripeUrl}`] : []),
    `Stripe checkout session: ${details.stripeSessionId}`,
  ].join("\n");

  // ---- HTML ----
  const cell = "padding:8px 10px;border-bottom:1px solid #e5e5e5;vertical-align:top";
  const itemRows = details.items
    .map(
      (item) => `<tr>
        <td style="${cell}"><strong>${esc(item.name)}</strong>${
          item.variantLabel ? `<br><span style="color:#555">${esc(item.variantLabel)}</span>` : ""
        }</td>
        <td style="${cell};text-align:center">${item.quantity}</td>
        <td style="${cell};text-align:right">${money(item.unitPriceCents)}</td>
        <td style="${cell};text-align:right">${money(lineTotal(item))}</td>
      </tr>`,
    )
    .join("");
  const totalRows = totals
    .map(
      ([label, value]) =>
        `<tr><td colspan="3" style="padding:4px 10px;text-align:right;color:#555">${esc(label)}</td><td style="padding:4px 10px;text-align:right">${esc(value)}</td></tr>`,
    )
    .join("");
  const section = (title: string, body: string) =>
    `<h3 style="margin:24px 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#777">${title}</h3>${body}`;

  const deliveryHtml = pickup
    ? `<p style="margin:0;padding:10px 12px;background:#fff4e0;border-left:4px solid #e8962e"><strong>Local pickup</strong> — no shipping. Arrange the handover with the customer.${
        address.length ? `<br><span style="color:#555">Address on file: ${address.map(esc).join(", ")}</span>` : ""
      }</p>`
    : `<p style="margin:0;line-height:1.5">${address.length ? address.map(esc).join("<br>") : "(no address)"}</p>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111">
  <div style="max-width:620px;margin:0 auto;background:#fff;padding:24px">
    <h2 style="margin:0 0 4px">New order — ${esc(money(details.totalCents))}</h2>
    <p style="margin:0;color:#777">${esc(when)} (Pacific)</p>

    ${section(
      "Customer",
      `<p style="margin:0;line-height:1.5"><strong>${esc(details.customerName ?? "(no name)")}</strong><br>${
        details.customerEmail
          ? `<a href="mailto:${esc(details.customerEmail)}">${esc(details.customerEmail)}</a>`
          : "(no email)"
      }${details.customerPhone ? `<br>${esc(details.customerPhone)}` : ""}</p>`,
    )}

    ${section(
      "Items",
      `<table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr style="background:#fafafa"><th style="${cell};text-align:left">Item</th><th style="${cell}">Qty</th><th style="${cell};text-align:right">Price</th><th style="${cell};text-align:right">Total</th></tr>
        ${itemRows}
        ${totalRows}
        <tr><td colspan="3" style="padding:8px 10px;text-align:right"><strong>Total paid</strong></td><td style="padding:8px 10px;text-align:right"><strong>${esc(money(details.totalCents))}</strong></td></tr>
      </table>`,
    )}

    ${section(pickup ? "Delivery" : "Ship to", deliveryHtml)}

    <p style="margin:28px 0 0">
      <a href="${esc(adminUrl)}" style="display:inline-block;background:#111;color:#fff;padding:10px 16px;text-decoration:none">Open order in admin</a>
      ${stripeUrl ? `&nbsp; <a href="${esc(stripeUrl)}" style="color:#555">View payment in Stripe</a>` : ""}
    </p>
    <p style="margin:16px 0 0;font-size:12px;color:#999">Stripe checkout session ${esc(details.stripeSessionId)}</p>
  </div></body></html>`;

  return { subject, html, text };
}

function notifyAddresses(): string[] {
  return (process.env.ORDER_NOTIFY_EMAIL ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

/** Swap the display name on a `Name <address>` sender, keeping the address. */
function senderAs(from: string, name: string | undefined): string {
  if (!name) return from;
  const address = from.match(/<([^>]+)>/)?.[1] ?? from.trim();
  return `${name} <${address}>`;
}

/**
 * One Resend send. Never throws: the customer has paid and the order is
 * already saved, so a mail hiccup must not turn into a webhook failure
 * (Stripe would retry, hit the duplicate-order guard, and still not send).
 * Failures are logged for the Vercel logs instead.
 */
async function sendEmail(
  label: string,
  stripeSessionId: string,
  message: {
    to: string[];
    replyTo?: string | null;
    subject: string;
    html: string;
    text: string;
    /** Display name to send as instead of the one in ORDER_EMAIL_FROM (same address). */
    senderName?: string;
  },
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || message.to.length === 0) {
    console.warn(`[order-email] ${label} skipped: not configured`, { stripe_session_id: stripeSessionId });
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        // Stripe can deliver the same event twice; Resend drops a repeat key.
        "Idempotency-Key": `${label}-${stripeSessionId}`,
      },
      body: JSON.stringify({
        from: senderAs(
          process.env.ORDER_EMAIL_FROM || "I'm Down For The Gospel Orders <onboarding@resend.dev>",
          message.senderName,
        ),
        to: message.to,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[order-email] ${label} send failed`, {
        stripe_session_id: stripeSessionId,
        status: res.status,
        body: (await res.text()).slice(0, 500),
      });
      return false;
    }
    return true;
  } catch (error) {
    console.error(`[order-email] ${label} send failed`, {
      stripe_session_id: stripeSessionId,
      message: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** The owner's "new order" email. Reply goes straight to the customer. */
export async function sendOrderNotification(details: OrderEmailDetails): Promise<void> {
  const { subject, html, text } = buildOrderEmail(details);
  // "order" keeps the idempotency key the owner email has always used.
  await sendEmail("order", details.stripeSessionId, {
    to: notifyAddresses(),
    replyTo: details.customerEmail,
    subject,
    html,
    text,
  });
}

/** The customer's own order confirmation, from the store's verified address. */
export async function sendCustomerConfirmation(details: OrderEmailDetails): Promise<void> {
  if (!details.customerEmail) return;
  if (!process.env.ORDER_EMAIL_FROM) {
    console.warn("[order-email] customer confirmation skipped: ORDER_EMAIL_FROM not set", {
      stripe_session_id: details.stripeSessionId,
    });
    return;
  }
  const { subject, html, text } = buildCustomerEmail(details);
  await sendEmail("customer", details.stripeSessionId, {
    to: [details.customerEmail],
    replyTo: process.env.ORDER_REPLY_TO || notifyAddresses()[0] || null,
    subject,
    html,
    text,
  });
}

/**
 * What the buyer gets: thanks, order number, what they bought and paid,
 * where it's going, and a reply-to-reach-us line. No admin or Stripe links —
 * those are the owner's.
 */
export function buildCustomerEmail(details: OrderEmailDetails): { subject: string; html: string; text: string } {
  const ref = orderReference(details.orderId, details.stripeSessionId);
  const firstName = (details.customerName ?? "").trim().split(/\s+/)[0] || null;
  const pickup = details.deliveryMethod === "pickup";
  const hasCustom = details.items.some((item) => /^custom size:/i.test(item.variantLabel));
  const address = addressLines(details);
  const when = details.createdAt.toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "long",
  });
  const lineTotal = (item: OrderItem) => (item.unitPriceCents === null ? null : item.unitPriceCents * item.quantity);
  const totals: [string, string][] = [
    ["Subtotal", money(details.subtotalCents)],
    ...(details.discountCents > 0
      ? [[`Discount${details.discountCode ? ` (${details.discountCode})` : ""}`, `−${money(details.discountCents)}`] as [string, string]]
      : []),
    [pickup ? "Local pickup" : "Shipping", pickup ? "Free" : money(details.shippingCents)],
    ["Sales tax", money(details.taxCents)],
  ];
  const deliveryText = pickup
    ? "You chose local pickup. We'll reach out to arrange a time to hand it over."
    // No promise of a shipping email: the store doesn't send one (tracking
    // lives in the admin only). Change this if that's ever added.
    : "We'll get it packed and on its way to you.";
  // The store's return policy — keep in step with the line under the buy
  // button in ProductPurchasePanel. Custom orders get their own sentence.
  const policyText =
    (hasCustom
      ? "Custom pieces are made to order just for you, so they're final sale and can't be exchanged. "
      : "") +
    "All sales are final, but you can exchange a regular item for a different size within 14 days if it's unworn with tags on (you cover return shipping). Just reply to this email. If anything arrives damaged or wrong, we'll make it right.";

  const subject = `Your ID4G order #${ref} is confirmed`;

  const text = [
    `${firstName ? `Hi ${firstName},` : "Hi,"}`,
    ``,
    `Thanks for your order! Every piece is hand-made, and we're getting yours ready.`,
    ``,
    `Order #${ref} — ${when}`,
    ``,
    ...details.items.map(
      (item) =>
        `${item.quantity} × ${item.name}${item.variantLabel ? ` — ${item.variantLabel}` : ""}  ${money(lineTotal(item))}`,
    ),
    ``,
    ...totals.map(([label, value]) => `${label}: ${value}`),
    `Total: ${money(details.totalCents)}`,
    ``,
    ...(pickup ? [] : ["Shipping to:", ...(address.length ? address : ["(address on file)"]), ""]),
    deliveryText,
    "",
    policyText,
    ``,
    `Questions? Just reply to this email.`,
    ``,
    `I'm Down For The Gospel`,
    `ID4G — ${absoluteUrl("/")}`,
  ].join("\n");

  const cell = "padding:10px 0;border-bottom:1px solid #e5e5e5;vertical-align:top";
  const itemRows = details.items
    .map(
      (item) => `<tr>
        <td style="${cell}"><strong>${esc(item.name)}</strong>${
          item.variantLabel ? `<br><span style="color:#666">${esc(item.variantLabel)}</span>` : ""
        }${item.quantity > 1 ? `<br><span style="color:#666">Qty ${item.quantity} × ${money(item.unitPriceCents)}</span>` : ""}</td>
        <td style="${cell};text-align:right;white-space:nowrap">${money(lineTotal(item))}</td>
      </tr>`,
    )
    .join("");
  const totalRows = totals
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 0;color:#666">${esc(label)}</td><td style="padding:4px 0;text-align:right">${esc(value)}</td></tr>`,
    )
    .join("");
  const heading = (title: string) =>
    `<h3 style="margin:28px 0 8px;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#888">${title}</h3>`;

  const html = `<!doctype html><html><body style="margin:0;background:#f2f2f2;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111">
  <div style="max-width:560px;margin:0 auto">
    <div style="background:#050505;padding:22px 28px">
${EMAIL_LOGO}
    </div>
    <div style="background:#fff;padding:28px">
      <h1 style="margin:0 0 6px;font-size:24px">Thanks for your order${firstName ? `, ${esc(firstName)}` : ""}!</h1>
      <p style="margin:0;color:#444;line-height:1.5">Every piece is hand-made, and we're getting yours ready.</p>
      <p style="margin:14px 0 0;color:#888;font-size:14px">Order <strong style="color:#111">#${esc(ref)}</strong> · ${esc(when)}</p>

      ${heading("Your order")}
      <table style="width:100%;border-collapse:collapse;font-size:15px">${itemRows}</table>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:8px">
        ${totalRows}
        <tr><td style="padding:10px 0 0;font-size:16px"><strong>Total</strong></td><td style="padding:10px 0 0;text-align:right;font-size:16px"><strong>${esc(money(details.totalCents))}</strong></td></tr>
      </table>

      ${
        pickup
          ? `${heading("Local pickup")}<p style="margin:0;line-height:1.5">${esc(deliveryText)}</p>`
          : `${heading("Shipping to")}<p style="margin:0;line-height:1.5">${
              address.length ? address.map(esc).join("<br>") : "(address on file)"
            }</p><p style="margin:10px 0 0;color:#444">${esc(deliveryText)}</p>`
      }

      <p style="margin:24px 0 0;padding:10px 12px;background:#f6f6f6;border-left:3px solid #111;font-size:14px;color:#333">${esc(policyText)}</p>

      <p style="margin:28px 0 0;line-height:1.5">Questions about your order? Just reply to this email.</p>
    </div>
    <p style="margin:0;padding:18px 28px;font-size:12px;color:#999;text-align:center">
      <a href="${esc(absoluteUrl("/"))}" style="color:#999">id4g.com</a> · Hand-made · No two pieces are exactly alike
    </p>
  </div></body></html>`;

  return { subject, html, text };
}

/** Header and footer shared by the customer-facing emails below. */
/**
 * The site logo for email headers. A PNG copy of /idfg-logo.webp (many mail
 * apps, Outlook included, can't show WebP), flattened onto the header's
 * black so it looks right even where a mail app drops transparency. Shown
 * at 120px from a 240px file so it stays sharp on retina screens. The alt
 * text stands in when images are blocked.
 */
const EMAIL_LOGO = `<a href="${esc(absoluteUrl("/"))}" style="text-decoration:none"><img src="${esc(absoluteUrl("/email-logo.png"))}" width="120" alt="ID4G — I'm Down For The Gospel" style="display:block;width:120px;height:auto;border:0;color:#fff;font-size:18px;font-weight:900"></a>`;

function brandedEmail(body: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f2f2f2;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111">
  <div style="max-width:560px;margin:0 auto">
    <div style="background:#050505;padding:22px 28px">
${EMAIL_LOGO}
    </div>
    <div style="background:#fff;padding:28px">${body}</div>
    <p style="margin:0;padding:18px 28px;font-size:12px;color:#999;text-align:center">
      <a href="${esc(absoluteUrl("/"))}" style="color:#999">id4g.com</a> · Hand-made · No two pieces are exactly alike
    </p>
  </div></body></html>`;
}

/**
 * "How's your order?" — sent by /api/cron/review-requests about 10 days after
 * an order ships. Like the order confirmation, it needs the verified sender
 * (ORDER_EMAIL_FROM). Returns whether it actually went out, so the job only
 * marks orders it really emailed.
 */
export async function sendReviewRequest(input: {
  orderId: string;
  customerName: string | null;
  customerEmail: string;
  productNames: string[];
  reviewUrl: string;
  /**
   * Resend drops a second email with the same key for a day. The daily job
   * wants that (one request per order). A resend from the admin passes
   * something that changes per send, or the repeat would be swallowed while
   * still reporting success.
   */
  sendKey?: string;
}): Promise<boolean> {
  if (!process.env.ORDER_EMAIL_FROM) {
    console.warn("[order-email] review request skipped: ORDER_EMAIL_FROM not set", { order_id: input.orderId });
    return false;
  }
  const firstName = (input.customerName ?? "").trim().split(/\s+/)[0] || null;
  const what =
    input.productNames.length === 1 ? input.productNames[0] : `your ${input.productNames.length} pieces`;
  const subject = `How's ${what}? Leave a quick review`;
  const text = [
    firstName ? `Hi ${firstName},` : "Hi,",
    "",
    `Your ID4G order should have arrived by now. How is ${what}?`,
    "",
    "A quick review (just a star rating and a sentence or two) helps other believers find pieces they'll love, and means a lot to a small, hand-made brand.",
    "",
    `Leave a review: ${input.reviewUrl}`,
    "",
    "Something not right? Just reply to this email and we'll make it right.",
    "",
    `ID4G — ${absoluteUrl("/")}`,
  ].join("\n");
  const html = brandedEmail(`
      <h1 style="margin:0 0 10px;font-size:24px">How's ${esc(what)}${firstName ? `, ${esc(firstName)}` : ""}?</h1>
      <p style="margin:0 0 12px;color:#444;line-height:1.5">Your ID4G order should have arrived by now. A quick review (just a star rating and a sentence or two) helps other believers find pieces they'll love, and means a lot to a small, hand-made brand.</p>
      <p style="margin:22px 0"><a href="${esc(input.reviewUrl)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:13px">Leave a review</a></p>
      <p style="margin:0;color:#444;line-height:1.5">Something not right? Just reply to this email and we'll make it right.</p>`);
  return sendEmail("review-request", input.sendKey ? `${input.orderId}-${input.sendKey}` : input.orderId, {
    to: [input.customerEmail],
    replyTo: process.env.ORDER_REPLY_TO || notifyAddresses()[0] || null,
    subject,
    html,
    text,
  });
}

/**
 * The "forgot password" link for an admin account, sent only to that
 * account's own address. Returns whether it went out.
 */
export async function sendAdminPasswordReset(input: {
  email: string;
  resetUrl: string;
  validFor: string;
}): Promise<boolean> {
  if (!process.env.ORDER_EMAIL_FROM) {
    console.warn("[order-email] admin reset skipped: ORDER_EMAIL_FROM not set");
    return false;
  }
  const text = [
    "Someone asked to reset the password for the ID4G admin.",
    "",
    `Choose a new password: ${input.resetUrl}`,
    "",
    `The link works once, for ${input.validFor}.`,
    "",
    "If this wasn't you, ignore this email. Your password stays the same.",
  ].join("\n");
  const html = brandedEmail(`
      <h1 style="margin:0 0 10px;font-size:24px">Reset your admin password</h1>
      <p style="margin:0 0 12px;color:#444;line-height:1.5">Someone asked to reset the password for the ID4G admin.</p>
      <p style="margin:22px 0"><a href="${esc(input.resetUrl)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:13px">Choose a new password</a></p>
      <p style="margin:0 0 12px;color:#444;line-height:1.5">The link works once, for ${esc(input.validFor)}.</p>
      <p style="margin:0;color:#444;line-height:1.5">If this wasn't you, ignore this email. Your password stays the same.</p>`);
  // The link itself is unique per request, so its tail makes a fresh key each
  // time while a retry of the same request is still de-duplicated.
  return sendEmail("admin-reset", input.resetUrl.slice(-24), {
    to: [input.email],
    subject: "Reset your ID4G admin password",
    html,
    text,
    senderName: "ID4G Admin",
  });
}

/** Tells the owner a review is waiting for approval in /admin/reviews. */
export async function sendReviewNotification(input: {
  reviewKey: string;
  productName: string;
  authorName: string;
  rating: number;
  body: string;
  photos?: number;
  videos?: number;
}): Promise<void> {
  const stars = "★".repeat(input.rating) + "☆".repeat(5 - input.rating);
  const adminUrl = absoluteUrl("/admin/reviews");
  const attached = [
    input.photos ? `${input.photos} photo${input.photos === 1 ? "" : "s"}` : "",
    input.videos ? `${input.videos} video${input.videos === 1 ? "" : "s"}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  const attachedLine = attached ? `With ${attached}. See them in the admin before approving.` : "";
  await sendEmail("review-notify", input.reviewKey, {
    to: notifyAddresses(),
    subject: `New ${input.rating}-star review to approve: ${input.productName}`,
    text: `${stars} from ${input.authorName} on ${input.productName}\n\n${input.body || "(no text)"}${attachedLine ? `\n\n${attachedLine}` : ""}\n\nApprove or hide it: ${adminUrl}`,
    html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111;max-width:560px">
      <p style="font-size:20px;margin:0;color:#e0a100">${stars}</p>
      <p style="margin:6px 0 0"><strong>${esc(input.authorName)}</strong> on <strong>${esc(input.productName)}</strong></p>
      <p style="margin:12px 0;line-height:1.5;color:#333">${input.body ? esc(input.body) : "<em>(no text)</em>"}</p>
      ${attachedLine ? `<p style="margin:12px 0;color:#333">${esc(attachedLine)}</p>` : ""}
      <p><a href="${esc(adminUrl)}" style="display:inline-block;background:#111;color:#fff;padding:10px 16px;text-decoration:none">Approve or hide it</a></p>
    </div>`,
  });
}

/**
 * The business's postal address. US law (CAN-SPAM) requires one in every
 * promotional email, which the checkout reminder below is. A PO box or
 * registered mailbox is fine. While this is null, reminders are not sent.
 */
export const STORE_MAILING_ADDRESS: string | null =
  "24355 Creekside Rd #800251, Santa Clarita, CA 91380";

/**
 * "You left something in your cart": sent from the Stripe webhook when a
 * checkout session expires unpaid, only to customers who ticked Stripe's
 * "keep me updated" box at checkout (consent_collection in /api/checkout).
 * The button opens Stripe's recovery link, which restores the same cart.
 */
export async function sendCheckoutRecovery(input: {
  stripeSessionId: string;
  email: string;
  customerName: string | null;
  /** One per product left in the cart; imageUrl is the cover photo as stored (absolute or site-relative), or null. */
  items: { name: string; imageUrl: string | null }[];
  recoveryUrl: string;
}): Promise<void> {
  if (!process.env.ORDER_EMAIL_FROM || !STORE_MAILING_ADDRESS) {
    console.warn("[order-email] checkout reminder skipped: ORDER_EMAIL_FROM or mailing address not set", {
      stripe_session_id: input.stripeSessionId,
    });
    return;
  }
  const firstName = (input.customerName ?? "").trim().split(/\s+/)[0] || null;
  const productNames = input.items.map((i) => i.name);
  const what = productNames.length === 1 ? productNames[0] : `${productNames.length} pieces`;
  const subject = `Still thinking about ${what}?`;
  const optOut = "You're getting this because you opted in to ID4G emails at checkout. Reply \"unsubscribe\" and we won't email you again.";
  const text = [
    firstName ? `Hi ${firstName},` : "Hi,",
    "",
    `You left ${what} in your cart. Every piece is hand-made in small batches, so we can't promise it'll be here later.`,
    "",
    `Finish your order: ${input.recoveryUrl}`,
    "",
    "Questions about sizing or anything else? Just reply to this email.",
    "",
    optOut,
    `I'm Down For The Gospel · ${STORE_MAILING_ADDRESS}`,
  ].join("\n");
  const html = brandedEmail(`
      <h1 style="margin:0 0 10px;font-size:24px">Still thinking about ${esc(what)}${firstName ? `, ${esc(firstName)}` : ""}?</h1>
      <p style="margin:0 0 6px;color:#444;line-height:1.5">You left ${esc(what)} in your cart. Every piece is hand-made in small batches, so we can't promise it'll be here later.</p>
      ${cartItemsHtml(input.items)}
      <p style="margin:22px 0"><a href="${esc(input.recoveryUrl)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:13px">Finish your order</a></p>
      <p style="margin:0;color:#444;line-height:1.5">Questions about sizing or anything else? Just reply to this email.</p>
      <p style="margin:24px 0 0;font-size:12px;color:#999;line-height:1.5">${esc(optOut)}<br>I'm Down For The Gospel · ${esc(STORE_MAILING_ADDRESS)}</p>`);
  await sendEmail("checkout-recovery", input.stripeSessionId, {
    to: [input.email],
    replyTo: process.env.ORDER_REPLY_TO || notifyAddresses()[0] || null,
    subject,
    html,
    text,
  });
}

/**
 * A product photo sized for email: the original uploads are ~2 MB PNGs, so
 * this goes through the site's own image resizer (next/image's endpoint,
 * ~50 KB at this width). It serves PNG to mail apps that can't show WebP,
 * and the remote host is already allowed in next.config for product cards.
 */
function emailImageUrl(src: string): string {
  return absoluteUrl(`/_next/image?url=${encodeURIComponent(src)}&w=384&q=75`);
}

/** The cart's pieces as photo + name rows. Tables, because many mail apps ignore flexbox. */
function cartItemsHtml(items: { name: string; imageUrl: string | null }[]): string {
  const rows = items
    .map(
      (item) => `<tr>
        <td style="padding:8px 14px 8px 0;width:120px;vertical-align:middle">${
          item.imageUrl
            ? `<img src="${esc(emailImageUrl(item.imageUrl))}" width="120" alt="${esc(item.name)}" style="display:block;width:120px;height:auto;border:0;background:#f2f2f2">`
            : ""
        }</td>
        <td style="padding:8px 0;vertical-align:middle;font-weight:700;color:#111">${esc(item.name)}</td>
      </tr>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 0;border-collapse:collapse;width:100%">${rows}</table>`;
}

/**
 * "It's live" — to someone who tapped Notify me on a drop, sent once it
 * launches (lib/waitlist.ts). They asked for exactly this email, but it is
 * still promotional in content, so it carries the mailing address like the
 * checkout reminder. Returns whether it went out, so a failure can be retried.
 */
export async function sendDropLive(input: {
  /** The waitlist row id: one email per signup, even if called twice. */
  key: string;
  email: string;
  productName: string;
  productUrl: string;
}): Promise<boolean> {
  if (!process.env.ORDER_EMAIL_FROM) {
    console.warn("[order-email] drop email skipped: ORDER_EMAIL_FROM not set", { key: input.key });
    return false;
  }
  const subject = `It's live: ${input.productName}`;
  const address = STORE_MAILING_ADDRESS ? `\n\nID4G · ${STORE_MAILING_ADDRESS}` : "";
  const text = [
    `${input.productName} just dropped.`,
    "",
    "You asked us to let you know. Every piece is hand-finished, so quantities are limited.",
    "",
    `Shop it now: ${input.productUrl}`,
    "",
    `You're getting this because you tapped "Notify me" on id4g.com. It's a one-time email.${address}`,
  ].join("\n");
  const html = brandedEmail(`
      <h1 style="margin:0 0 10px;font-size:24px">${esc(input.productName)} just dropped</h1>
      <p style="margin:0 0 12px;color:#444;line-height:1.5">You asked us to let you know. Every piece is hand-finished, so quantities are limited.</p>
      <p style="margin:22px 0"><a href="${esc(input.productUrl)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:13px">Shop it now</a></p>
      <p style="margin:0;color:#999;font-size:12px;line-height:1.5">You're getting this because you tapped &ldquo;Notify me&rdquo; on id4g.com. It's a one-time email.${STORE_MAILING_ADDRESS ? `<br>ID4G · ${esc(STORE_MAILING_ADDRESS)}` : ""}</p>`);
  return sendEmail("drop-live", input.key, {
    to: [input.email],
    replyTo: process.env.ORDER_REPLY_TO || notifyAddresses()[0] || null,
    subject,
    html,
    text,
  });
}

/**
 * The welcome email with a new subscriber's one-time code (lib/subscribers).
 * Sent once, when the code is created — a repeat signup with the same email
 * is turned away before it gets here. Sent as "I'm Down For The Gospel"
 * rather than "... Orders", since it isn't about an order. Returns whether it
 * went out; a failure never blocks the signup, the code is on screen anyway.
 */
export const WELCOME_EMAIL_SUBJECT = "Your 15% off code is here";

export async function sendWelcomeCode(input: {
  email: string;
  code: string;
  percentOff: number;
  /** The site-wide sale's end (ISO), when one is on: codes don't work on sale items until then. */
  saleEndsAt: string | null;
}): Promise<boolean> {
  if (!process.env.ORDER_EMAIL_FROM) {
    console.warn("[order-email] welcome email skipped: ORDER_EMAIL_FROM not set");
    return false;
  }
  const shopUrl = absoluteUrl("/");
  const terms = "One use. Cannot be combined with any other offers or promotions.";
  const when = input.saleEndsAt
    ? `Our current sale ends ${new Date(input.saleEndsAt).toLocaleDateString("en-US", {
        timeZone: "America/Los_Angeles",
        month: "long",
        day: "numeric",
      })} — use your code on your first order after that.`
    : "Enter it at checkout on your first order.";
  const optOut = `You're getting this because you signed up at id4g.com. Reply "unsubscribe" and we won't email you again.`;
  const address = STORE_MAILING_ADDRESS ? `I'm Down For The Gospel · ${STORE_MAILING_ADDRESS}` : "I'm Down For The Gospel";
  const text = [
    "Welcome to the family.",
    "",
    `Here's ${input.percentOff}% off your first order: ${input.code}`,
    "",
    when,
    terms,
    "",
    `Shop now: ${shopUrl}`,
    "",
    "You'll also be first to hear about new drops. Every piece is hand-made in small batches, so they don't last long.",
    "",
    optOut,
    address,
  ].join("\n");
  const html = brandedEmail(`
      <div style="display:none;max-height:0;overflow:hidden">Your code ${esc(input.code)} takes ${input.percentOff}% off your first order.</div>
      <h1 style="margin:0 0 10px;font-size:24px">Welcome to the family</h1>
      <p style="margin:0 0 18px;color:#444;line-height:1.5">Thanks for signing up. Here's ${input.percentOff}% off your first order:</p>
      <div style="border:2px dashed #111;padding:18px;text-align:center;font-family:Menlo,Consolas,monospace;font-size:26px;font-weight:700;letter-spacing:.12em;color:#111">${esc(input.code)}</div>
      <p style="margin:14px 0 0;color:#444;line-height:1.5">${esc(when)}</p>
      <p style="margin:4px 0 0;color:#777;font-size:13px;line-height:1.5">${esc(terms)}</p>
      <p style="margin:22px 0"><a href="${esc(shopUrl)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;text-decoration:none;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:13px">Shop now</a></p>
      <p style="margin:0;color:#444;line-height:1.5">You'll also be first to hear about new drops. Every piece is hand-made in small batches, so they don't last long.</p>
      <p style="margin:24px 0 0;font-size:12px;color:#999;line-height:1.5">${esc(optOut)}<br>${esc(address)}</p>`);
  return sendEmail("welcome-code", input.code, {
    to: [input.email],
    replyTo: process.env.ORDER_REPLY_TO || notifyAddresses()[0] || null,
    subject: WELCOME_EMAIL_SUBJECT,
    html,
    text,
    senderName: "I'm Down For The Gospel",
  });
}
