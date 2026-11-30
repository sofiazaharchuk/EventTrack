-- Публічне портфоліо: секретний токен у профілі (NULL = вимкнено).
alter table public.profiles add column if not exists portfolio_token text unique;
