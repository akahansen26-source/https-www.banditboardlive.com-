-- Stripe er fjernet. Betaling går nu gennem Revolut (kortabonnement eller forudbetalt periode).
alter table subscriptions rename column stripe_customer_id to provider_customer_id;
alter table subscriptions rename column stripe_subscription_id to provider_subscription_id;
alter index if exists subscriptions_customer_idx rename to subscriptions_provider_customer_idx;
update subscriptions set source = 'revolut' where source = 'stripe';

alter table billing_events rename column stripe_event_id to provider_event_id;

alter table billing_settings drop column if exists stripe_tax_rate_id;
alter table billing_settings drop column if exists stripe_tax_rate_key;
alter table billing_settings add column if not exists revolut_webhook_id text not null default '';
alter table billing_settings add column if not exists revolut_webhook_secret text not null default '';
alter table billing_settings add column if not exists revolut_webhook_key text not null default '';
alter table billing_settings add column if not exists last_sync_at timestamptz;

-- Revolut-planer oprettes automatisk pr. periode og pris (ny plan, når prisen ændres).
alter table billing_prices add column if not exists revolut_variation_id text not null default '';
alter table billing_prices add column if not exists revolut_variation_key text not null default '';

-- Enkeltbetalinger (forudbetalt periode, fx Apple Pay / Google Pay), så de kun bruges én gang.
create table if not exists billing_orders (
  order_id text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  period text not null,
  amount_ore integer not null,
  gross_ore integer not null,
  state text not null default 'pending',
  applied boolean not null default false,
  livemode boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists billing_orders_user_idx on billing_orders (user_id, created_at desc);
