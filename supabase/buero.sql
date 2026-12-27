-- Rheinigung Büro (schnittwunder.eu/muha/office) – Tabellen und Zugriffsschutz
-- Läuft im Supabase-Projekt „plattenzuschnitt“, getrennt von den SchnittWundeR-Tabellen (Vorsilbe buero_).
-- Der Seitencode ist öffentlich, die Daten nicht: Jede Tabelle ist nur für Konten in buero_zugang lesbar.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- 1) Wer darf ins Büro? (nur per SQL änderbar, nicht aus dem Browser)
create table if not exists public.buero_zugang (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.buero_zugang enable row level security;
revoke all on public.buero_zugang from anon, authenticated;
grant select on public.buero_zugang to authenticated;
drop policy if exists "eigenen Zugang sehen" on public.buero_zugang;
create policy "eigenen Zugang sehen" on public.buero_zugang for select to authenticated
  using ((select auth.uid()) = user_id);

create or replace function private.buero_darf()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.buero_zugang where user_id = (select auth.uid()));
$$;
revoke all on function private.buero_darf() from public, anon;
grant execute on function private.buero_darf() to authenticated;

-- 2) Tabellen
create table if not exists public.buero_kunden (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  kontakt text check (char_length(kontakt) <= 120),
  telefon text check (char_length(telefon) <= 60),
  email text check (char_length(email) <= 160),
  notiz text check (char_length(notiz) <= 4000),
  beispiel boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.buero_objekte (
  id uuid primary key default gen_random_uuid(),
  kunde_id uuid references public.buero_kunden(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  strasse text check (char_length(strasse) <= 160),
  ort text check (char_length(ort) <= 120),
  flaeche integer check (flaeche between 1 and 1000000),
  schluessel text check (char_length(schluessel) <= 200),
  notiz text check (char_length(notiz) <= 4000),
  aktiv boolean not null default true,
  beispiel boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists buero_objekte_kunde on public.buero_objekte (kunde_id);

create table if not exists public.buero_team (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  telefon text check (char_length(telefon) <= 60),
  pensum numeric(4,1) not null default 42 check (pensum between 0 and 80),
  aktiv boolean not null default true,
  beispiel boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.buero_vorlagen (
  leistung text primary key check (char_length(leistung) between 1 and 80),
  punkte text[] not null default '{}' check (cardinality(punkte) <= 60),
  sortierung integer not null default 0
);

create table if not exists public.buero_auftraege (
  id uuid primary key default gen_random_uuid(),
  objekt_id uuid not null references public.buero_objekte(id) on delete restrict,
  leistung text not null check (char_length(leistung) between 1 and 80),
  datum date not null,
  von time not null,
  bis time not null,
  status text not null default 'geplant' check (status in ('geplant','laeuft','erledigt','nacharbeit','abgenommen','abgesagt')),
  team uuid[] not null default '{}' check (cardinality(team) <= 30),
  checkliste jsonb not null default '[]' check (jsonb_typeof(checkliste) = 'array' and pg_column_size(checkliste) < 60000),
  preis numeric(10,2) check (preis >= 0),
  verrechnet boolean not null default false,
  notiz text check (char_length(notiz) <= 4000),
  begonnen_am timestamptz,
  beendet_am timestamptz,
  serie_id uuid,
  serie_nr integer,
  beispiel boolean not null default false,
  created_at timestamptz not null default now(),
  check (bis > von)
);
create index if not exists buero_auftraege_datum on public.buero_auftraege (datum);
create index if not exists buero_auftraege_objekt on public.buero_auftraege (objekt_id);
create index if not exists buero_auftraege_serie on public.buero_auftraege (serie_id) where serie_id is not null;

create table if not exists public.buero_aufgaben (
  id uuid primary key default gen_random_uuid(),
  titel text not null check (char_length(titel) between 1 and 200),
  faellig date,
  objekt_id uuid references public.buero_objekte(id) on delete set null,
  team_id uuid references public.buero_team(id) on delete set null,
  erledigt_am timestamptz,
  beispiel boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists buero_aufgaben_objekt on public.buero_aufgaben (objekt_id);
create index if not exists buero_aufgaben_team on public.buero_aufgaben (team_id);

-- 3) Änderungsverlauf: schreibt nur die Datenbank selbst, im Browser nicht änderbar
create table if not exists public.buero_verlauf (
  id bigint generated always as identity primary key,
  zeit timestamptz not null default now(),
  user_id uuid,
  bereich text not null,
  ref_id uuid,
  titel text not null,
  text text not null,
  beispiel boolean not null default false
);
create index if not exists buero_verlauf_zeit on public.buero_verlauf (zeit desc);
create index if not exists buero_verlauf_ref on public.buero_verlauf (ref_id);

create or replace function private.buero_protokoll()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  b text := replace(tg_table_name, 'buero_', '');
  bsp boolean := coalesce((j->>'beispiel')::boolean, false);
  ti text;
  tx text;
begin
  if b = 'auftraege' then
    select ob.name into ti from public.buero_objekte ob where ob.id = (j->>'objekt_id')::uuid;
    ti := coalesce(ti, 'Objekt') || ', ' || (j->>'leistung');
  elsif b = 'aufgaben' then ti := j->>'titel';
  else ti := j->>'name';
  end if;

  if tg_op = 'INSERT' then
    if bsp or coalesce((j->>'serie_nr')::int, 1) > 1 then return new; end if;
    tx := case when j->>'serie_id' is not null then 'Serie angelegt ab ' || to_char((j->>'datum')::date, 'DD.MM.YYYY')
               when b = 'auftraege' then 'Einsatz geplant für ' || to_char((j->>'datum')::date, 'DD.MM.YYYY')
               else 'Angelegt' end;
  elsif tg_op = 'DELETE' then
    if bsp then return old; end if;
    tx := case when b = 'auftraege' then 'Einsatz vom ' || to_char((j->>'datum')::date, 'DD.MM.YYYY') || ' gelöscht' else 'Gelöscht' end;
  else
    if (j - 'checkliste') = (o - 'checkliste') then return new; end if;
    if b = 'auftraege' then
      tx := case
        when j->>'status' <> o->>'status' then case j->>'status'
          when 'geplant' then 'Zurück auf geplant' when 'laeuft' then 'Einsatz gestartet' when 'erledigt' then 'Einsatz erledigt'
          when 'nacharbeit' then 'Nacharbeit nötig' when 'abgenommen' then 'Vom Kunden abgenommen' else 'Einsatz abgesagt' end
        when j->>'verrechnet' <> o->>'verrechnet' then case when (j->>'verrechnet')::boolean then 'Als verrechnet markiert' else 'Wieder offen zur Verrechnung' end
        when j->>'datum' <> o->>'datum' or j->>'von' <> o->>'von' or j->>'bis' <> o->>'bis' then
          'Verschoben auf ' || to_char((j->>'datum')::date, 'DD.MM.YYYY') || ', ' || left(j->>'von', 5) || ' bis ' || left(j->>'bis', 5)
        when j->'team' <> o->'team' then 'Team geändert'
        else 'Bearbeitet' end;
    elsif b = 'aufgaben' then
      tx := case when o->>'erledigt_am' is null and j->>'erledigt_am' is not null then 'Aufgabe erledigt'
                 when o->>'erledigt_am' is not null and j->>'erledigt_am' is null then 'Aufgabe wieder offen' else 'Bearbeitet' end;
    elsif j ? 'aktiv' and j->>'aktiv' <> o->>'aktiv' then
      tx := case when (j->>'aktiv')::boolean then 'Wieder aktiv' else 'Stillgelegt' end;
    else tx := 'Bearbeitet';
    end if;
  end if;

  insert into public.buero_verlauf (user_id, bereich, ref_id, titel, text, beispiel)
  values ((select auth.uid()), b, (j->>'id')::uuid, ti, tx, bsp);
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function private.buero_protokoll() from public, anon, authenticated;

-- 4) Zugriff: nur Büro-Konten, für alle anderen (auch angemeldete SchnittWundeR-Kunden) ist alles leer
do $$
declare t text;
begin
  foreach t in array array['buero_kunden','buero_objekte','buero_team','buero_vorlagen','buero_auftraege','buero_aufgaben','buero_verlauf'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('drop policy if exists "nur Büro" on public.%I', t);
    if t = 'buero_verlauf' then
      execute 'grant select, delete on public.buero_verlauf to authenticated';
      execute 'drop policy if exists "nur Büro liest" on public.buero_verlauf';
      execute 'drop policy if exists "nur Beispiele löschen" on public.buero_verlauf';
      execute 'create policy "nur Büro liest" on public.buero_verlauf for select to authenticated using ((select private.buero_darf()))';
      execute 'create policy "nur Beispiele löschen" on public.buero_verlauf for delete to authenticated using (beispiel and (select private.buero_darf()))';
    else
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
      execute format('create policy "nur Büro" on public.%I for all to authenticated using ((select private.buero_darf())) with check ((select private.buero_darf()))', t);
    end if;
    if t not in ('buero_vorlagen','buero_verlauf') then
      execute format('drop trigger if exists buero_protokoll on public.%I', t);
      execute format('create trigger buero_protokoll after insert or update or delete on public.%I for each row execute function private.buero_protokoll()', t);
    end if;
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 5) Checklisten passend zu den Leistungen auf der Website
insert into public.buero_vorlagen (leistung, sortierung, punkte) values
 ('Unterhaltsreinigung', 1, array['Böden saugen und feucht aufnehmen','Oberflächen abstauben','Küche reinigen','Bad und WC reinigen','Abfall entsorgen']),
 ('Büro- & Praxisreinigung', 2, array['Arbeitsplätze und Türgriffe reinigen','Böden saugen und feucht aufnehmen','Sanitärräume nach Hygieneplan','Teeküche reinigen','Abfall und Papier entsorgen','Fenster zu, Licht aus, Alarm ein']),
 ('Umzugsreinigung', 3, array['Küche mit Backofen, Dampfabzug und Kühlschrank','Schränke innen und aussen','Bad entkalken, Abläufe reinigen','Fenster, Rahmen und Storen','Böden, Sockelleisten und Türen','Balkon oder Sitzplatz','Keller und Briefkasten','Rundgang mit der Verwaltung']),
 ('Fensterreinigung', 4, array['Glas innen und aussen','Rahmen und Falze','Fenstersimse','Storen','Streifenkontrolle bei Gegenlicht']),
 ('Grundreinigung', 5, array['Kalk und Fettfilm entfernen','Fugen reinigen','Schränke innen','Böden grundreinigen','Heizkörper und Lampen']),
 ('Baureinigung', 6, array['Grobschmutz und Bauschutt entfernen','Schutzfolien und Klebereste entfernen','Staub von allen Flächen','Fenster und Rahmen','Sanitär und Küche','Böden Endreinigung']),
 ('Treppenhausreinigung', 7, array['Treppen und Podeste','Handlauf und Geländer','Lift innen','Eingangstür und Briefkästen','Keller und Waschküche','Umgebung kontrollieren']),
 ('Spezialreinigung', 8, array['Material prüfen, Probestelle','Fläche vorbehandeln','Reinigung durchführen','Trocknung kontrollieren'])
on conflict (leistung) do nothing;

-- 6) Zugang: vorerst nur die Admin-Konten (Nedi). Weitere Person später freischalten:
--    insert into public.buero_zugang (user_id) select id from auth.users where lower(email) = 'name@beispiel.ch';
insert into public.buero_zugang (user_id) select user_id from public.admins on conflict do nothing;
