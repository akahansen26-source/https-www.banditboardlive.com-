-- Rabatkoder til betaling og cache af Revolut-planer (også rabatterede).
create table if not exists billing_coupons (
  code text primary key,
  percent integer not null,
  duration text not null default 'once',
  max_uses integer,
  uses integer not null default 0,
  valid_until timestamptz,
  active boolean not null default true,
  is_public boolean not null default false,
  note text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists billing_coupon_uses (
  id bigserial primary key,
  code text not null references billing_coupons (code) on delete cascade,
  user_id text not null references "user" ("id") on delete cascade,
  ref text not null default '',
  created_at timestamptz not null default now(),
  unique (code, user_id)
);

alter table billing_orders add column if not exists coupon text not null default '';
alter table subscriptions add column if not exists coupon text not null default '';

create table if not exists revolut_variations (
  tag text primary key,
  variation_id text not null,
  created_at timestamptz not null default now()
);
