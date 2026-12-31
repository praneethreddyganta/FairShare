-- Fairshare schema. Run once in the Supabase SQL editor (or `supabase db push`).
-- Access control = Row-Level Security. A user can only touch groups where they are an ACTIVE member.

-- ───────────── tables ─────────────
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  name text not null,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  currency text not null default '₹' check (char_length(currency) between 1 and 4),
  created_at timestamptz not null default now()
);

-- invite codes live in their own table so only the head can ever read them
create table public.group_invites (
  group_id uuid primary key references public.groups on delete cascade,
  code text not null unique
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid references public.profiles on delete set null, -- null = name-only member
  display_name text not null check (char_length(display_name) between 1 and 40),
  email text check (email is null or email = lower(email)),
  role text not null default 'member' check (role in ('head', 'member')),
  status text not null default 'active' check (status in ('pending', 'active', 'rejected', 'left')),
  created_at timestamptz not null default now(),
  unique (id, group_id)
);
create unique index members_group_user on public.members (group_id, user_id) where user_id is not null;
create unique index members_group_email on public.members (group_id, email) where email is not null;
create unique index members_one_head on public.members (group_id) where role = 'head' and status = 'active';
create index members_user on public.members (user_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  name text not null,
  unit text not null default 'pc',
  unique (id, group_id)
);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  settled_by uuid not null,
  settled_at timestamptz not null default now(),
  transfers jsonb not null default '[]',
  foreign key (settled_by, group_id) references public.members (id, group_id)
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  item_id uuid not null,
  qty int not null check (qty > 0 and qty <= 10000),
  amount bigint not null check (amount >= 0), -- minor units (paise)
  paid_by uuid not null,
  purchased_at timestamptz not null default now(),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  settlement_id uuid references public.settlements,
  carried boolean not null default false, -- leftover stock re-entered by a settlement, not a real purchase
  foreign key (item_id, group_id) references public.items (id, group_id),
  foreign key (paid_by, group_id) references public.members (id, group_id),
  foreign key (created_by, group_id) references public.members (id, group_id)
);
create index purchases_group on public.purchases (group_id, purchased_at);

create table public.logs (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  item_id uuid not null,
  member_id uuid not null, -- who ate
  qty int not null check (qty > 0 and qty <= 1000),
  eaten_at timestamptz not null default now(),
  entered_by uuid not null, -- who typed it in
  created_at timestamptz not null default now(),
  deleted_at timestamptz, -- soft delete = undo; clearing it = redo
  settlement_id uuid references public.settlements,
  foreign key (item_id, group_id) references public.items (id, group_id),
  foreign key (member_id, group_id) references public.members (id, group_id),
  foreign key (entered_by, group_id) references public.members (id, group_id)
);
create index logs_group on public.logs (group_id, eaten_at);

create table public.audit_log (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups on delete cascade,
  actor_member uuid,
  table_name text not null,
  row_id uuid not null,
  action text not null,
  old_row jsonb,
  new_row jsonb,
  at timestamptz not null default now()
);
create index audit_group on public.audit_log (group_id, at desc);

-- ───────────── helpers ─────────────
create function public.is_active_member(gid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from members
    where group_id = gid and user_id = auth.uid() and status = 'active'
  );
$$;

create function public.is_head(gid uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from members
    where group_id = gid and user_id = auth.uid() and status = 'active' and role = 'head'
  );
$$;

create function public.my_member_id(gid uuid) returns uuid
language sql security definer stable set search_path = public as $$
  select id from members where group_id = gid and user_id = auth.uid() and status = 'active' limit 1;
$$;

create function public.new_invite_code() returns text
language sql volatile as $$
  select substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 12);
$$;

-- ───────────── triggers ─────────────
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, name, avatar_url)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  -- groups that added this Gmail address before the person ever signed in
  update members set user_id = new.id
   where email = lower(new.email) and user_id is null;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create function public.lock_group_id() returns trigger
language plpgsql as $$
begin
  if new.group_id <> old.group_id then
    raise exception 'group_id cannot change';
  end if;
  return new;
end $$;
create trigger purchases_lock before update on public.purchases for each row execute function public.lock_group_id();
create trigger logs_lock before update on public.logs for each row execute function public.lock_group_id();

create function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare act text;
begin
  if tg_op = 'INSERT' then
    act := 'insert';
  elsif old.deleted_at is null and new.deleted_at is not null then
    act := 'delete';
  elsif old.deleted_at is not null and new.deleted_at is null then
    act := 'restore';
  else
    act := 'update';
  end if;
  insert into audit_log (group_id, actor_member, table_name, row_id, action, old_row, new_row)
  values (
    new.group_id,
    (select id from members where group_id = new.group_id and user_id = auth.uid() limit 1),
    tg_table_name, new.id, act,
    case when tg_op = 'UPDATE' then to_jsonb(old) end,
    to_jsonb(new)
  );
  return new;
end $$;
create trigger purchases_audit after insert or update on public.purchases for each row execute function public.audit_row();
create trigger logs_audit after insert or update on public.logs for each row execute function public.audit_row();

-- ───────────── row-level security ─────────────
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_invites enable row level security;
alter table public.members enable row level security;
alter table public.items enable row level security;
alter table public.settlements enable row level security;
alter table public.purchases enable row level security;
alter table public.logs enable row level security;
alter table public.audit_log enable row level security;

create policy profiles_self on public.profiles for select using (id = auth.uid());
create policy profiles_self_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- pending users may see the group NAME on the "waiting for approval" screen, nothing else
create policy groups_read on public.groups for select using (
  exists (select 1 from public.members m
          where m.group_id = groups.id and m.user_id = auth.uid() and m.status in ('pending', 'active'))
);
create policy groups_update on public.groups for update using (public.is_head(id)) with check (public.is_head(id));

create policy invites_head on public.group_invites for select using (public.is_head(group_id));

create policy members_read on public.members for select using (
  user_id = auth.uid() or public.is_active_member(group_id)
);
-- name-only members can be added by any active member; everything else goes through the RPCs below
create policy members_add_nameonly on public.members for insert with check (
  public.is_active_member(group_id) and user_id is null and email is null
  and role = 'member' and status = 'active'
);

create policy items_read on public.items for select using (public.is_active_member(group_id));
create policy items_add on public.items for insert with check (public.is_active_member(group_id));

create policy settlements_read on public.settlements for select using (public.is_active_member(group_id));

create policy purchases_read on public.purchases for select using (public.is_active_member(group_id));
create policy purchases_add on public.purchases for insert with check (
  public.is_active_member(group_id) and created_by = public.my_member_id(group_id)
);
create policy purchases_edit on public.purchases for update
  using (public.is_active_member(group_id)) with check (public.is_active_member(group_id));

create policy logs_read on public.logs for select using (public.is_active_member(group_id));
create policy logs_add on public.logs for insert with check (
  public.is_active_member(group_id) and entered_by = public.my_member_id(group_id)
);
create policy logs_edit on public.logs for update
  using (public.is_active_member(group_id)) with check (public.is_active_member(group_id));

create policy audit_read on public.audit_log for select using (public.is_active_member(group_id));
-- no insert/update/delete policies on audit_log, settlements, group_invites: only triggers/RPCs write them.
-- no delete policy on purchases or logs: undo is a soft delete.

-- ───────────── RPCs (security definer; each checks who is calling) ─────────────
create function public.create_group(p_name text, p_currency text default '₹') returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid; uname text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select name into uname from profiles where id = auth.uid();
  insert into groups (name, currency) values (trim(p_name), coalesce(nullif(trim(p_currency), ''), '₹')) returning id into gid;
  insert into group_invites (group_id, code) values (gid, new_invite_code());
  insert into members (group_id, user_id, display_name, email, role, status)
  select gid, p.id, p.name, p.email, 'head', 'active' from profiles p where p.id = auth.uid();
  insert into items (group_id, name, unit) values (gid, 'Egg', 'egg');
  return gid;
end $$;

-- join via invite link or code: creates a PENDING request, never grants access
create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare gid uuid; existing members; p profiles;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select group_id into gid from group_invites where code = trim(p_code);
  if gid is null then raise exception 'invalid or expired invite code'; end if;
  select * into p from profiles where id = auth.uid();
  select * into existing from members where group_id = gid and user_id = auth.uid();
  if found then
    if existing.status = 'rejected' then raise exception 'request was rejected by the group head'; end if;
    if existing.status = 'left' then
      update members set status = 'pending', role = 'member' where id = existing.id;
    end if;
    return gid;
  end if;
  -- a name-only/email-added slot for this Gmail already exists -> link it, already approved
  select * into existing from members where group_id = gid and email = p.email and user_id is null;
  if found then
    update members set user_id = auth.uid() where id = existing.id;
    return gid;
  end if;
  insert into members (group_id, user_id, display_name, email, status)
  values (gid, auth.uid(), p.name, p.email, 'pending');
  return gid;
end $$;

create function public.approve_member(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  select group_id into gid from members where id = p_member and status = 'pending';
  if gid is null or not is_head(gid) then raise exception 'not allowed'; end if;
  update members set status = 'active' where id = p_member;
end $$;

create function public.reject_member(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  select group_id into gid from members where id = p_member and status = 'pending';
  if gid is null or not is_head(gid) then raise exception 'not allowed'; end if;
  update members set status = 'rejected' where id = p_member;
end $$;

-- head adds someone by Gmail: approved immediately, linked when they first sign in with that account
create function public.add_member_by_email(p_group uuid, p_name text, p_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare mid uuid; uid uuid; em text := lower(trim(p_email));
begin
  if not is_head(p_group) then raise exception 'only the group head can add by email'; end if;
  select id into uid from profiles where email = em;
  insert into members (group_id, user_id, display_name, email, status)
  values (p_group, uid, coalesce(nullif(trim(p_name), ''), split_part(em, '@', 1)), em, 'active')
  on conflict (group_id, email) where email is not null
  do update set status = 'active', display_name = excluded.display_name
  returning id into mid;
  return mid;
end $$;

-- head attaches a Gmail to a name-only member: same row, so their history follows them
create function public.link_member_email(p_member uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare m members; uid uuid; em text := lower(trim(p_email));
begin
  select * into m from members where id = p_member and user_id is null and status = 'active';
  if m.id is null or not is_head(m.group_id) then raise exception 'only the group head can link a member without an account'; end if;
  if coalesce(em, '') not like '%_@_%' then raise exception 'enter a valid email'; end if;
  select id into uid from profiles where email = em;
  if exists (select 1 from members where group_id = m.group_id and id <> m.id and (email = em or user_id = uid)) then
    raise exception 'that Gmail is already in this flat';
  end if;
  update members set email = em, user_id = uid where id = m.id;
end $$;

create function public.remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m members;
begin
  select * into m from members where id = p_member;
  if m.id is null or not is_head(m.group_id) then raise exception 'only the group head can remove members'; end if;
  if m.role = 'head' then raise exception 'transfer the head role first'; end if;
  update members set status = 'left' where id = p_member; -- history stays, balances stay correct
end $$;

create function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m members;
begin
  select * into m from members where group_id = p_group and user_id = auth.uid() and status = 'active';
  if m.id is null then raise exception 'not a member'; end if;
  if m.role = 'head' and exists (select 1 from members where group_id = p_group and status = 'active' and id <> m.id) then
    raise exception 'transfer the head role before leaving';
  end if;
  update members set status = 'left', role = 'member' where id = m.id;
end $$;

create function public.transfer_head(p_group uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_head(p_group) then raise exception 'only the head can do this'; end if;
  if not exists (select 1 from members where id = p_to and group_id = p_group and status = 'active' and user_id is not null) then
    raise exception 'new head must be an active member with an account';
  end if;
  update members set role = 'member' where group_id = p_group and role = 'head';
  update members set role = 'head' where id = p_to;
end $$;

-- old link stops working at once; unapproved requests are dropped; existing members stay
create function public.regenerate_invite(p_group uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := new_invite_code();
begin
  if not is_head(p_group) then raise exception 'only the head can do this'; end if;
  update group_invites set code = c where group_id = p_group;
  delete from members where group_id = p_group and status = 'pending';
  return c;
end $$;

-- Close the current cycle. The app computes transfers + carry-over stock (see lib/balances.ts)
-- and sends them here so everything lands in one transaction. p_ids = the purchase and log rows the app
-- computed from; if any was already settled or undone meanwhile, nothing changes (no double carry-over).
-- Rows entered after the app loaded are not in p_ids and stay open.
create function public.apply_settlement(p_group uuid, p_ids uuid[], p_transfers jsonb, p_carry jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare sid uuid; me uuid := my_member_id(p_group); c jsonb; n_purchases int; n_logs int;
begin
  if me is null then raise exception 'not allowed'; end if;
  insert into settlements (group_id, settled_by, transfers) values (p_group, me, coalesce(p_transfers, '[]')) returning id into sid;
  update purchases set settlement_id = sid
   where group_id = p_group and settlement_id is null and deleted_at is null and id = any(p_ids);
  get diagnostics n_purchases = row_count;
  update logs set settlement_id = sid
   where group_id = p_group and settlement_id is null and deleted_at is null and id = any(p_ids);
  get diagnostics n_logs = row_count;
  if n_purchases + n_logs = 0 or n_purchases + n_logs <> cardinality(p_ids) then
    raise exception 'entries changed since this screen loaded, check the totals and settle again';
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_carry, '[]')) loop
    insert into purchases (group_id, item_id, qty, amount, paid_by, purchased_at, created_by, carried)
    values (p_group, (c ->> 'item_id')::uuid, (c ->> 'qty')::int, (c ->> 'amount')::bigint,
            (c ->> 'paid_by')::uuid, (c ->> 'purchased_at')::timestamptz, me, true);
  end loop;
  return sid;
end $$;

-- table access for the Data API. Projects created with "Grant API access to new tables automatically"
-- OFF get no default grants, so we grant explicitly. Signed-out (anon) gets nothing. RLS above still decides rows.
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, update on public.groups to authenticated;
grant select on public.group_invites to authenticated;
grant select, insert on public.members to authenticated;
grant select, insert on public.items to authenticated;
grant select on public.settlements to authenticated;
grant select, insert, update on public.purchases to authenticated;
grant select, insert, update on public.logs to authenticated;
grant select on public.audit_log to authenticated;

-- lock RPCs down: signed-in users only
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'create_group','join_group','approve_member','reject_member','add_member_by_email','link_member_email',
      'remove_member','leave_group','transfer_head','regenerate_invite','apply_settlement')
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

-- live updates so flatmates see each other's taps instantly (skip if the publication doesn't exist)
do $$ begin
  alter publication supabase_realtime add table public.logs, public.purchases, public.members;
exception when undefined_object then null; end $$;

-- ───────────── notifications ─────────────
-- one row per browser/phone that said yes to push
create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_user on public.push_subscriptions (user_id);

-- no row = everything on
create table public.notification_prefs (
  user_id uuid primary key references public.profiles on delete cascade,
  activity boolean not null default true,
  low_stock boolean not null default true,
  reminder boolean not null default true
);

-- what was already announced, so nobody is told the same thing twice. Server only.
create table public.notifications_sent (
  key text primary key,
  sent_at timestamptz not null default now()
);

-- emoji reactions on a log or purchase
create table public.reactions (
  group_id uuid not null references public.groups on delete cascade,
  target_id uuid not null, -- logs.id or purchases.id
  member_id uuid not null,
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  primary key (group_id, target_id, member_id, emoji),
  foreign key (member_id, group_id) references public.members (id, group_id)
);

alter table public.push_subscriptions enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.notifications_sent enable row level security;
alter table public.reactions enable row level security;

create policy push_read on public.push_subscriptions for select using (user_id = auth.uid());
create policy push_remove on public.push_subscriptions for delete using (user_id = auth.uid());
create policy prefs_read on public.notification_prefs for select using (user_id = auth.uid());
create policy prefs_add on public.notification_prefs for insert with check (user_id = auth.uid());
create policy prefs_edit on public.notification_prefs for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reactions_read on public.reactions for select using (public.is_active_member(group_id));
create policy reactions_add on public.reactions for insert with check (
  public.is_active_member(group_id) and member_id = public.my_member_id(group_id)
);
create policy reactions_remove on public.reactions for delete using (
  public.is_active_member(group_id) and member_id = public.my_member_id(group_id)
);

-- an RPC, not an insert: when a second person signs in on a shared browser the same endpoint must move to them
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

grant select, delete on public.push_subscriptions to authenticated;
grant select, insert, update on public.notification_prefs to authenticated;
grant select, insert, delete on public.reactions to authenticated;

-- the app's server (secret key) sends the pushes. It skips RLS but still needs table grants.
grant usage on schema public to service_role;
grant select on public.groups, public.members, public.items, public.purchases, public.logs, public.notification_prefs to service_role;
grant select, delete on public.push_subscriptions to service_role;
grant select, insert on public.notifications_sent to service_role;

do $$ begin
  alter publication supabase_realtime add table public.reactions;
exception when undefined_object then null; end $$;

-- ───────────── names, memes, settle before leaving ─────────────

alter table public.notification_prefs
  add column meme text not null default 'off' check (meme in ('off', 'te', 'en', 'hi'));
alter table public.members add column tag text check (char_length(tag) <= 30);

create function public.rename_me(p_group uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := my_member_id(p_group); n text := trim(p_name);
begin
  if me is null then raise exception 'not allowed'; end if;
  if n is null or char_length(n) not between 1 and 40 then raise exception 'enter a name of up to 40 letters'; end if;
  update members set display_name = n where id = me;
end $$;
revoke all on function public.rename_me(uuid, text) from public, anon;
grant execute on function public.rename_me(uuid, text) to authenticated;

-- a short tag beside a name. You set only your own, not even the head can set someone else's.
create function public.set_tag(p_member uuid, p_tag text) returns void
language plpgsql security definer set search_path = public as $$
declare m members; t text := nullif(trim(p_tag), '');
begin
  select * into m from members where id = p_member and status = 'active';
  if m.id is null or m.id is distinct from my_member_id(m.group_id) then
    raise exception 'you can only change your own tag';
  end if;
  if char_length(t) > 30 then raise exception 'a tag can be up to 30 letters'; end if;
  update members set tag = t where id = p_member;
end $$;
revoke all on function public.set_tag(uuid, text) from public, anon;
grant execute on function public.set_tag(uuid, text) to authenticated;

-- settled = no eggs eaten and no purchase of theirs since the last settle-up.
-- Leftover stock a settle-up carries over does not count, or whoever paid for it could never leave.
create function public.require_settled(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from logs where member_id = p_member and settlement_id is null and deleted_at is null) then
    raise exception 'settle up first: there are unsettled eggs eaten';
  end if;
  if exists (select 1 from purchases where paid_by = p_member and settlement_id is null and deleted_at is null and not carried) then
    raise exception 'settle up first: there is an unsettled purchase';
  end if;
end $$;
revoke all on function public.require_settled(uuid) from public, anon, authenticated;

create or replace function public.remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m members;
begin
  select * into m from members where id = p_member;
  if m.id is null or not is_head(m.group_id) then raise exception 'only the group head can remove members'; end if;
  if m.role = 'head' then raise exception 'transfer the head role first'; end if;
  perform require_settled(p_member);
  update members set status = 'left' where id = p_member; -- history stays, balances stay correct
end $$;

create or replace function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m members;
begin
  select * into m from members where group_id = p_group and user_id = auth.uid() and status = 'active';
  if m.id is null then raise exception 'not a member'; end if;
  if m.role = 'head' and exists (select 1 from members where group_id = p_group and status = 'active' and id <> m.id) then
    raise exception 'transfer the head role before leaving';
  end if;
  perform require_settled(m.id);
  update members set status = 'left', role = 'member' where id = m.id;
end $$;


-- ───────────── duties and tickets ─────────────

create table public.duties (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  mode text not null default 'weekly' check (mode in ('fixed', 'weekly', 'daily')),
  member_ids uuid[] not null check (cardinality(member_ids) between 1 and 50), -- turn order; the first has it on start_on
  start_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index duties_group on public.duties (group_id);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups on delete cascade,
  duty_name text not null check (char_length(duty_name) between 1 and 40), -- kept even if the duty is deleted
  member_id uuid not null, -- who did not do it
  raised_by uuid not null,
  day date not null,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  foreign key (member_id, group_id) references public.members (id, group_id),
  foreign key (raised_by, group_id) references public.members (id, group_id)
);
create index tickets_group on public.tickets (group_id, created_at);

alter table public.duties enable row level security;
alter table public.tickets enable row level security;

-- everyone in the flat sees duties; only the head sets them up
create policy duties_read on public.duties for select using (public.is_active_member(group_id));
create policy duties_add on public.duties for insert with check (public.is_head(group_id));
create policy duties_edit on public.duties for update using (public.is_head(group_id)) with check (public.is_head(group_id));
create policy duties_remove on public.duties for delete using (public.is_head(group_id));

-- anyone can raise a ticket; only the person who raised it or the head can close it
create policy tickets_read on public.tickets for select using (public.is_active_member(group_id));
create policy tickets_add on public.tickets for insert with check (
  public.is_active_member(group_id) and raised_by = public.my_member_id(group_id) and closed_at is null
);
create policy tickets_close on public.tickets for update
  using (public.is_head(group_id) or raised_by = public.my_member_id(group_id))
  with check (public.is_head(group_id) or raised_by = public.my_member_id(group_id));

grant select, insert, update, delete on public.duties to authenticated;
grant select, insert on public.tickets to authenticated;
grant update (closed_at) on public.tickets to authenticated;
grant select on public.tickets to service_role;

do $$ begin
  alter publication supabase_realtime add table public.duties, public.tickets;
exception when undefined_object then null; end $$;

