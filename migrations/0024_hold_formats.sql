-- Holdformater (ligaer), som BanditBoard udgiver til alle steder – fx DM 4-mandshold, Albani Cup.
-- games = JSON-liste: [type, navn, spillere pr. hold, point, distance, kugler]
create table if not exists hold_formats (
  id text primary key,
  name text not null,
  info text not null default '',
  email text not null default '',
  bonus boolean not null default false,
  games text not null default '[]',
  active boolean not null default true,
  updated_by text,
  updated_at timestamptz not null default now()
);
