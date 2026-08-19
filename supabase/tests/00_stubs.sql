-- ===========================================================================
-- Stand-ins for the parts of a hosted Supabase project that the migrations
-- depend on but do not create: the `auth` and `storage` schemas, and the three
-- roles the policies are written against.
--
-- This is NOT a Supabase emulator and it is never applied to a real project.
-- It exists so that `npm run db:test` can load the real migrations into a
-- throwaway local database and exercise the real policies — which is the only
-- way to prove a negative access case. Reading the SQL cannot.
--
-- `auth.uid()` reads the same setting Supabase uses, so a test can change
-- identity with `set_config('request.jwt.claim.sub', …)`.
-- ===========================================================================

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

create schema if not exists auth;
create schema if not exists storage;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Supabase resolves the current user from the request JWT. The same mechanism
-- is used here so tests can switch identity with set_config().
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

-- Supabase exposes the JWT email claim the same way it exposes the subject.
-- `claim_hero_nominations()` matches on it.
create or replace function auth.email()
returns text
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.email', true), '');
$$;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid,
  metadata jsonb,
  created_at timestamptz not null default now()
);

alter table storage.objects enable row level security;

-- storage.foldername() splits an object path; the policies use its first
-- element to compare the owning folder with auth.uid().
create or replace function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select string_to_array(name, '/');
$$;
