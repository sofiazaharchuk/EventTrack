-- v8: цілі, тижневий дайджест у Telegram
alter table public.profiles add column if not exists goal_hours integer;
alter table public.profiles add column if not exists weekly_digest boolean not null default true;
alter table public.profiles add column if not exists last_weekly_at timestamptz;
