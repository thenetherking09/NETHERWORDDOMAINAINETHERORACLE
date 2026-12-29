-- NetherOracle Phase 3: persistent story studio and canon workspace.
-- Apply only to the dedicated NetherOracle Supabase project.
create table if not exists public.oracle_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  premise text not null default '',
  genre text not null default '',
  tone text not null default '',
  audience text not null default 'Adult',
  status text not null default 'developing' check (status in ('developing','active','completed','archived')),
  story_format text not null default 'novel' check (story_format in ('novel','series','screenplay','episodic','short_story','worldbuilding')),
  target_word_count integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint oracle_projects_id_user_unique unique (id,user_id)
);
create index if not exists oracle_projects_user_updated_idx on public.oracle_projects(user_id,updated_at desc);

create table if not exists public.oracle_story_bibles (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  world_overview text not null default '',
  rules_and_magic text not null default '',
  themes text not null default '',
  style_guide text not null default '',
  canon_notes text not null default '',
  content jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  constraint oracle_story_bibles_project_fk foreign key(project_id,user_id) references public.oracle_projects(id,user_id) on delete cascade,
  constraint oracle_story_bibles_project_unique unique(project_id)
);

create table if not exists public.oracle_characters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check(char_length(name) between 1 and 120),
  aliases text[] not null default '{}',
  age text not null default '',
  pronouns text not null default '',
  role text not null default '',
  pov_style text not null default '',
  appearance text not null default '',
  personality text not null default '',
  backstory text not null default '',
  goals text not null default '',
  fears text not null default '',
  secrets text not null default '',
  voice_notes text not null default '',
  arc text not null default '',
  canon_status text not null default 'draft' check(canon_status in ('draft','canon','retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint oracle_characters_project_fk foreign key(project_id,user_id) references public.oracle_projects(id,user_id) on delete cascade
);
create index if not exists oracle_characters_project_idx on public.oracle_characters(project_id,user_id);

create table if not exists public.oracle_chapters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.oracle_chapters(id) on delete set null,
  title text not null default 'Untitled chapter',
  chapter_number integer not null default 1,
  summary text not null default '',
  goal text not null default '',
  pov_character_id uuid references public.oracle_characters(id) on delete set null,
  status text not null default 'outline' check(status in ('outline','draft','revision','final','published')),
  target_word_count integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint oracle_chapters_project_fk foreign key(project_id,user_id) references public.oracle_projects(id,user_id) on delete cascade
);
create index if not exists oracle_chapters_project_number_idx on public.oracle_chapters(project_id,chapter_number);

create table if not exists public.oracle_scenes (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.oracle_chapters(id) on delete cascade,
  project_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  scene_number integer not null default 1,
  title text not null default 'Untitled scene',
  location text not null default '',
  time_marker text not null default '',
  pov_character_id uuid references public.oracle_characters(id) on delete set null,
  goal text not null default '',
  conflict text not null default '',
  beats jsonb not null default '[]'::jsonb,
  prose text not null default '',
  status text not null default 'outline' check(status in ('outline','draft','revision','final')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint oracle_scenes_project_fk foreign key(project_id,user_id) references public.oracle_projects(id,user_id) on delete cascade
);

create table if not exists public.oracle_relationships (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  from_character_id uuid not null references public.oracle_characters(id) on delete cascade,
  to_character_id uuid not null references public.oracle_characters(id) on delete cascade,
  relationship_type text not null default 'connection',
  description text not null default '',
  dynamic text not null default '',
  constraint oracle_relationships_project_fk foreign key(project_id,user_id) references public.oracle_projects(id,user_id) on delete cascade,
  constraint oracle_relationships_no_self check(from_character_id <> to_character_id),
  constraint oracle_relationships_pair_unique unique(project_id,from_character_id,to_character_id)
);

create table if not exists public.oracle_timeline_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  chronology text not null default '',
  sort_order integer not null default 0,
  chapter_id uuid references public.oracle_chapters(id) on delete set null,
  canon_status text not null default 'draft' check(canon_status in ('draft','canon','retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint oracle_timeline_project_fk foreign key(project_id,user_id) references public.oracle_projects(id,user_id) on delete cascade
);

create table if not exists public.oracle_revisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check(entity_type in ('bible','character','chapter','scene','timeline')),
  entity_id uuid not null,
  revision_number integer not null,
  snapshot jsonb not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint oracle_revisions_project_fk foreign key(project_id,user_id) references public.oracle_projects(id,user_id) on delete cascade,
  constraint oracle_revisions_entity_version_unique unique(entity_type,entity_id,revision_number)
);
create index if not exists oracle_revisions_entity_idx on public.oracle_revisions(entity_type,entity_id,created_at desc);

create or replace function public.set_oracle_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;

do $$
declare t text;
begin
  foreach t in array array['oracle_projects','oracle_story_bibles','oracle_characters','oracle_chapters','oracle_scenes','oracle_timeline_events'] loop
    execute format('drop trigger if exists %I on public.%I',t||'_updated_at',t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_oracle_updated_at()',t||'_updated_at',t);
  end loop;
end $$;

alter table public.oracle_projects enable row level security;
alter table public.oracle_story_bibles enable row level security;
alter table public.oracle_characters enable row level security;
alter table public.oracle_chapters enable row level security;
alter table public.oracle_scenes enable row level security;
alter table public.oracle_relationships enable row level security;
alter table public.oracle_timeline_events enable row level security;
alter table public.oracle_revisions enable row level security;

create policy "Owners manage Oracle projects" on public.oracle_projects for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Owners manage Oracle bibles" on public.oracle_story_bibles for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Owners manage Oracle characters" on public.oracle_characters for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Owners manage Oracle chapters" on public.oracle_chapters for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Owners manage Oracle scenes" on public.oracle_scenes for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Owners manage Oracle relationships" on public.oracle_relationships for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Owners manage Oracle timeline" on public.oracle_timeline_events for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Owners read Oracle revisions" on public.oracle_revisions for select to authenticated using((select auth.uid())=user_id);
create policy "Owners create Oracle revisions" on public.oracle_revisions for insert to authenticated with check((select auth.uid())=user_id);
grant select,insert,update,delete on public.oracle_projects,public.oracle_story_bibles,public.oracle_characters,public.oracle_chapters,public.oracle_scenes,public.oracle_relationships,public.oracle_timeline_events to authenticated;
grant select,insert on public.oracle_revisions to authenticated;
