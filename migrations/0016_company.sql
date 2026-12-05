-- Firmaoplysninger til bunden og kontaktsiden (navn, adresse, CVR m.m.). Alt er valgfrit.
alter table site_settings add column if not exists company text not null default '{}';
