-- Landsdækkende spillerkartotek: én profil pr. spiller, som spilleren selv ejer.
-- Stederne (klubber/pubber) henter profilen ind på deres tavle; navn, klub og foto følger med overalt.
create table if not exists player_profiles (
  id text primary key,
  user_id text unique references "user" ("id") on delete cascade,
  first text not null,
  last text not null default '',
  club text not null default '',
  sponsor text not null default '',
  region text not null default '',
  country text not null default 'DK',
  photo text not null default '',
  visible boolean not null default true,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists player_profiles_name_idx on player_profiles (lower(first), lower(last));

-- Hvilke steder spilleren er på (og spillerens id i stedets tavle).
create table if not exists player_venues (
  player_id text not null references player_profiles ("id") on delete cascade,
  venue_id text not null references "user" ("id") on delete cascade,
  local_id text not null default '',
  added_at timestamptz not null default now(),
  primary key (player_id, venue_id)
);
create index if not exists player_venues_venue_idx on player_venues (venue_id);
