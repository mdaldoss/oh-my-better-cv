-- Oh My CV — multi-user platform schema
--
-- Replaces the anonymous, service-role-only scaffolding from 0001 with a real
-- multi-user model backed by Supabase Auth.
--
-- 0001 namespaced rows by a client-generated `owner_id text` and enabled RLS with
-- NO policies, so only the Edge Function (service role) could reach the data. That
-- is incompatible with `auth.uid()`. Nothing ever wrote to those tables, so they
-- are dropped rather than migrated.
--
-- Every user-owned table here is reachable directly from the browser with the anon
-- key: RLS is the only boundary, so each table gets an owner policy and none are
-- left policy-less by accident.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Drop the 0001 scaffolding
-- ---------------------------------------------------------------------------

drop table if exists public.tailor_sessions cascade;
drop table if exists public.cv_profiles cascade;

-- `set_updated_at` came from 0001 and may have been removed by the cascade above.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles — one row per auth user
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  display_name     text,
  locale           text not null default 'en',
  plan             text not null default 'free',
  -- Per-user overrides; null means "use the plan default" (see ai_quota_ok).
  ai_daily_limit   int,
  ai_monthly_limit int,
  onboarded_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Auto-create the profile row on signup. `security definer` because the inserting
-- role during signup is not the new user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- experience_profiles — the source of truth
-- ---------------------------------------------------------------------------
--
-- Deliberately hybrid: `raw_markdown` is the lossless original the user imported,
-- `data` is the structured ExperienceBank extracted from it. Generation falls back
-- to raw_markdown whenever extraction failed or has not run, so the feature never
-- hard-depends on the model having produced good JSON.

create table if not exists public.experience_profiles (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  name             text not null default 'My experience',
  raw_markdown     text not null default '',
  data             jsonb,
  is_primary       boolean not null default true,
  extraction_model text,
  extracted_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists experience_profiles_user_idx
  on public.experience_profiles (user_id);

create unique index if not exists experience_profiles_one_primary_idx
  on public.experience_profiles (user_id) where is_primary;

-- ---------------------------------------------------------------------------
-- resumes — cloud mirror of the local DbResume
-- ---------------------------------------------------------------------------
--
-- The app identifies resumes by a numeric `Date.now()` id, which is load-bearing
-- in the editor route guard, the injected CSS element ids and the v1 JSON export
-- format. Rather than churn all of that, the client id is carried verbatim as
-- `client_id` and this table keeps its own uuid pk.
--
-- Timestamps are likewise stored twice on purpose: `client_*` are epoch
-- milliseconds (what the client reads back, and what ResumeInfo.vue parses with
-- parseInt), while created_at/updated_at are real timestamptz for querying.

create table if not exists public.resumes (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  client_id         bigint not null,
  name              text not null default 'New Resume',
  markdown          text not null default '',
  css               text not null default '',
  styles            jsonb not null default '{}'::jsonb,
  client_created_at bigint not null,
  client_updated_at bigint not null,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, client_id)
);

create index if not exists resumes_user_updated_idx
  on public.resumes (user_id, client_updated_at desc);

-- ---------------------------------------------------------------------------
-- job_posts / tailor_runs / cover_letters — Phase 2-3 consumers
-- ---------------------------------------------------------------------------

create table if not exists public.job_posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text,
  company    text,
  url        text,
  raw_text   text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists job_posts_user_idx on public.job_posts (user_id, created_at desc);

create table if not exists public.tailor_runs (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  experience_profile_id uuid references public.experience_profiles (id) on delete set null,
  job_post_id           uuid references public.job_posts (id) on delete cascade,
  resume_id             uuid references public.resumes (id) on delete set null,
  -- Refinement chain: each "make it more aggressive" pass points at its predecessor.
  parent_run_id         uuid references public.tailor_runs (id) on delete set null,
  aggressiveness        smallint not null default 1 check (aggressiveness between 0 and 3),
  instructions          text,
  analysis              jsonb,
  tailored_markdown     text,
  model                 text,
  tokens_in             int,
  tokens_out            int,
  created_at            timestamptz not null default now()
);

create index if not exists tailor_runs_user_idx on public.tailor_runs (user_id, created_at desc);
create index if not exists tailor_runs_job_idx on public.tailor_runs (job_post_id, created_at desc);

create table if not exists public.cover_letters (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  job_post_id   uuid references public.job_posts (id) on delete cascade,
  tailor_run_id uuid references public.tailor_runs (id) on delete set null,
  hints         text,
  tone          text,
  markdown      text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists cover_letters_user_idx on public.cover_letters (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- user_templates — Phase 4 consumer
-- ---------------------------------------------------------------------------

create table if not exists public.user_templates (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  name         text not null default 'My template',
  kind         text not null check (kind in ('html', 'docx')),
  html         text not null default '',
  css          text not null default '',
  styles       jsonb,
  placeholders jsonb,
  source_path  text,
  preview_path text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists user_templates_user_idx on public.user_templates (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- ai_usage — quota accounting
-- ---------------------------------------------------------------------------
--
-- Written ONLY by the Edge Function's service-role client. Users get a SELECT
-- policy and nothing else, so quota rows cannot be forged or deleted from the
-- browser. This is the whole integrity argument for the quota — do not add an
-- insert/update/delete policy here.

create table if not exists public.ai_usage (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null,
  model      text,
  tokens_in  int,
  tokens_out int,
  ok         boolean not null default true,
  error      text,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_user_created_idx on public.ai_usage (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'experience_profiles', 'resumes', 'job_posts',
    'cover_letters', 'user_templates'
  ] loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I
         for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles            enable row level security;
alter table public.experience_profiles enable row level security;
alter table public.resumes             enable row level security;
alter table public.job_posts           enable row level security;
alter table public.tailor_runs         enable row level security;
alter table public.cover_letters       enable row level security;
alter table public.user_templates      enable row level security;
alter table public.ai_usage            enable row level security;

-- profiles keys off `id`, not `user_id`.
drop policy if exists profiles_owner on public.profiles;
create policy profiles_owner on public.profiles
  for all to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

do $$
declare
  t text;
begin
  foreach t in array array[
    'experience_profiles', 'resumes', 'job_posts',
    'tailor_runs', 'cover_letters', 'user_templates'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format(
      'create policy %I on public.%I
         for all to authenticated
         using (auth.uid() = user_id)
         with check (auth.uid() = user_id)',
      t || '_owner', t
    );
  end loop;
end;
$$;

-- Read-only for the owner; inserts come from the service role only.
drop policy if exists ai_usage_owner_read on public.ai_usage;
create policy ai_usage_owner_read on public.ai_usage
  for select to authenticated
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Quota
-- ---------------------------------------------------------------------------

create or replace function public.ai_quota_ok(p_user_id uuid)
returns table (
  allowed     boolean,
  reason      text,
  used_day    int,
  limit_day   int,
  used_month  int,
  limit_month int
)
language plpgsql security definer set search_path = public as $$
declare
  v_plan        text;
  v_limit_day   int;
  v_limit_month int;
  v_used_day    int;
  v_used_month  int;
begin
  select p.plan, p.ai_daily_limit, p.ai_monthly_limit
    into v_plan, v_limit_day, v_limit_month
    from public.profiles p
   where p.id = p_user_id;

  if not found then
    -- No profile row means the signup trigger did not run; fail closed.
    return query select false, 'no_profile'::text, 0, 0, 0, 0;
    return;
  end if;

  v_limit_day   := coalesce(v_limit_day,   case v_plan when 'pro' then 200  else 15  end);
  v_limit_month := coalesce(v_limit_month, case v_plan when 'pro' then 3000 else 150 end);

  select count(*)::int into v_used_day
    from public.ai_usage
   where user_id = p_user_id and ok and created_at > now() - interval '24 hours';

  select count(*)::int into v_used_month
    from public.ai_usage
   where user_id = p_user_id and ok and created_at >= date_trunc('month', now());

  return query select
    (v_used_day < v_limit_day and v_used_month < v_limit_month),
    case
      when v_used_day   >= v_limit_day   then 'daily'
      when v_used_month >= v_limit_month then 'monthly'
      else ''
    end::text,
    v_used_day, v_limit_day, v_used_month, v_limit_month;
end;
$$;

revoke execute on function public.ai_quota_ok(uuid) from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------
--
-- Both buckets are private and namespaced by uid: objects must be stored at
-- "<uid>/<filename>" for the policies below to grant access.

insert into storage.buckets (id, name, public)
values ('user-uploads', 'user-uploads', false), ('user-templates', 'user-templates', false)
on conflict (id) do nothing;

do $$
declare
  b text;
begin
  foreach b in array array['user-uploads', 'user-templates'] loop
    execute format('drop policy if exists %I on storage.objects', b || '_owner');
    execute format(
      'create policy %I on storage.objects
         for all to authenticated
         using (bucket_id = %L and (storage.foldername(name))[1] = auth.uid()::text)
         with check (bucket_id = %L and (storage.foldername(name))[1] = auth.uid()::text)',
      b || '_owner', b, b
    );
  end loop;
end;
$$;
