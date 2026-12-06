-- Klub- og pubaftaler: en særpris og periode til én bestemt konto.
-- payment = 'online' (kunden betaler den aftalte pris via Revolut) eller 'invoice' (faktura/bank; admin registrerer betalingen).
create table if not exists billing_agreements (
  user_id text primary key references "user" ("id") on delete cascade,
  kind text not null default 'klub',
  amount_ore integer not null,
  period text not null default 'month',
  payment text not null default 'invoice',
  note text not null default '',
  active boolean not null default true,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
