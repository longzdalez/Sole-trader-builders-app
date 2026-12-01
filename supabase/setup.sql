-- Sole Traders: run this once in Supabase → SQL Editor → New query → Run.
-- Every person signs in with their own email, and can only ever see their own records and files.

-- 1. One table holds everything (jobs, materials, money, invoices…), one row per record per person
create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  kind text not null,
  job_id text,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists records_user_updated on public.records (user_id, updated_at);

-- The server stamps the time on every change so phones stay in step
create or replace function public.stamp_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.stamp_updated_at();

-- 2. Each person sees only their own rows
alter table public.records enable row level security;
drop policy if exists own_records on public.records;
create policy own_records on public.records for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.records to authenticated;
revoke all on public.records from anon;

-- 3. Live updates between a person's phones
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; end $$;

-- 4. Private storage for documents and photos, in a folder named after each person's id
insert into storage.buckets (id, name, public) values ('docs', 'docs', false)
  on conflict (id) do nothing;
drop policy if exists own_docs on storage.objects;
create policy own_docs on storage.objects for all to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 5. Feedback from testers and customers (Settings → Send feedback). Anyone signed in can send;
--    only you can read it, in the Supabase Table Editor.
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  message text not null check (length(message) between 1 and 5000),
  contact text,
  app_version text,
  device text
);
alter table public.feedback enable row level security;
drop policy if exists send_feedback on public.feedback;
create policy send_feedback on public.feedback for insert to anon, authenticated with check (true);
grant insert on public.feedback to anon, authenticated;

-- 6. Links to HMRC (Making Tax Digital). The HMRC sign-in is kept here, never on the phone,
--    and only the hmrc function (service role) can read or write it.
create table if not exists public.hmrc_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.hmrc_tokens enable row level security;
revoke all on public.hmrc_tokens from anon, authenticated;

-- Remove the old partnership-version setup if it was run before
drop trigger if exists autoconfirm_first on auth.users;
drop function if exists public.autoconfirm_first();
drop policy if exists team_all on public.records;
drop policy if exists docs_team on storage.objects;
