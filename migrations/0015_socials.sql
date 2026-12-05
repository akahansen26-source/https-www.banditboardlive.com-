-- Sociale medier som en liste, så der kan tilføjes Discord, TikTok, Twitch, Kick, grupper osv.
alter table site_settings add column if not exists socials text not null default '[]';

-- Flyt de gamle felter (Facebook, Instagram, YouTube) over i listen én gang.
update site_settings s set socials = coalesce((
  select json_agg(json_build_object('platform', v.p, 'url', v.u, 'label', '') order by v.o)::text
  from (values ('facebook', s.facebook, 1), ('instagram', s.instagram, 2), ('youtube', s.youtube, 3)) as v(p, u, o)
  where v.u <> ''
), '[]')
where s.id = 1 and s.socials = '[]';
