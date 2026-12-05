-- Hvornår en konto blev Pro (til statistik). Sættes automatisk af databasen,
-- uanset om Pro kommer fra Stripe, en testbetaling eller er givet manuelt.
alter table subscriptions add column if not exists pro_since timestamptz;
alter table subscriptions add column if not exists ended_at timestamptz;

update subscriptions set pro_since = coalesce(pro_since, created_at)
  where status in ('active', 'trialing', 'past_due') and pro_since is null;

create or replace function subscriptions_track_pro() returns trigger as $$
begin
  if new.status in ('active', 'trialing', 'past_due') then
    if tg_op = 'UPDATE' and old.status in ('active', 'trialing', 'past_due') then
      new.pro_since := coalesce(new.pro_since, old.pro_since, now());
    else
      new.pro_since := coalesce(new.pro_since, now());
    end if;
    new.ended_at := null;
  else
    if tg_op = 'UPDATE' and old.status in ('active', 'trialing', 'past_due') then
      new.ended_at := now();
    end if;
    new.pro_since := null;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists subscriptions_track_pro on subscriptions;
create trigger subscriptions_track_pro before insert or update on subscriptions
  for each row execute function subscriptions_track_pro();
