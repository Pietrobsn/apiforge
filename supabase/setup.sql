-- API Factory Supabase
-- Cole este arquivo no Supabase > SQL Editor > Run.
-- Ele cria as tabelas usadas pelo sistema.

create table if not exists public.af_users (
  id text primary key,
  name text not null,
  email text not null unique,
  password_hash text not null,
  salt text not null,
  global_role text not null default 'user' check (global_role in ('admin','user')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.af_sessions (
  id text primary key,
  token_hash text not null unique,
  user_id text not null references public.af_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.af_projects (
  id text primary key,
  name text not null,
  slug text not null unique,
  description text,
  owner_id text not null references public.af_users(id) on delete cascade,
  api_key_hash text not null,
  api_key_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.af_project_members (
  project_id text not null references public.af_projects(id) on delete cascade,
  user_id text not null references public.af_users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','viewer')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists public.af_apis (
  id text primary key,
  project_id text not null references public.af_projects(id) on delete cascade,
  name text not null,
  description text,
  path text not null,
  type text not null check (type in ('fixed','crud')),
  method text not null default 'GET',
  access text not null default 'public' check (access in ('public','apiKey')),
  status_code integer not null default 200 check (status_code between 100 and 599),
  fixed_response jsonb not null default '{}'::jsonb,
  schema_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, path)
);

create table if not exists public.af_collection_items (
  id text primary key,
  project_id text not null references public.af_projects(id) on delete cascade,
  api_id text not null references public.af_apis(id) on delete cascade,
  item_id text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(api_id, item_id)
);

create table if not exists public.af_audit_logs (
  id text primary key,
  project_id text references public.af_projects(id) on delete set null,
  user_id text references public.af_users(id) on delete set null,
  action text not null,
  details text,
  created_at timestamptz not null default now()
);

create index if not exists af_users_email_idx on public.af_users(email);
create index if not exists af_sessions_token_hash_idx on public.af_sessions(token_hash);
create index if not exists af_sessions_expires_at_idx on public.af_sessions(expires_at);
create index if not exists af_projects_slug_idx on public.af_projects(slug);
create index if not exists af_project_members_user_idx on public.af_project_members(user_id);
create index if not exists af_apis_project_path_idx on public.af_apis(project_id, path);
create index if not exists af_collection_items_api_idx on public.af_collection_items(api_id);
create index if not exists af_collection_items_api_item_idx on public.af_collection_items(api_id, item_id);
create index if not exists af_audit_logs_project_created_idx on public.af_audit_logs(project_id, created_at desc);

-- Segurança:
-- As tabelas ficam com RLS ligado. O backend usa a service_role key no servidor,
-- que deve ficar somente no .env e nunca no frontend.
alter table public.af_users enable row level security;
alter table public.af_sessions enable row level security;
alter table public.af_projects enable row level security;
alter table public.af_project_members enable row level security;
alter table public.af_apis enable row level security;
alter table public.af_collection_items enable row level security;
alter table public.af_audit_logs enable row level security;

-- Como o app acessa pelo backend usando service_role, não criamos policies públicas.
-- Isso bloqueia acesso direto pelo anon/authenticated se alguém tentar mexer pelo browser.


-- Migração segura para quem já tinha rodado uma versão anterior:
alter table if exists public.af_apis add column if not exists description text;
alter table if exists public.af_apis add column if not exists schema_json jsonb not null default '{}'::jsonb;

-- Índices extras para melhorar uso em projetos maiores:
create index if not exists af_collection_items_project_idx on public.af_collection_items(project_id);
create index if not exists af_collection_items_updated_idx on public.af_collection_items(api_id, updated_at desc);
create index if not exists af_apis_project_type_idx on public.af_apis(project_id, type);
