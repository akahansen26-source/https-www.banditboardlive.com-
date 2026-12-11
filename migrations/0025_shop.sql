-- Butik: varer BanditBoard sælger (tablets, touchskærme, tilbehør). Låst som betaling:
-- kun administratorer ser den, indtil butikken åbnes (shop_settings.mode = 'on').
create table if not exists shop_settings (
  id integer primary key,
  mode text not null default 'off',
  intro text not null default '',
  updated_at timestamptz not null default now()
);
insert into shop_settings (id) values (1) on conflict (id) do nothing;

create table if not exists shop_products (
  id text primary key,
  slug text not null unique,
  title text not null,
  summary text not null default '',
  body text not null default '',
  category text not null default '',
  -- pris i øre inkl. moms; null = "pris på forespørgsel"
  price_ore integer,
  before_ore integer,
  stock_status text not null default 'in_stock',
  stock_qty integer,
  delivery text not null default '',
  -- JSON-liste: [["Skærm", "21,5\""], ["RAM", "4 GB"], …]
  specs text not null default '[]',
  featured boolean not null default false,
  published boolean not null default false,
  sort integer not null default 0,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists shop_images (
  id text primary key,
  product_id text not null references shop_products(id) on delete cascade,
  data text not null,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists shop_images_product on shop_images (product_id, sort);
