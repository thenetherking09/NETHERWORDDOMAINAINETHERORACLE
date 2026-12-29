-- NetherOracle Phase 2: isolated member identity and private conversation storage.
-- Apply only to the dedicated NetherOracle Supabase project, never the main-site project.

create table if not exists public.oracle_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.oracle_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled conversation' check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz,
  archived_at timestamptz
);

create index if not exists oracle_conversations_user_updated_idx
  on public.oracle_conversations (user_id, updated_at desc)
  where archived_at is null;

create table if not exists public.oracle_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.oracle_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 40000),
  created_at timestamptz not null default now(),
  constraint oracle_messages_conversation_user_fk
    foreign key (conversation_id, user_id)
    references public.oracle_conversations(id, user_id)
    on delete cascade
);

create unique index if not exists oracle_conversations_id_user_unique
  on public.oracle_conversations (id, user_id);

create index if not exists oracle_messages_conversation_created_idx
  on public.oracle_messages (conversation_id, created_at);

alter table public.oracle_profiles enable row level security;
alter table public.oracle_conversations enable row level security;
alter table public.oracle_messages enable row level security;

create policy "Members can read their Oracle profile"
  on public.oracle_profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "Members can create their Oracle profile"
  on public.oracle_profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "Members can update their Oracle profile"
  on public.oracle_profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Members can manage their conversations"
  on public.oracle_conversations for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Members can read their messages"
  on public.oracle_messages for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Members can create their messages"
  on public.oracle_messages for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.oracle_conversations c
      where c.id = conversation_id and c.user_id = (select auth.uid())
    )
  );
create policy "Members can update their messages"
  on public.oracle_messages for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Members can delete their messages"
  on public.oracle_messages for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update on public.oracle_profiles to authenticated;
grant select, insert, update, delete on public.oracle_conversations to authenticated;
grant select, insert, update, delete on public.oracle_messages to authenticated;

create or replace function public.set_oracle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger oracle_profiles_updated_at
before update on public.oracle_profiles
for each row execute function public.set_oracle_updated_at();

create trigger oracle_conversations_updated_at
before update on public.oracle_conversations
for each row execute function public.set_oracle_updated_at();

-- New users receive a private profile row; profile fields are intentionally minimal.
create or replace function public.handle_new_oracle_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.oracle_profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_oracle_user() from public, anon, authenticated;
create trigger on_oracle_user_created
after insert on auth.users
for each row execute function public.handle_new_oracle_user();
