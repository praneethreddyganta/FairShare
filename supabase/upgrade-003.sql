-- Run once in the Supabase SQL editor on a database that already has upgrade-002, BEFORE deploying the new app.
-- Adds the meme setting, renaming yourself, name tags, and stops people leaving a flat before settling up.
begin;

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

-- a short tag beside a name, like a WhatsApp group member tag. Anyone in the flat can set anyone's.
create function public.set_tag(p_member uuid, p_tag text) returns void
language plpgsql security definer set search_path = public as $$
declare gid uuid; t text := nullif(trim(p_tag), '');
begin
  select group_id into gid from members where id = p_member and status = 'active';
  if gid is null or not is_active_member(gid) then raise exception 'not allowed'; end if;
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

commit;
