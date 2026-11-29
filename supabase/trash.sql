-- Кошик: видалені заходи зберігаються 30 днів і їх можна відновити.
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
