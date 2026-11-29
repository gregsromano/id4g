-- Product reviews from verified buyers.
--
-- A customer reaches the review form only through the link in their review
-- request email (sent ~10 days after the order ships, see
-- /api/cron/review-requests), so every review is tied to a real order. New
-- reviews start as 'pending' and show on the storefront only once approved in
-- /admin/reviews.
--
-- One review per product per order: the unique constraint is what stops a
-- reused link from posting the same product twice.
create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  order_id uuid references orders(id) on delete set null,
  author_name text not null,
  rating smallint not null check (rating between 1 and 5),
  body text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  constraint reviews_one_per_order_product unique (order_id, product_id)
);

create index if not exists reviews_product_status_created
  on reviews (product_id, status, created_at desc);

-- Same lockdown as the other tables: no policies, so only the server's
-- service-role key can read or write.
alter table reviews enable row level security;
alter table reviews force row level security;

-- When the review request email went out, so the daily job sends it once.
alter table orders add column if not exists review_requested_at timestamptz;
