-- Blog articles, shown at /blog and /blog/<slug>.
--
-- Written in Greg's Social Hub app and sent here by its Publish button
-- through /api/blog, which checks BLOG_PUBLISH_KEY. There is no editor in the
-- admin: Social Hub holds the working copy, and publishing again from there
-- replaces the row with the same slug.
--
-- body is Markdown. The site renders it to React elements itself
-- (src/components/Markdown.tsx), so no stored HTML is ever put on a page.
create table if not exists articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 90),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '' check (char_length(description) <= 300),
  body text not null check (char_length(body) between 1 and 100000),
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists articles_published_at on articles (published_at desc);

-- Same lockdown as the other tables: no policies, so only the server's
-- service-role key can read or write.
alter table articles enable row level security;
alter table articles force row level security;
