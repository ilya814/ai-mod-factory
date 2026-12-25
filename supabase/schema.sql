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

-- Production policies should bind user IDs to auth.uid() and project_members.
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
