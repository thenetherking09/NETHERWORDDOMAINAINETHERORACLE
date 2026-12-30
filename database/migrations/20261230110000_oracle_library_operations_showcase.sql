-- NetherOracle: foundation for public stories, operations monitoring and gallery showcase.
-- Apply only to the dedicated NetherOracle Supabase project.
-- Secrets and privileged writes must remain server-side (service role / verified webhook handlers).

create table if not exists public.oracle_story_submissions (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 180),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  summary text not null default '' check (char_length(summary) <= 1200),
  body text not null check (char_length(body) between 1 and 500000),
  content_notice text,
  tags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected','published','withdrawn')),
  moderator_id uuid references auth.users(id) on delete set null,
  moderator_note text check (char_length(moderator_note) <= 4000),
  repository_path text,
  repository_commit text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists oracle_story_public_idx
  on public.oracle_story_submissions (published_at desc)
  where status = 'published';
create index if not exists oracle_story_author_idx
  on public.oracle_story_submissions (author_id, updated_at desc);

alter table public.oracle_story_submissions enable row level security;
create policy "Public can read published stories"
  on public.oracle_story_submissions for select to anon, authenticated
  using (status = 'published');
create policy "Authors can read their own submissions"
  on public.oracle_story_submissions for select to authenticated
  using (author_id = (select auth.uid()));
create policy "Authors can create their own drafts"
  on public.oracle_story_submissions for insert to authenticated
  with check (author_id = (select auth.uid()) and status in ('draft','submitted'));
create policy "Authors can update their unmoderated drafts"
  on public.oracle_story_submissions for update to authenticated
  using (author_id = (select auth.uid()) and status in ('draft','submitted'))
  with check (author_id = (select auth.uid()) and status in ('draft','submitted'));
grant select on public.oracle_story_submissions to anon, authenticated;
grant insert, update on public.oracle_story_submissions to authenticated;

create table if not exists public.oracle_monitor_events (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('main_site','oracle','vercel','supabase','telegram')),
  event_type text not null check (char_length(event_type) between 1 and 120),
  severity text not null default 'info' check (severity in ('debug','info','warning','error','critical')),
  summary text not null check (char_length(summary) between 1 and 2000),
  correlation_id text,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  dedupe_key text unique,
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users(id) on delete set null
);
create index if not exists oracle_monitor_events_recent_idx
  on public.oracle_monitor_events (occurred_at desc);
alter table public.oracle_monitor_events enable row level security;
-- No client policies: only trusted server-side handlers using the service role may ingest/read events.
revoke all on public.oracle_monitor_events from anon, authenticated;

create table if not exists public.oracle_operations_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('moderator','operations','administrator','owner')),
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.oracle_operations_roles enable row level security;
-- No self-service role grants. Role management is service-side only.
revoke all on public.oracle_operations_roles from anon, authenticated;

create table if not exists public.oracle_activity_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_channel text not null check (actor_channel in ('web','telegram','system')),
  action text not null check (char_length(action) between 1 and 160),
  target_type text,
  target_id text,
  decision text not null check (decision in ('allowed','denied','pending','succeeded','failed')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists oracle_activity_recent_idx
  on public.oracle_activity_log (created_at desc);
alter table public.oracle_activity_log enable row level security;
revoke all on public.oracle_activity_log from anon, authenticated;

create table if not exists public.oracle_gallery_items (
  id text primary key,
  source text not null default 'main_site' check (source = 'main_site'),
  title text not null check (char_length(title) between 1 and 180),
  description text not null default '' check (char_length(description) <= 4000),
  preview_url text not null,
  media_type text not null check (media_type in ('image','video')),
  price_minor bigint check (price_minor is null or price_minor >= 0),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  is_listed boolean not null default false,
  source_updated_at timestamptz,
  synced_at timestamptz not null default now()
);
alter table public.oracle_gallery_items enable row level security;
create policy "Public can read listed gallery previews"
  on public.oracle_gallery_items for select to anon, authenticated
  using (is_listed = true);
grant select on public.oracle_gallery_items to anon, authenticated;

create table if not exists public.oracle_purchase_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  gallery_item_id text not null references public.oracle_gallery_items(id) on delete restrict,
  provider text not null,
  provider_reference text not null unique,
  status text not null check (status in ('pending','active','refunded','revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, gallery_item_id, provider_reference)
);
create index if not exists oracle_entitlements_user_idx
  on public.oracle_purchase_entitlements (user_id, status);
alter table public.oracle_purchase_entitlements enable row level security;
create policy "Members can read their own entitlements"
  on public.oracle_purchase_entitlements for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.oracle_purchase_entitlements to authenticated;

create or replace function public.set_oracle_product_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end; $$;
create trigger oracle_story_submissions_updated_at
before update on public.oracle_story_submissions
for each row execute function public.set_oracle_product_updated_at();
create trigger oracle_purchase_entitlements_updated_at
before update on public.oracle_purchase_entitlements
for each row execute function public.set_oracle_product_updated_at();

-- IMPORTANT: moderator status transitions, event ingestion, role grants, gallery sync,
-- purchase webhooks and activity-log writes are intentionally not exposed to browser roles.
-- Implement them in authenticated server handlers with explicit authorization checks.
