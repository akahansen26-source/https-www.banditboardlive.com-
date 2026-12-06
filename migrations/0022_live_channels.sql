-- Livestream-kanaler fra klubber og pubber (YouTube, Twitch, Kick).
-- Vi gemmer kun kanalen og om den sender lige nu – selve videoen ligger hos platformen.
create table if not exists live_channels (
  id text primary key,
  owner_id text not null references "user" ("id") on delete cascade,
  platform text not null,
  handle text not null,
  title text not null default '',
  venue text not null default '',
  country text not null default 'DK',
  region text not null default '',
  sport_id text not null default '',
  active boolean not null default true,
  hidden boolean not null default false,
  is_live boolean not null default false,
  manual_until timestamptz,
  live_title text not null default '',
  viewers integer,
  thumbnail text not null default '',
  video_id text not null default '',
  live_since timestamptz,
  checked_at timestamptz,
  check_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists live_channels_unique_idx on live_channels (platform, lower(handle));
create index if not exists live_channels_owner_idx on live_channels (owner_id);
create index if not exists live_channels_checked_idx on live_channels (checked_at);
