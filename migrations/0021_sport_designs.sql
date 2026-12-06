-- Klubbernes egne scoreboard-designs pr. sportsgren (til OBS/Streamlabs/TV).
-- data = JSON med farver, mønster og ikon. bg/logo = billeder som data-URL (komprimeret i browseren).
-- is_default = det design, kontoens kampe i sportsgrenen bruger automatisk.
create table if not exists sport_designs (
  id text primary key,
  owner_id text not null references "user" ("id") on delete cascade,
  sport_id text not null,
  name text not null,
  data text not null default '{}',
  bg text not null default '',
  logo text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sport_designs_owner_idx on sport_designs (owner_id, sport_id);
create unique index if not exists sport_designs_default_idx on sport_designs (owner_id, sport_id) where is_default;
