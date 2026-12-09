-- TradeSolo partnerships: two people, their own logins, one shared set of jobs and money.
-- Safe to run more than once. Applied by .github/workflows/supabase-functions.yml (or paste into the SQL editor).
-- How it works: a partnership is a "team". Its records are stored with owner = the team's id instead of a person's id.
-- A sole trader's records keep owner = their own login id, exactly as before.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id),
  unique (user_id)
);
create table if not exists public.team_invites (
  code text primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  created_by uuid not null default auth.uid(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid
);
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
-- Nothing reads these tables directly: only through the functions below
revoke all on public.teams, public.team_members, public.team_invites from anon, authenticated;

-- A record's owner can now be a team id, so it no longer has to be a login id
alter table public.records drop constraint if exists records_owner_fkey;

-- The team the signed-in person belongs to (null if they're a sole trader)
create or replace function public.my_team() returns uuid language sql stable security definer set search_path = public as $$
  select team_id from public.team_members where user_id = auth.uid()
$$;
grant execute on function public.my_team() to authenticated;

-- Records: your own, or your partnership's
drop policy if exists own_rows on public.records;
create policy own_rows on public.records for all to authenticated
  using (owner = (select auth.uid()) or owner = (select public.my_team()))
  with check (owner = (select auth.uid()) or owner = (select public.my_team()));

-- Files: your own folder, your partnership's folder, and (to read older photos) your partner's own folder
drop policy if exists own_files on storage.objects;
create policy own_files on storage.objects for all to authenticated
  using (bucket_id = 'docs' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (storage.foldername(name))[1] = (select public.my_team())::text
    or (storage.foldername(name))[1] in (select m.user_id::text from public.team_members m where m.team_id = (select public.my_team()))))
  with check (bucket_id = 'docs' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (storage.foldername(name))[1] = (select public.my_team())::text));

-- Who's in my partnership: { team, members: [{ id, email, me }] }
create or replace function public.team_info() returns jsonb language sql stable security definer set search_path = public as $$
  select case when t.team is null then jsonb_build_object('team', null, 'members', '[]'::jsonb) else jsonb_build_object(
    'team', t.team,
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'email', u.email, 'me', m.user_id = auth.uid()) order by m.joined_at)
      from public.team_members m join auth.users u on u.id = m.user_id where m.team_id = t.team), '[]'::jsonb)) end
  from (select public.my_team() as team) t
$$;
grant execute on function public.team_info() to authenticated;

-- Make an invite code for your partner. Starts the partnership if there isn't one yet, moving your records into it.
create or replace function public.create_invite() returns text language plpgsql security definer set search_path = public as $$
declare t uuid; c text; n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  t := public.my_team();
  if t is null then
    insert into public.teams default values returning id into t;
    insert into public.team_members (team_id, user_id) values (t, auth.uid());
    update public.records set owner = t where owner = auth.uid();
  end if;
  select count(*) into n from public.team_members where team_id = t;
  if n >= 2 then raise exception 'Your partnership already has two people'; end if;
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.team_invites (code, team_id) values (c, t);
  return c;
end $$;
grant execute on function public.create_invite() to authenticated;

-- Join a partnership with your partner's code. Your own records come with you into it.
create or replace function public.join_team(invite text) returns uuid language plpgsql security definer set search_path = public as $$
declare i public.team_invites; n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if public.my_team() is not null then raise exception 'You are already in a partnership'; end if;
  select * into i from public.team_invites where code = upper(trim(invite));
  if i.code is null or i.used_by is not null or i.expires_at < now() then raise exception 'That code is wrong or has run out. Ask your partner for a new one.'; end if;
  select count(*) into n from public.team_members where team_id = i.team_id;
  if n >= 2 then raise exception 'That partnership already has two people'; end if;
  insert into public.team_members (team_id, user_id) values (i.team_id, auth.uid());
  update public.team_invites set used_by = auth.uid() where code = i.code;
  -- Bring their records in, unless the partnership already has a record with the same id
  update public.records r set owner = i.team_id where r.owner = auth.uid()
    and not exists (select 1 from public.records x where x.owner = i.team_id and x.id = r.id);
  return i.team_id;
end $$;
grant execute on function public.join_team(text) to authenticated;

-- Leave the partnership. The shared jobs and money stay with your partner; your phone keeps its own copy.
create or replace function public.leave_team() returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.team_members where user_id = auth.uid();
end $$;
grant execute on function public.leave_team() to authenticated;
