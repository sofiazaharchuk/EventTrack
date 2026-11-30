-- ============================================================
-- EventLog: схема для Supabase (Postgres)
-- Запусти повністю в SQL Editor. Безпечно для чистого проєкту.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- ENUM-и ----------
create type event_type   as enum ('conference','course','webinar','hackathon','olympiad','workshop','meetup','competition','other');
create type event_status as enum ('idea','registered','attended','completed','cancelled','missed');
create type my_role      as enum ('participant','listener','speaker','organizer','winner','volunteer');
create type member_role  as enum ('owner','editor','viewer');
create type file_kind    as enum ('certificate','presentation','material','photo','other');
create type link_kind    as enum ('drive','published','photos','materials','registration','other');

-- ---------- ПРОФІЛІ ----------
create table public.profiles (
  id                    uuid primary key references auth.users(id) on delete cascade,
  email                 text not null,
  display_name          text,
  default_workspace_id  uuid,
  telegram_chat_id      bigint unique,
  telegram_link_code    text unique,
  telegram_link_expires timestamptz,
  calendar_token        text not null unique default encode(gen_random_bytes(24), 'hex'),
  created_at            timestamptz not null default now()
);

-- ---------- ПРОСТОРИ ----------
create table public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  role         member_role not null default 'editor',
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table public.workspace_invites (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email        text not null,
  role         member_role not null default 'editor',
  invited_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  unique (workspace_id, email)
);

-- ---------- ТЕМИ ----------
create table public.topics (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name         text not null,
  color        text not null default '#6366f1',
  created_at   timestamptz not null default now(),
  unique (workspace_id, name)
);

-- ---------- ЗАХОДИ ----------
create table public.events (
  id                    uuid primary key default gen_random_uuid(),
  workspace_id          uuid not null references public.workspaces(id) on delete cascade,
  created_by            uuid references public.profiles(id) on delete set null,
  title                 text not null,
  description           text,
  type                  event_type   not null default 'other',
  status                event_status not null default 'registered',
  my_role               my_role      not null default 'participant',
  starts_at             timestamptz,
  ends_at               timestamptz,
  registration_deadline timestamptz,
  is_online             boolean not null default false,
  location              text,
  url                   text,            -- сторінка заходу
  registration_url      text,            -- де реєструватись / підтвердження
  published_url         text,            -- де опубліковано (сайт коледжу тощо)
  drive_url             text,            -- папка на диску з матеріалами/фото
  hours                 numeric(6,1),    -- академічні години
  result                text,            -- місце / бал / «призер»
  notes                 text,
  source                text not null default 'web',   -- web | telegram
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  search                tsvector generated always as (
    to_tsvector('simple',
      coalesce(title,'') || ' ' || coalesce(description,'') || ' ' ||
      coalesce(notes,'')  || ' ' || coalesce(location,'')   || ' ' || coalesce(result,''))
  ) stored
);
create index events_ws_start_idx on public.events (workspace_id, starts_at desc);
create index events_status_idx   on public.events (workspace_id, status);
create index events_search_idx   on public.events using gin (search);

create table public.event_topics (
  event_id uuid not null references public.events(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  primary key (event_id, topic_id)
);

create table public.event_links (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  kind       link_kind not null default 'other',
  title      text,
  url        text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.event_files (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events(id) on delete cascade,
  kind         file_kind not null default 'other',
  storage_path text not null,
  file_name    text not null,
  mime         text,
  size         bigint,
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- журнал змін (web / telegram)
create table public.event_updates (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete set null,
  source     text not null default 'web',
  summary    text not null,
  diff       jsonb,
  created_at timestamptz not null default now()
);

-- нагадування (пише лише сервер)
create table public.reminders (
  id        uuid primary key default gen_random_uuid(),
  event_id  uuid not null references public.events(id) on delete cascade,
  kind      text not null,        -- day_before | hour_before | deadline | followup
  remind_at timestamptz not null,
  sent_at   timestamptz,
  unique (event_id, kind, remind_at)
);
create index reminders_due_idx on public.reminders (remind_at) where sent_at is null;

-- чернетки бота (лише сервер)
create table public.tg_drafts (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  payload      jsonb not null,
  attachment   jsonb,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '1 day'
);

create table public.tg_seen (
  update_id bigint primary key,
  seen_at   timestamptz not null default now()
);

-- ---------- updated_at ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger events_touch before update on public.events
  for each row execute function public.touch_updated_at();

-- ---------- ДОПОМІЖНІ ФУНКЦІЇ ПРАВ ----------
create or replace function public.is_member(ws uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from workspace_members where workspace_id = ws and user_id = auth.uid());
$$;

create or replace function public.can_edit(ws uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from workspace_members
                 where workspace_id = ws and user_id = auth.uid() and role in ('owner','editor'));
$$;

create or replace function public.is_owner(ws uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from workspace_members
                 where workspace_id = ws and user_id = auth.uid() and role = 'owner');
$$;

create or replace function public.event_ws(eid uuid) returns uuid
language sql security definer stable set search_path = public as $$
  select workspace_id from events where id = eid;
$$;

-- ---------- НОВИЙ КОРИСТУВАЧ: профіль + особистий простір + теми + запрошення ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare ws uuid; inv record;
begin
  insert into profiles (id, email, display_name)
  values (new.id, lower(new.email), split_part(new.email, '@', 1));

  insert into workspaces (name, created_by) values ('Мій простір', new.id) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  update profiles set default_workspace_id = ws where id = new.id;

  insert into topics (workspace_id, name, color) values
    (ws, 'Кібербезпека', '#ef4444'), (ws, 'Python', '#3b82f6'), (ws, 'AI / ML', '#8b5cf6'),
    (ws, 'Web', '#10b981'), (ws, 'Data', '#f59e0b'), (ws, 'Soft skills', '#ec4899');

  for inv in select * from workspace_invites where email = lower(new.email) and accepted_at is null loop
    insert into workspace_members (workspace_id, user_id, role)
    values (inv.workspace_id, new.id, inv.role) on conflict do nothing;
    update workspace_invites set accepted_at = now() where id = inv.id;
  end loop;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- створення спільного простору (автор стає owner)
create or replace function public.create_workspace(ws_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into workspaces (name, created_by) values (ws_name, auth.uid()) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'owner');
  return ws;
end $$;

-- ---------- RLS ----------
alter table public.profiles          enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.topics            enable row level security;
alter table public.events            enable row level security;
alter table public.event_topics      enable row level security;
alter table public.event_links       enable row level security;
alter table public.event_files       enable row level security;
alter table public.event_updates     enable row level security;
alter table public.reminders         enable row level security;
alter table public.tg_drafts         enable row level security;
alter table public.tg_seen           enable row level security;
-- reminders, tg_drafts, tg_seen: політик немає → доступ лише через service role.

-- profiles: свій профіль + учасники спільних просторів (щоб показувати імена)
create policy profiles_select on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from workspace_members a join workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = auth.uid() and b.user_id = profiles.id)
);
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- workspaces
create policy ws_select on public.workspaces for select using (public.is_member(id));
create policy ws_update on public.workspaces for update using (public.is_owner(id));
create policy ws_delete on public.workspaces for delete using (public.is_owner(id));

-- members
create policy wm_select on public.workspace_members for select using (public.is_member(workspace_id));
create policy wm_insert on public.workspace_members for insert with check (public.is_owner(workspace_id));
create policy wm_update on public.workspace_members for update using (public.is_owner(workspace_id));
create policy wm_delete on public.workspace_members for delete
  using (public.is_owner(workspace_id) or user_id = auth.uid());

-- invites
create policy wi_all on public.workspace_invites for all
  using (public.is_owner(workspace_id)) with check (public.is_owner(workspace_id));

-- topics
create policy topics_select on public.topics for select using (public.is_member(workspace_id));
create policy topics_write  on public.topics for all
  using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));

-- events
create policy events_select on public.events for select using (public.is_member(workspace_id));
create policy events_insert on public.events for insert
  with check (public.can_edit(workspace_id) and created_by = auth.uid());
create policy events_update on public.events for update using (public.can_edit(workspace_id));
create policy events_delete on public.events for delete using (public.can_edit(workspace_id));

-- дочірні таблиці заходу
create policy et_select on public.event_topics for select using (public.is_member(public.event_ws(event_id)));
create policy et_write  on public.event_topics for all
  using (public.can_edit(public.event_ws(event_id))) with check (public.can_edit(public.event_ws(event_id)));

create policy el_select on public.event_links for select using (public.is_member(public.event_ws(event_id)));
create policy el_write  on public.event_links for all
  using (public.can_edit(public.event_ws(event_id))) with check (public.can_edit(public.event_ws(event_id)));

create policy ef_select on public.event_files for select using (public.is_member(public.event_ws(event_id)));
create policy ef_write  on public.event_files for all
  using (public.can_edit(public.event_ws(event_id))) with check (public.can_edit(public.event_ws(event_id)));

create policy eu_select on public.event_updates for select using (public.is_member(public.event_ws(event_id)));
create policy eu_insert on public.event_updates for insert with check (public.can_edit(public.event_ws(event_id)));

-- ---------- STORAGE ----------
-- Шлях файлу: {workspace_id}/{event_id}/{uuid}-{name}
insert into storage.buckets (id, name, public, file_size_limit)
values ('event-files', 'event-files', false, 26214400)
on conflict (id) do nothing;

create policy "ef read" on storage.objects for select using (
  bucket_id = 'event-files' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "ef insert" on storage.objects for insert with check (
  bucket_id = 'event-files' and public.can_edit(((storage.foldername(name))[1])::uuid));
create policy "ef delete" on storage.objects for delete using (
  bucket_id = 'event-files' and public.can_edit(((storage.foldername(name))[1])::uuid));

-- ---------- ПРАВА ДОСТУПУ (нові проєкти Supabase не видають їх автоматично) ----------
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- Індекси для швидших запитів (безпечно запускати повторно)
create index if not exists events_ws_starts_idx   on public.events (workspace_id, starts_at desc);
create index if not exists events_ws_status_idx   on public.events (workspace_id, status);
create index if not exists event_topics_topic_idx on public.event_topics (topic_id);
create index if not exists event_topics_event_idx on public.event_topics (event_id);
create index if not exists event_files_event_idx  on public.event_files (event_id);
create index if not exists event_links_event_idx  on public.event_links (event_id);
create index if not exists event_updates_ev_idx   on public.event_updates (event_id, created_at desc);
create index if not exists ws_members_user_idx    on public.workspace_members (user_id);
create index if not exists topics_ws_idx          on public.topics (workspace_id);
-- Підписки на теми: раз на тиждень бот шукає нові заходи й надсилає добірку.
-- Виконати в Supabase → SQL Editor (безпечно запускати повторно).
create table if not exists public.search_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  query        text not null,
  seen_urls    text[] not null default '{}',
  last_sent_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (profile_id, query)
);
alter table public.search_subscriptions enable row level security;
-- політик немає → доступ лише через service role (бот / сервер)
grant all on public.search_subscriptions to service_role;

-- ---------- КОШИК (також у supabase/trash.sql) ----------
-- Виконати в Supabase → SQL Editor (безпечно запускати повторно).
create table if not exists public.event_trash (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null unique,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title        text not null,
  starts_at    timestamptz,
  deleted_by   uuid references public.profiles(id) on delete set null,
  deleted_at   timestamptz not null default now(),
  snapshot     jsonb not null
);
create index if not exists event_trash_ws_idx on public.event_trash (workspace_id, deleted_at desc);
alter table public.event_trash enable row level security;

drop policy if exists et_trash_select on public.event_trash;
drop policy if exists et_trash_write on public.event_trash;
create policy et_trash_select on public.event_trash for select using (public.is_member(workspace_id));
create policy et_trash_write  on public.event_trash for all
  using (public.can_edit(workspace_id)) with check (public.can_edit(workspace_id));

grant select, insert, update, delete on public.event_trash to authenticated, service_role;

-- ===== Портфоліо (supabase/portfolio.sql) =====
alter table public.profiles add column if not exists portfolio_token text unique;

-- ===== Журнал помилок (supabase/errors.sql) =====
-- Журнал помилок застосунку (лише сервер: RLS увімкнено без політик → клієнти не бачать; service_role обходить RLS)
create table if not exists public.app_errors (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source     text not null,           -- web | bot | cron | api
  message    text not null,
  stack      text,
  path       text,
  meta       jsonb
);
create index if not exists app_errors_created_idx on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;
grant select, insert, delete on public.app_errors to service_role;

-- ===== v8: цілі й тижневий дайджест (supabase/v8.sql) =====
-- v8: цілі, тижневий дайджест у Telegram
alter table public.profiles add column if not exists goal_hours integer;
alter table public.profiles add column if not exists weekly_digest boolean not null default true;
alter table public.profiles add column if not exists last_weekly_at timestamptz;
