-- TradeSolo cloud backup. Run once in Supabase → SQL Editor → New query → Run.
-- Every tradesperson has their own login and only ever sees their own records and files.

-- 1. One table holds everything (jobs, materials, money, invoices…), keyed by owner + record id
create table if not exists public.records (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  kind text not null,
  job_id text,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);
create index if not exists records_owner_updated on public.records (owner, updated_at);

-- The server stamps the time on every change so phones stay in step
create or replace function public.stamp_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists records_stamp on public.records;
create trigger records_stamp before insert or update on public.records
  for each row execute function public.stamp_updated_at();

-- 2. Each login sees only its own rows
alter table public.records enable row level security;
drop policy if exists own_rows on public.records;
create policy own_rows on public.records for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
grant select, insert, update, delete on public.records to authenticated;
revoke all on public.records from anon;

-- 3. Live updates between a person's own phones
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; end $$;

-- 4. Private file storage: each person's files live in a folder named after their login id
insert into storage.buckets (id, name, public) values ('docs', 'docs', false)
  on conflict (id) do nothing;
drop policy if exists own_files on storage.objects;
create policy own_files on storage.objects for all to authenticated
  using (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
