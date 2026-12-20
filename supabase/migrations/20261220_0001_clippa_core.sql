-- CLIPPA / CLIPPER Core Production Schema (Supabase PostgreSQL 15+)
-- Enforces strict per-user Row Level Security (RLS) on every tenant table.
-- Privileged service-role access stays strictly on the FastAPI backend.

create extension if not exists pgcrypto;

-- Shared updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  display_name text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  plan_id text not null default 'free' check (plan_id in ('free', 'starter', 'pro', 'business')),
  credits_used integer not null default 0 check (credits_used >= 0),
  extra_credits integer not null default 0 check (extra_credits >= 0),
  retention_days integer not null default 90 check (retention_days >= 1 and retention_days <= 3650),
  stripe_customer_id text unique,
  last_active_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Admin helper function (reads profiles.role safely)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Configurable plan definitions (admin-editable)
create table if not exists public.plan_configs (
  plan_id text primary key check (plan_id in ('free', 'starter', 'pro', 'business')),
  name text not null,
  monthly_price_cents integer not null default 0 check (monthly_price_cents >= 0),
  annual_price_cents integer not null default 0 check (annual_price_cents >= 0),
  currency text not null default 'usd',
  minutes_allowance integer not null default 30 check (minutes_allowance >= 0),
  storage_quota_gb integer not null default 2 check (storage_quota_gb >= 1),
  max_resolution text not null default '720p',
  watermark_free boolean not null default false,
  max_team_seats integer not null default 1 check (max_team_seats >= 1),
  api_rate_limit integer not null default 0 check (api_rate_limit >= 0),
  features_json jsonb not null default '[]'::jsonb,
  stripe_price_month text,
  stripe_price_year text,
  updated_at timestamptz not null default timezone('utc', now())
);

-- Configurable one-time credit packs
create table if not exists public.credit_packs (
  pack_id text primary key,
  name text not null,
  minutes integer not null check (minutes > 0),
  price_cents integer not null check (price_cents >= 0),
  currency text not null default 'usd',
  stripe_price_id text,
  active boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now())
);

-- Feature flags
create table if not exists public.feature_flags (
  flag_key text primary key,
  enabled boolean not null default true,
  description text not null default '',
  updated_at timestamptz not null default timezone('utc', now())
);

-- 2. projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid,
  title text not null default 'Untitled Project',
  query text not null default '',
  target_length text not null default 'auto',
  status text not null default 'queued' check (status in ('queued', 'processing', 'complete', 'failed', 'canceled')),
  error text,
  source_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_projects_user_created on public.projects(user_id, created_at desc);

-- 3. videos (stored privately in Cloudflare R2)
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  object_key text not null unique,
  original_filename text,
  source_url text,
  mime_type text not null default 'video/mp4',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  duration_seconds numeric(10,3),
  width integer,
  height integer,
  storage_backend text not null default 'r2' check (storage_backend in ('r2', 'local')),
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_videos_user on public.videos(user_id);
create index if not exists idx_videos_project on public.videos(project_id);

-- 4. clips
create table if not exists public.clips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  clip_index integer not null check (clip_index >= 1),
  title text not null default '',
  description text not null default '',
  start_seconds numeric(10,3) not null,
  end_seconds numeric(10,3) not null,
  aspect_ratio text not null default '9:16',
  object_key text,
  estimated_engagement_score numeric(5,2),
  score_is_estimate boolean not null default true,
  score_breakdown jsonb not null default '{}'::jsonb,
  reasons jsonb not null default '[]'::jsonb,
  tracking jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  unique (project_id, clip_index)
);
create index if not exists idx_clips_user_project on public.clips(user_id, project_id);

-- 5. processing_jobs
create table if not exists public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  job_type text not null default 'clip_project',
  priority integer not null default 10,
  status text not null default 'queued' check (status in ('queued', 'running', 'complete', 'failed', 'canceled')),
  progress_pct integer not null default 0 check (progress_pct >= 0 and progress_pct <= 100),
  current_step text not null default 'queued',
  eta_seconds integer,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  gpu_required boolean not null default true,
  payload jsonb not null default '{}'::jsonb,
  logs jsonb not null default '[]'::jsonb,
  error text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_processing_jobs_status_priority on public.processing_jobs(status, priority desc, created_at asc);
create index if not exists idx_processing_jobs_user on public.processing_jobs(user_id, created_at desc);

-- 6. transcripts
create table if not exists public.transcripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null unique references public.projects(id) on delete cascade,
  language text,
  engine text,
  words jsonb not null default '[]'::jsonb,
  diarization jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 7. editing_templates
create table if not exists public.editing_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  aspect_ratio text not null default '9:16',
  prompt_preset text not null default '',
  brand_config jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_editing_templates_user on public.editing_templates(user_id);

-- 8. subscriptions
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  plan_id text not null default 'free' references public.plan_configs(plan_id),
  billing_interval text not null default 'month' check (billing_interval in ('month', 'year')),
  status text not null default 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default timezone('utc', now())
);

-- 9. credit_transactions
create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  delta integer not null,
  balance_after integer not null,
  tx_type text not null,
  description text not null default '',
  stripe_payment_intent_id text,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_credit_tx_user on public.credit_transactions(user_id, created_at desc);

-- 10. usage_records
create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  delta_minutes integer not null,
  reason text not null,
  period_start timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_usage_records_user on public.usage_records(user_id, created_at desc);

-- 11. exports
create table if not exists public.exports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  revision text not null,
  kind text not null default 'auto_edit',
  object_key text,
  aspect_ratio text,
  resolution text,
  encoder text,
  duration_seconds numeric(10,3),
  size_bytes bigint not null default 0,
  effects_applied jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_exports_user on public.exports(user_id, created_at desc);

-- 12. notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'info',
  title text not null,
  body text not null default '',
  project_id uuid references public.projects(id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_notifications_user on public.notifications(user_id, created_at desc);

-- 13. admin_audit_logs
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  resource_type text,
  resource_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address text,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_admin_audit_created on public.admin_audit_logs(created_at desc);

-- Support tickets
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  admin_reply text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- updated_at triggers
drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists trg_projects_updated on public.projects;
create trigger trg_projects_updated before update on public.projects for each row execute function public.set_updated_at();
drop trigger if exists trg_jobs_updated on public.processing_jobs;
create trigger trg_jobs_updated before update on public.processing_jobs for each row execute function public.set_updated_at();
drop trigger if exists trg_transcripts_updated on public.transcripts;
create trigger trg_transcripts_updated before update on public.transcripts for each row execute function public.set_updated_at();
drop trigger if exists trg_templates_updated on public.editing_templates;
create trigger trg_templates_updated before update on public.editing_templates for each row execute function public.set_updated_at();
drop trigger if exists trg_subs_updated on public.subscriptions;
create trigger trg_subs_updated before update on public.subscriptions for each row execute function public.set_updated_at();
drop trigger if exists trg_support_updated on public.support_tickets;
create trigger trg_support_updated before update on public.support_tickets for each row execute function public.set_updated_at();

-- Enable Row Level Security on every table
alter table public.profiles enable row level security;
alter table public.plan_configs enable row level security;
alter table public.credit_packs enable row level security;
alter table public.feature_flags enable row level security;
alter table public.projects enable row level security;
alter table public.videos enable row level security;
alter table public.clips enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.transcripts enable row level security;
alter table public.editing_templates enable row level security;
alter table public.subscriptions enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.usage_records enable row level security;
alter table public.exports enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.support_tickets enable row level security;

-- RLS Policies: Tenant Isolation + Admin Overrides
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles_update_own_safe" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

create policy "plan_configs_public_read" on public.plan_configs for select using (true);
create policy "plan_configs_admin_write" on public.plan_configs for all using (public.is_admin()) with check (public.is_admin());

create policy "credit_packs_public_read" on public.credit_packs for select using (true);
create policy "credit_packs_admin_write" on public.credit_packs for all using (public.is_admin()) with check (public.is_admin());

create policy "feature_flags_public_read" on public.feature_flags for select using (true);
create policy "feature_flags_admin_write" on public.feature_flags for all using (public.is_admin()) with check (public.is_admin());

create policy "projects_tenant_all" on public.projects for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "videos_tenant_all" on public.videos for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "clips_tenant_all" on public.clips for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "processing_jobs_tenant_all" on public.processing_jobs for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "transcripts_tenant_all" on public.transcripts for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "editing_templates_select" on public.editing_templates for select using (user_id = auth.uid() or is_public or public.is_admin());
create policy "editing_templates_write" on public.editing_templates for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "subscriptions_select_own_or_admin" on public.subscriptions for select using (user_id = auth.uid() or public.is_admin());
create policy "credit_transactions_select_own_or_admin" on public.credit_transactions for select using (user_id = auth.uid() or public.is_admin());
create policy "usage_records_select_own_or_admin" on public.usage_records for select using (user_id = auth.uid() or public.is_admin());
create policy "exports_tenant_all" on public.exports for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "notifications_tenant_all" on public.notifications for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "admin_audit_logs_admin_only" on public.admin_audit_logs for all using (public.is_admin()) with check (public.is_admin());
create policy "support_tickets_tenant_select" on public.support_tickets for select using (user_id = auth.uid() or public.is_admin());
create policy "support_tickets_tenant_insert" on public.support_tickets for insert with check (user_id = auth.uid());
create policy "support_tickets_admin_update" on public.support_tickets for update using (public.is_admin()) with check (public.is_admin());

-- Auto-create profile row on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data->>'display_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Seed default configurable plan rows (prices configurable in Admin Panel)
insert into public.plan_configs (plan_id, name, monthly_price_cents, annual_price_cents, currency, minutes_allowance, storage_quota_gb, max_resolution, watermark_free, max_team_seats, api_rate_limit, features_json)
values
  ('free', 'Free', 0, 0, 'usd', 30, 2, '720p', false, 1, 0, '[]'::jsonb),
  ('starter', 'Starter', 1900, 18000, 'usd', 150, 25, '1080p', true, 1, 0, '["brand_kit","enhance_speech","thumbnails","broll","publishing"]'::jsonb),
  ('pro', 'Pro', 4900, 46800, 'usd', 500, 100, '4k', true, 1, 60, '["brand_kit","enhance_speech","thumbnails","broll","publishing","ai_producer","catalog_search","dubbing","export_xml","batch_zip","gallery_publish","api_keys"]'::jsonb),
  ('business', 'Business', 14900, 142800, 'usd', 1500, 500, '4k', true, 10, 300, '["brand_kit","enhance_speech","thumbnails","broll","publishing","ai_producer","catalog_search","dubbing","export_xml","batch_zip","gallery_publish","api_keys","teams"]'::jsonb)
on conflict (plan_id) do nothing;
