-- Bütçem veritabanı şeması (PostgreSQL / Neon).
-- Tekrar çalıştırılabilir: `npm run db:migrate`.

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9_.-]{3,30}$'),
  created_at timestamptz not null default now()
);

-- Oturumlar: istemcideki belirtecin yalnızca SHA-256 özeti saklanır.
create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists sessions_user_idx on sessions(user_id);

create table if not exists budget_settings (
  user_id uuid primary key references users(id) on delete cascade,
  setup_completed boolean not null default false,
  start_date date not null,
  end_date date not null,
  currency text not null,
  monthly_salary numeric not null,
  salary_months integer not null,
  pay_frequency text not null,
  extra_monthly_income numeric not null,
  extra_income_months integer not null,
  savings_target numeric not null,
  starting_balance numeric not null,
  surplus_mode text not null,
  updated_at timestamptz not null default now()
);

create table if not exists fixed_expenses (
  user_id uuid not null references users(id) on delete cascade,
  id text not null,
  name text not null,
  kind text not null,
  amount numeric not null,
  frequency text not null,
  start_date date not null,
  end_date date,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);

create table if not exists debts (
  user_id uuid not null references users(id) on delete cascade,
  id text not null,
  name text not null,
  kind text not null,
  installment_amount numeric not null,
  total_installments integer not null,
  remaining_installments integer not null,
  next_payment_date date not null,
  frequency text not null,
  end_date date,
  category text,
  purchased_on date,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);

-- Sonradan eklenen sütunlar (var olan tablolar için).
alter table debts add column if not exists category text;
alter table debts add column if not exists purchased_on date;

create table if not exists expenses (
  user_id uuid not null references users(id) on delete cascade,
  id text not null,
  name text not null,
  amount numeric not null,
  spent_on date not null,
  category text not null,
  note text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);
create index if not exists expenses_user_date_idx on expenses(user_id, spent_on);

create table if not exists planned_expenses (
  user_id uuid not null references users(id) on delete cascade,
  id text not null,
  name text not null,
  amount numeric not null,
  category text not null,
  target_date date,
  installments integer,
  note text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);

-- Sonradan eklenen sütun (var olan tablo için).
alter table planned_expenses add column if not exists installments integer;
