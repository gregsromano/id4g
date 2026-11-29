-- Drops ("coming soon" with a launch date) and limited editions.
--
-- launch_at: when set and still in the future, an active product shows on
-- the storefront as coming soon, with a countdown and a "Notify me" signup,
-- and cannot be bought (checkout re-checks). At that moment it goes on sale
-- by itself. Null means on sale normally.
--
-- edition_size: "Limited edition of N" on the product page. A label only —
-- the store does not count stock.
alter table products add column if not exists launch_at timestamptz;
alter table products add column if not exists edition_size integer
  check (edition_size is null or edition_size > 0);

-- People waiting for a drop. One row per person per product; notified_at is
-- set when the "it's live" email goes out, so it is sent once.
create table if not exists product_waitlist (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  constraint product_waitlist_one_per_email unique (product_id, email)
);

create index if not exists product_waitlist_pending
  on product_waitlist (product_id) where notified_at is null;

-- Same lockdown as the other tables: no policies, so only the server's
-- service-role key can read or write. It is a list of customer emails.
alter table product_waitlist enable row level security;
alter table product_waitlist force row level security;

-- Where the next drop's countdown shows, each switchable in the admin:
-- a homepage "Next Drop" section, the top banner, and the drop's shop card.
alter table site_settings add column if not exists drop_countdown_home boolean not null default true;
alter table site_settings add column if not exists drop_countdown_banner boolean not null default false;
alter table site_settings add column if not exists drop_countdown_card boolean not null default true;
