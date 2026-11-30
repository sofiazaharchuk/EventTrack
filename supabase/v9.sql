-- v9: коментарі й «хто йде» у спільних просторах, нагадування на пошту.
-- Виконай у Supabase → SQL Editor. Безпечно запускати повторно.

alter table public.profiles add column if not exists email_reminders boolean not null default false;

-- коментарі до заходу (бачать усі учасники простору, пишуть теж усі, включно з viewer)
create table if not exists public.event_comments (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists event_comments_event_idx on public.event_comments (event_id, created_at);

-- позначка «я йду»
create table if not exists public.event_going (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.event_comments enable row level security;
alter table public.event_going    enable row level security;

drop policy if exists ec_select on public.event_comments;
drop policy if exists ec_insert on public.event_comments;
drop policy if exists ec_delete on public.event_comments;
create policy ec_select on public.event_comments for select using (public.is_member(public.event_ws(event_id)));
create policy ec_insert on public.event_comments for insert with check (user_id = auth.uid() and public.is_member(public.event_ws(event_id)));
create policy ec_delete on public.event_comments for delete using (user_id = auth.uid() or public.can_edit(public.event_ws(event_id)));

drop policy if exists eg_select on public.event_going;
drop policy if exists eg_insert on public.event_going;
drop policy if exists eg_delete on public.event_going;
create policy eg_select on public.event_going for select using (public.is_member(public.event_ws(event_id)));
create policy eg_insert on public.event_going for insert with check (user_id = auth.uid() and public.is_member(public.event_ws(event_id)));
create policy eg_delete on public.event_going for delete using (user_id = auth.uid());

grant select, insert, update, delete on public.event_comments, public.event_going to authenticated, service_role;
