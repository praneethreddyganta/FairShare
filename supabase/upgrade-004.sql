-- Run once in the Supabase SQL editor on a database that already has upgrade-003, BEFORE deploying the new app.
-- Flat duties (cooking, cleaning...) and tickets for duties that were not done. Only adds things.
begin;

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

commit;
