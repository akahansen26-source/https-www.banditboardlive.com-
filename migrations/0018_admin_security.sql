-- Totrinslogin (TOTP) og "låst/ulåst" administration pr. login-session.
create table if not exists admin_mfa (
  user_id text primary key references "user" ("id") on delete cascade,
  secret text not null,
  enabled boolean not null default false,
  recovery jsonb not null default '[]'::jsonb,
  last_step bigint not null default 0,
  created_at timestamptz not null default now(),
  enabled_at timestamptz
);

-- En række pr. login-session, der er låst op med en kode. Nøglen er en hash af sessionens cookie.
create table if not exists admin_unlocks (
  session_hash text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  created_at timestamptz not null default now(),
  strong_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip text not null default '',
  user_agent text not null default ''
);
create index if not exists admin_unlocks_user_idx on admin_unlocks (user_id);

-- Forkerte koder (spærring efter for mange forsøg).
create table if not exists admin_mfa_failures (
  id bigserial primary key,
  user_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_mfa_failures_user_idx on admin_mfa_failures (user_id, created_at desc);

-- Better Auth: spærring ved for mange login-forsøg (rate limit i databasen, virker på tværs af servere).
create table if not exists "rateLimit" (
  "id" text not null primary key,
  "key" text not null unique,
  "count" integer not null,
  "lastRequest" bigint not null
);
