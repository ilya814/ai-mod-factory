create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  language text not null default 'nl',
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id text primary key,
  owner_id text not null,
  name text not null,
  platform text not null check (platform in ('java','bedrock')),
  description text not null default '',
  minecraft_version text not null default 'latest',
  loader text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id text not null references public.projects(id) on delete cascade,
  user_id text not null,
  role text not null check (role in ('owner','admin','developer','viewer')),
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key(project_id,user_id)
);

create table if not exists public.builds (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  platform text not null,
  status text not null,
  tests jsonb not null default '[]'::jsonb,
  logs jsonb not null default '[]'::jsonb,
  artifact_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_id text,
  project_id text references public.projects(id) on delete set null,
  name text not null,
  kind text not null,
  storage_path text not null,
  version integer not null default 1,
  visibility text not null default 'private' check (visibility in ('private','shared','public')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  actor_id text,
  project_id text references public.projects(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists projects_owner_idx on public.projects(owner_id);
create index if not exists builds_project_created_idx on public.builds(project_id,created_at desc);
create index if not exists assets_owner_kind_idx on public.assets(owner_id,kind);

alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.builds enable row level security;
alter table public.assets enable row level security;
alter table public.activity_log enable row level security;

-- Production policies should bind user IDs to (select auth.uid()) and project_members.
-- The service-role key is server-only and must never be exposed to the browser.

create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on delete cascade,
  path text not null,
  content text not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  unique(project_id,path)
);
alter table public.project_files enable row level security;
create index if not exists project_files_project_idx on public.project_files(project_id);

alter table public.builds add column if not exists validation_report jsonb;
create index if not exists builds_status_created_idx on public.builds(status, created_at desc);

alter table public.builds add column if not exists runner_job_id text;

-- Authenticated users can only access their own account data and projects.
alter table public.profiles enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists projects_select_owner on public.projects;
create policy projects_select_owner on public.projects
  for select to authenticated using (owner_id = (select auth.uid())::text);
drop policy if exists projects_insert_owner on public.projects;
create policy projects_insert_owner on public.projects
  for insert to authenticated with check (owner_id = (select auth.uid())::text);
drop policy if exists projects_update_owner on public.projects;
create policy projects_update_owner on public.projects
  for update to authenticated using (owner_id = (select auth.uid())::text)
  with check (owner_id = (select auth.uid())::text);
drop policy if exists projects_delete_owner on public.projects;
create policy projects_delete_owner on public.projects
  for delete to authenticated using (owner_id = (select auth.uid())::text);

drop policy if exists project_members_select_self on public.project_members;
create policy project_members_select_self on public.project_members
  for select to authenticated using (user_id = (select auth.uid())::text);

drop policy if exists project_files_select_owner on public.project_files;
create policy project_files_select_owner on public.project_files
  for select to authenticated using (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  ));
drop policy if exists project_files_insert_owner on public.project_files;
create policy project_files_insert_owner on public.project_files
  for insert to authenticated with check (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  ));
drop policy if exists project_files_update_owner on public.project_files;
create policy project_files_update_owner on public.project_files
  for update to authenticated using (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  )) with check (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  ));
drop policy if exists project_files_delete_owner on public.project_files;
create policy project_files_delete_owner on public.project_files
  for delete to authenticated using (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  ));

drop policy if exists builds_select_project_owner on public.builds;
create policy builds_select_project_owner on public.builds
  for select to authenticated using (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  ));

drop policy if exists assets_select_owner on public.assets;
create policy assets_select_owner on public.assets
  for select to authenticated using (owner_id = (select auth.uid())::text);
drop policy if exists assets_insert_owner on public.assets;
create policy assets_insert_owner on public.assets
  for insert to authenticated with check (owner_id = (select auth.uid())::text);
drop policy if exists assets_update_owner on public.assets;
create policy assets_update_owner on public.assets
  for update to authenticated using (owner_id = (select auth.uid())::text)
  with check (owner_id = (select auth.uid())::text);
drop policy if exists assets_delete_owner on public.assets;
create policy assets_delete_owner on public.assets
  for delete to authenticated using (owner_id = (select auth.uid())::text);

drop policy if exists activity_log_select_actor on public.activity_log;
create policy activity_log_select_actor on public.activity_log
  for select to authenticated using (actor_id = (select auth.uid())::text);
drop policy if exists activity_log_insert_actor on public.activity_log;
create policy activity_log_insert_actor on public.activity_log
  for insert to authenticated with check (actor_id = (select auth.uid())::text);

-- Discord identities are linked to an authenticated website account using one-time codes.
create table if not exists public.discord_accounts (
  discord_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now()
);
create index if not exists discord_accounts_user_idx on public.discord_accounts(user_id);

create table if not exists public.discord_link_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists discord_link_codes_user_idx on public.discord_link_codes(user_id, expires_at desc);

alter table public.discord_accounts enable row level security;
alter table public.discord_link_codes enable row level security;

drop policy if exists discord_accounts_select_own on public.discord_accounts;
create policy discord_accounts_select_own on public.discord_accounts
  for select to authenticated using (user_id = (select auth.uid()));
-- Link codes are intentionally inaccessible through the public Data API.
-- The server uses its service-role key and stores only SHA-256 hashes of one-time codes.

-- Private per-user asset storage. The API uploads with the server-only service role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ai-mod-factory-assets',
  'ai-mod-factory-assets',
  false,
  6291456,
  array['image/png','image/jpeg','image/webp','image/tiff','application/json','application/octet-stream','model/gltf+json','model/gltf-binary','audio/ogg','audio/wav','audio/mpeg','text/plain']
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ai_mod_factory_assets_select_own on storage.objects;
create policy ai_mod_factory_assets_select_own on storage.objects
  for select to authenticated using (
    bucket_id = 'ai-mod-factory-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists ai_mod_factory_assets_insert_own on storage.objects;
create policy ai_mod_factory_assets_insert_own on storage.objects
  for insert to authenticated with check (
    bucket_id = 'ai-mod-factory-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists ai_mod_factory_assets_update_own on storage.objects;
create policy ai_mod_factory_assets_update_own on storage.objects
  for update to authenticated using (
    bucket_id = 'ai-mod-factory-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  ) with check (
    bucket_id = 'ai-mod-factory-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists ai_mod_factory_assets_delete_own on storage.objects;
create policy ai_mod_factory_assets_delete_own on storage.objects
  for delete to authenticated using (
    bucket_id = 'ai-mod-factory-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Immutable project snapshots support manual backups, AI change safety and restore points.
create table if not exists public.project_backups (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on delete cascade,
  created_by text not null,
  reason text not null default 'Manual backup',
  snapshot jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists project_backups_project_created_idx on public.project_backups(project_id, created_at desc);
alter table public.project_backups enable row level security;

drop policy if exists project_backups_select_owner on public.project_backups;
create policy project_backups_select_owner on public.project_backups
  for select to authenticated using (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  ));
drop policy if exists project_backups_insert_owner on public.project_backups;
create policy project_backups_insert_owner on public.project_backups
  for insert to authenticated with check (
    created_by = (select auth.uid())::text and exists (
      select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
    )
  );
drop policy if exists project_backups_delete_owner on public.project_backups;
create policy project_backups_delete_owner on public.project_backups
  for delete to authenticated using (exists (
    select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())::text
  ));
