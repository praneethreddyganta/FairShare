-- Run once in the Supabase SQL editor on a database that already has upgrade-004.
-- Tags: you set only your own, not even the head can set someone else's.
begin;

create or replace function public.set_tag(p_member uuid, p_tag text) returns void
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

-- adding the same Gmail again must not rename them
create or replace function public.add_member_by_email(p_group uuid, p_name text, p_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare mid uuid; uid uuid; em text := lower(trim(p_email));
begin
  if not is_head(p_group) then raise exception 'only the group head can add by email'; end if;
  select id into uid from profiles where email = em;
  insert into members (group_id, user_id, display_name, email, status)
  values (p_group, uid, coalesce(nullif(trim(p_name), ''), split_part(em, '@', 1)), em, 'active')
  on conflict (group_id, email) where email is not null
  do update set status = 'active' -- their name stays theirs
  returning id into mid;
  return mid;
end $$;

commit;
