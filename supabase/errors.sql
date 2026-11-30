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
