-- Butik, del 2: pakker (Pro-måneder), udlån og forespørgsler (køb, "giv mig besked", lån).
alter table shop_products add column if not exists pro_months integer;
alter table shop_products add column if not exists loan_days integer;

create table if not exists shop_requests (
  id text primary key,
  product_id text references shop_products(id) on delete set null,
  product_title text not null default '',
  -- 'inquiry' (køb/spørg) | 'notify' (giv mig besked) | 'loan' (lån og test)
  kind text not null,
  -- inquiry: new|done · notify: new|notified · loan: new|approved|out|returned|declined
  status text not null default 'new',
  name text not null default '',
  email text not null,
  phone text not null default '',
  venue text not null default '',
  city text not null default '',
  message text not null default '',
  start_date text not null default '',
  quantity integer,
  user_id text,
  ticket_code text not null default '',
  ticket_token text not null default '',
  out_at timestamptz,
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shop_requests_product on shop_requests (product_id, kind, status);
create index if not exists shop_requests_created on shop_requests (created_at desc);
