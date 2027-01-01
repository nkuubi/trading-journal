-- Meridian Ledger — Supabase Postgres Schema & Row Level Security
-- Run this script once in your Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. User settings (one row per authenticated user)
create table if not exists public.meridian_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Prop-firm / personal trading accounts
create table if not exists public.meridian_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 3. Custom instruments (iFOREX / CFD / FX / Futures / Equity)
create table if not exists public.meridian_custom_instruments (
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, symbol)
);

-- 4. Trade records
create table if not exists public.meridian_trades (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  trade_number integer not null default 0,
  trade_date text not null,
  instrument text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_trades_user_account_date
  on public.meridian_trades (user_id, account_id, trade_date desc);

-- 5. Elder Diary entries
create table if not exists public.meridian_diary_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  entry_date text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_diary_user_account_date
  on public.meridian_diary_entries (user_id, account_id, entry_date desc);

-- Enable Row Level Security on every table
alter table public.meridian_settings enable row level security;
alter table public.meridian_accounts enable row level security;
alter table public.meridian_custom_instruments enable row level security;
alter table public.meridian_trades enable row level security;
alter table public.meridian_diary_entries enable row level security;

-- Drop & recreate strict owner-only policies
drop policy if exists "settings_owner_all" on public.meridian_settings;
create policy "settings_owner_all" on public.meridian_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "accounts_owner_all" on public.meridian_accounts;
create policy "accounts_owner_all" on public.meridian_accounts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "instruments_owner_all" on public.meridian_custom_instruments;
create policy "instruments_owner_all" on public.meridian_custom_instruments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "trades_owner_all" on public.meridian_trades;
create policy "trades_owner_all" on public.meridian_trades
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "diary_owner_all" on public.meridian_diary_entries;
create policy "diary_owner_all" on public.meridian_diary_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Automatic updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_meridian_settings_updated_at on public.meridian_settings;
create trigger trg_meridian_settings_updated_at
  before update on public.meridian_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_meridian_accounts_updated_at on public.meridian_accounts;
create trigger trg_meridian_accounts_updated_at
  before update on public.meridian_accounts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_meridian_instruments_updated_at on public.meridian_custom_instruments;
create trigger trg_meridian_instruments_updated_at
  before update on public.meridian_custom_instruments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_meridian_trades_updated_at on public.meridian_trades;
create trigger trg_meridian_trades_updated_at
  before update on public.meridian_trades
  for each row execute function public.set_updated_at();

drop trigger if exists trg_meridian_diary_updated_at on public.meridian_diary_entries;
create trigger trg_meridian_diary_updated_at
  before update on public.meridian_diary_entries
  for each row execute function public.set_updated_at();

-- 6. Chart screenshot metadata + private Storage bucket
create table if not exists public.meridian_screenshots (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  owner_key text not null,
  storage_path text not null,
  label text not null default 'Chart Snapshot',
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_screenshots_user_owner
  on public.meridian_screenshots (user_id, owner_key, created_at desc);

alter table public.meridian_screenshots enable row level security;

drop policy if exists "screenshots_owner_all" on public.meridian_screenshots;
create policy "screenshots_owner_all" on public.meridian_screenshots
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Private bucket for compressed JPEG chart attachments
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('meridian-screenshots', 'meridian-screenshots', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "meridian_screenshots_select" on storage.objects;
create policy "meridian_screenshots_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'meridian-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "meridian_screenshots_insert" on storage.objects;
create policy "meridian_screenshots_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'meridian-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "meridian_screenshots_update" on storage.objects;
create policy "meridian_screenshots_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'meridian-screenshots' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'meridian-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "meridian_screenshots_delete" on storage.objects;
create policy "meridian_screenshots_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'meridian-screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- 7. Cash-flow ledger (deposits, withdrawals, prop-firm payouts)
create table if not exists public.meridian_cash_flows (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  flow_date text not null,
  flow_type text not null,
  amount numeric not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_cash_flows_user_account_date
  on public.meridian_cash_flows (user_id, account_id, flow_date desc);

alter table public.meridian_cash_flows enable row level security;

drop policy if exists "cash_flows_owner_all" on public.meridian_cash_flows;
create policy "cash_flows_owner_all" on public.meridian_cash_flows
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists trg_meridian_cash_flows_updated_at on public.meridian_cash_flows;
create trigger trg_meridian_cash_flows_updated_at
  before update on public.meridian_cash_flows
  for each row execute function public.set_updated_at();

-- 8. Triple Screen Watchlist
create table if not exists public.meridian_watchlist (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  pair text not null,
  timeframe_stack text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_watchlist_user_account
  on public.meridian_watchlist (user_id, account_id);

alter table public.meridian_watchlist enable row level security;

drop policy if exists "watchlist_owner_all" on public.meridian_watchlist;
create policy "watchlist_owner_all" on public.meridian_watchlist
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists trg_meridian_watchlist_updated_at on public.meridian_watchlist;
create trigger trg_meridian_watchlist_updated_at
  before update on public.meridian_watchlist
  for each row execute function public.set_updated_at();

-- 9. Pre-Trade Life Index (40-point readiness log)
create table if not exists public.meridian_life_index (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  entry_date text not null,
  total_score integer not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_life_index_user_account_date
  on public.meridian_life_index (user_id, account_id, entry_date desc);

alter table public.meridian_life_index enable row level security;

drop policy if exists "life_index_owner_all" on public.meridian_life_index;
create policy "life_index_owner_all" on public.meridian_life_index
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists trg_meridian_life_index_updated_at on public.meridian_life_index;
create trigger trg_meridian_life_index_updated_at
  before update on public.meridian_life_index
  for each row execute function public.set_updated_at();

-- 10. Per-account Trading Goals
create table if not exists public.meridian_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null default 'main',
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id)
);

alter table public.meridian_goals enable row level security;

drop policy if exists "goals_owner_all" on public.meridian_goals;
create policy "goals_owner_all" on public.meridian_goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists trg_meridian_goals_updated_at on public.meridian_goals;
create trigger trg_meridian_goals_updated_at
  before update on public.meridian_goals
  for each row execute function public.set_updated_at();

-- 11. Structured Daily Reviews
create table if not exists public.meridian_daily_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  review_date text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_daily_reviews_user_account_date
  on public.meridian_daily_reviews (user_id, account_id, review_date desc);

alter table public.meridian_daily_reviews enable row level security;

drop policy if exists "daily_reviews_owner_all" on public.meridian_daily_reviews;
create policy "daily_reviews_owner_all" on public.meridian_daily_reviews
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists trg_meridian_daily_reviews_updated_at on public.meridian_daily_reviews;
create trigger trg_meridian_daily_reviews_updated_at
  before update on public.meridian_daily_reviews
  for each row execute function public.set_updated_at();

-- 12. Structured Weekly Reviews
create table if not exists public.meridian_weekly_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  week_start text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_weekly_reviews_user_account_week
  on public.meridian_weekly_reviews (user_id, account_id, week_start desc);

alter table public.meridian_weekly_reviews enable row level security;

drop policy if exists "weekly_reviews_owner_all" on public.meridian_weekly_reviews;
create policy "weekly_reviews_owner_all" on public.meridian_weekly_reviews
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists trg_meridian_weekly_reviews_updated_at on public.meridian_weekly_reviews;
create trigger trg_meridian_weekly_reviews_updated_at
  before update on public.meridian_weekly_reviews
  for each row execute function public.set_updated_at();

-- 13. Missed-Trade Tracker (Setups seen & skipped)
create table if not exists public.meridian_missed_trades (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  account_id text not null default 'main',
  trade_date text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_meridian_missed_trades_user_account_date
  on public.meridian_missed_trades (user_id, account_id, trade_date desc);

alter table public.meridian_missed_trades enable row level security;

drop policy if exists "missed_trades_owner_all" on public.meridian_missed_trades;
create policy "missed_trades_owner_all" on public.meridian_missed_trades
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists trg_meridian_missed_trades_updated_at on public.meridian_missed_trades;
create trigger trg_meridian_missed_trades_updated_at
  before update on public.meridian_missed_trades
  for each row execute function public.set_updated_at();

