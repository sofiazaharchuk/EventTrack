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
