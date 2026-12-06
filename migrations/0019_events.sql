-- Begivenheder (fx en turnering med dato, sted, livestream, sociale links og tilmelding).
create table if not exists events (
  id text primary key,
  owner_id text not null references "user" ("id") on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text not null default '',
  address text not null default '',
  description text not null default '',
  tournament_id text references sport_tournaments ("id") on delete set null,
  streams jsonb not null default '[]'::jsonb,
  socials jsonb not null default '[]'::jsonb,
  signup_mode text not null default 'none',
  signup_url text not null default '',
  max_participants integer,
  signup_deadline timestamptz,
  fee_ore integer not null default 0,
  payment_info text not null default '',
  payment_url text not null default '',
  requirements text not null default '',
  status text not null default 'published',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists events_starts_idx on events (starts_at);
create index if not exists events_owner_idx on events (owner_id);
create index if not exists events_tournament_idx on events (tournament_id);

create table if not exists event_registrations (
  id bigserial primary key,
  event_id text not null references events ("id") on delete cascade,
  user_id text not null references "user" ("id") on delete cascade,
  name text not null,
  contact text not null default '',
  note text not null default '',
  paid boolean not null default false,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);
create index if not exists event_registrations_event_idx on event_registrations (event_id);
