-- TradeSolo: lock-screen push reminders. Safe to run again.
-- push_subs   : each phone that allowed notifications (its push address), per login
-- push_queue  : reminders waiting to be sent at a time (the app keeps its own upcoming reminders here)
-- private_settings : server-only values (the push signing keys and the timer's key); no one can read it from the app
-- A timer (pg_cron) calls the "push" Edge Function every 2 minutes to send anything that's due.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sub jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists "own push subs" on public.push_subs;
create policy "own push subs" on public.push_subs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table if not exists public.push_queue (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  at timestamptz not null,
  title text not null,
  body text,
  url text,
  sent_at timestamptz,
  primary key (user_id, id)
);
create index if not exists push_queue_due on public.push_queue (at) where sent_at is null;
alter table public.push_queue enable row level security;
drop policy if exists "own push queue" on public.push_queue;
create policy "own push queue" on public.push_queue for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table if not exists public.private_settings (k text primary key, v text not null);
alter table public.private_settings enable row level security;
insert into public.private_settings (k, v) values ('cron_key', encode(extensions.gen_random_bytes(24), 'hex'))
  on conflict (k) do nothing;

-- Partnership: when a partner changes money, the other partner gets a push to check it
create or replace function public.push_partner_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind in ('money', 'genpay', 'iou') and new.data ? '_by'
     and (tg_op = 'INSERT' or (new.data ->> '_byAt') is distinct from (old.data ->> '_byAt')) then
    insert into public.push_queue (user_id, id, at, title, body, url)
    select m.user_id, 'chk-' || new.id || '-' || coalesce(new.data ->> '_byAt', ''), now(),
      'Your partner changed a payment',
      coalesce(nullif(new.data ->> 'desc', ''), 'A payment') || case when (new.data ->> 'amount') is not null then ' · £' || (new.data ->> 'amount') else '' end || '. Tap to check it.',
      '#/check'
    from public.team_members m
    where m.team_id = new.owner and m.user_id::text <> (new.data ->> '_by')
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists push_partner_change on public.records;
create trigger push_partner_change after insert or update on public.records
  for each row execute function public.push_partner_change();

-- Old sent reminders are tidied away after 30 days
-- The timer: every 2 minutes, ask the push function to send what's due
do $$ begin
  perform cron.unschedule('tradesolo-push') where exists (select 1 from cron.job where jobname = 'tradesolo-push');
  perform cron.schedule('tradesolo-push', '*/2 * * * *', $cron$
    select net.http_post(
      url := 'https://hgkqdpgwamvieyodaxjr.supabase.co/functions/v1/push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select v from public.private_settings where k = 'cron_key')),
      body := '{"action":"tick"}'::jsonb,
      timeout_milliseconds := 20000);
    delete from public.push_queue where sent_at < now() - interval '30 days';
  $cron$);
end $$;
