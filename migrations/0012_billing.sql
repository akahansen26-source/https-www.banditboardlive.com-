-- BanditBoard Live: abonnementer og betaling (Stripe).
-- Betaling er slået fra som standard (mode = 'off'): kun administratorer kan se siderne.

create table if not exists billing_settings (
  id integer primary key,
  mode text not null default 'off',
  vat boolean not null default true,
  trial_days integer not null default 0,
  stripe_tax_rate_id text not null default '',
  stripe_tax_rate_key text not null default '',
  updated_at timestamptz not null default now()
);
insert into billing_settings (id) values (1) on conflict (id) do nothing;

create table if not exists billing_prices (
  plan text not null,
  period text not null,
  amount_ore integer not null,
  active boolean not null default true,
  primary key (plan, period)
);
insert into billing_prices (plan, period, amount_ore) values
  ('pro', 'month', 19900),
  ('pro', 'quarter', 54900),
  ('pro', 'halfyear', 104900),
  ('pro', 'year', 199000)
on conflict (plan, period) do nothing;

create table if not exists subscriptions (
  user_id text primary key references "user" ("id") on delete cascade,
  plan text not null default 'pro',
  period text not null default 'month',
  status text not null default 'incomplete',
  source text not null default 'stripe',
  livemode boolean not null default false,
  amount_ore integer not null default 0,
  stripe_customer_id text not null default '',
  stripe_subscription_id text not null default '',
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_customer_idx on subscriptions (stripe_customer_id);

create table if not exists billing_events (
  id bigserial primary key,
  user_id text,
  kind text not null,
  detail text not null default '',
  stripe_event_id text unique,
  created_at timestamptz not null default now()
);
