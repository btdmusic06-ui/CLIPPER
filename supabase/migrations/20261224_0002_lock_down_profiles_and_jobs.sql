-- Lock down what a signed-in user can change through the Supabase API.
--
-- 1. profiles: the "profiles_update_own_safe" policy let users update their whole row, including
--    role, plan_id and credits. With open sign-up and no email confirmation, anyone could sign up
--    and PATCH /rest/v1/profiles?id=eq.<me> {"role":"admin"}, after which every "..._or_admin"
--    policy opened all tenants' data. A trigger now refuses changes to those columns when they come
--    through the public API roles (anon, authenticated) from anyone but an admin. The server
--    (service_role) and direct database access (postgres, migrations, the SQL editor) are not limited.
--    A trigger (not column grants) keeps admins able to manage other users' plans.
--
-- 2. processing_jobs, videos, exports: users could insert and edit these rows ("for all" policies),
--    including job payloads, priorities, statuses and storage object keys. They are written by the
--    server (service role, which bypasses RLS); users may now only read their own.
--
-- Safe to run more than once.

-- security invoker (the default): current_user is the role making the change, e.g. "authenticated".
create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') or public.is_admin() then
    return new;  -- the server, a migration or the SQL editor, or an admin
  end if;
  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.plan_id is distinct from old.plan_id
     or new.credits_used is distinct from old.credits_used
     or new.extra_credits is distinct from old.extra_credits
     or new.retention_days is distinct from old.retention_days
     or new.stripe_customer_id is distinct from old.stripe_customer_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Only display_name can be changed on your profile'
      using errcode = '42501';  -- insufficient_privilege
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_guard_privileged on public.profiles;
create trigger trg_profiles_guard_privileged
  before update on public.profiles
  for each row execute function public.guard_profile_privileged_columns();

-- Server-written tables: owners read, admins (and the service role) write.
drop policy if exists "processing_jobs_tenant_all" on public.processing_jobs;
drop policy if exists "processing_jobs_tenant_select" on public.processing_jobs;
drop policy if exists "processing_jobs_admin_write" on public.processing_jobs;
create policy "processing_jobs_tenant_select" on public.processing_jobs
  for select using (user_id = auth.uid() or public.is_admin());
create policy "processing_jobs_admin_write" on public.processing_jobs
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "videos_tenant_all" on public.videos;
drop policy if exists "videos_tenant_select" on public.videos;
drop policy if exists "videos_admin_write" on public.videos;
create policy "videos_tenant_select" on public.videos
  for select using (user_id = auth.uid() or public.is_admin());
create policy "videos_admin_write" on public.videos
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "exports_tenant_all" on public.exports;
drop policy if exists "exports_tenant_select" on public.exports;
drop policy if exists "exports_admin_write" on public.exports;
create policy "exports_tenant_select" on public.exports
  for select using (user_id = auth.uid() or public.is_admin());
create policy "exports_admin_write" on public.exports
  for all using (public.is_admin()) with check (public.is_admin());
