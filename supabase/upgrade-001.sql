-- Run once in the Supabase SQL editor on a database created from the earlier schema.sql,
-- then deploy the app. New databases only need schema.sql.
begin;

drop function public.apply_settlement(uuid, timestamptz, jsonb, jsonb);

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
    insert into purchases (group_id, item_id, qty, amount, paid_by, purchased_at, created_by)
    values (p_group, (c ->> 'item_id')::uuid, (c ->> 'qty')::int, (c ->> 'amount')::bigint,
            (c ->> 'paid_by')::uuid, (c ->> 'purchased_at')::timestamptz, me);
  end loop;
  return sid;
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

revoke all on function public.apply_settlement(uuid, uuid[], jsonb, jsonb), public.link_member_email(uuid, text) from public, anon;
grant execute on function public.apply_settlement(uuid, uuid[], jsonb, jsonb), public.link_member_email(uuid, text) to authenticated;

commit;
