-- Run once in the Supabase SQL editor on a database that already has upgrade-001, BEFORE deploying the new app.
-- It only adds things, so the old app keeps working. New databases only need schema.sql.
begin;

alter table public.purchases add column carried boolean not null default false;
-- a real purchase gets both timestamps from the same now(); a carry-over keeps its original purchase date
alter table public.purchases disable trigger purchases_audit;
update public.purchases set carried = true where purchased_at <> created_at;
alter table public.purchases enable trigger purchases_audit;

create or replace function public.apply_settlement(p_group uuid, p_ids uuid[], p_transfers jsonb, p_carry jsonb)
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

commit;
