-- SchnittWundeR – Admin-Bereich und Zahlungs-Einstellungen
-- Nach konto.sql und sicherheit.sql im Supabase-Projekt „plattenzuschnitt“ ausführen.
-- WICHTIG: in Abschnitt 1 unten die eigene Login-E-Mail eintragen.

-- 1) Wer ist Admin?
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- >>> HIER deine Login-E-Mail eintragen (die, mit der du dich bei schnittwunder.eu anmeldest) <<<
insert into public.admins (user_id)
select id from auth.users where lower(email) in ('info@schnittwunder.eu', 'nediaw14@gmail.com')
on conflict do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 2) Zahlungsanbieter: Schlüssel liegen NUR hier. Kein Browser kann sie lesen –
--    auch der Admin sieht nur die letzten 4 Zeichen. Edge Functions lesen sie mit dem Service-Key.
create table if not exists public.zahlung_anbieter (
  anbieter text primary key check (anbieter in ('stripe','sumup','2checkout','paypal')),
  aktiv boolean not null default false,
  modus text not null default 'test' check (modus in ('test','live')),
  public_key text check (char_length(public_key) <= 300),
  secret_key text check (char_length(secret_key) <= 300),
  webhook_secret text check (char_length(webhook_secret) <= 300),
  konto_id text check (char_length(konto_id) <= 120),   -- SumUp Merchant-Code / 2Checkout Seller-ID / PayPal Client-ID
  updated_at timestamptz not null default now()
);
alter table public.zahlung_anbieter enable row level security;
revoke all on public.zahlung_anbieter from anon, authenticated;
insert into public.zahlung_anbieter (anbieter) values ('stripe'),('sumup'),('2checkout'),('paypal') on conflict do nothing;

-- nur ein Anbieter gleichzeitig aktiv
create unique index if not exists zahlung_nur_einer_aktiv on public.zahlung_anbieter (aktiv) where aktiv;

create or replace function public.admin_zahlung_lesen()
returns table (anbieter text, aktiv boolean, modus text, public_key text, konto_id text,
               secret_gesetzt text, webhook_gesetzt text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'kein Zugriff'; end if;
  return query select z.anbieter, z.aktiv, z.modus, z.public_key, z.konto_id,
    case when coalesce(z.secret_key,'') = '' then null else '…' || right(z.secret_key, 4) end,
    case when coalesce(z.webhook_secret,'') = '' then null else '…' || right(z.webhook_secret, 4) end,
    z.updated_at
  from public.zahlung_anbieter z order by z.anbieter;
end $$;

-- Leere Felder für secret/webhook = alten Wert behalten; '-' = löschen
create or replace function public.admin_zahlung_speichern(
  p_anbieter text, p_aktiv boolean, p_modus text, p_public_key text,
  p_secret_key text, p_webhook_secret text, p_konto_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'kein Zugriff'; end if;
  if p_aktiv then update public.zahlung_anbieter set aktiv = false where anbieter <> p_anbieter; end if;
  update public.zahlung_anbieter set
    aktiv = coalesce(p_aktiv, false),
    modus = coalesce(nullif(p_modus,''), 'test'),
    public_key = nullif(trim(p_public_key), ''),
    konto_id = nullif(trim(p_konto_id), ''),
    secret_key = case when p_secret_key = '-' then null when coalesce(trim(p_secret_key),'') = '' then secret_key else trim(p_secret_key) end,
    webhook_secret = case when p_webhook_secret = '-' then null when coalesce(trim(p_webhook_secret),'') = '' then webhook_secret else trim(p_webhook_secret) end,
    updated_at = now()
  where anbieter = p_anbieter;
  if not found then raise exception 'unbekannter Anbieter'; end if;
end $$;

-- Für die Bezahlseite: welcher Anbieter ist aktiv + öffentlicher Schlüssel (nie das Secret)
create or replace function public.zahlung_oeffentlich()
returns table (anbieter text, modus text, public_key text)
language sql stable security definer set search_path = '' as $$
  select anbieter, modus, public_key from public.zahlung_anbieter where aktiv limit 1;
$$;
revoke all on function public.zahlung_oeffentlich() from public;
grant execute on function public.zahlung_oeffentlich() to anon, authenticated;

-- 3) Öffentliche Einstellungen (Preis, Gratiszeit) – jeder darf lesen, nur Admin schreiben
create table if not exists public.app_config (
  key text primary key check (char_length(key) <= 60),
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
grant select on public.app_config to anon, authenticated;
drop policy if exists "Konfig lesen" on public.app_config;
create policy "Konfig lesen" on public.app_config for select to anon, authenticated using (true);
insert into public.app_config (key, value) values
  ('preis_monat', '9.9'::jsonb), ('preis_jahr', '99'::jsonb), ('gratis_bis', '"2027-01-31"'::jsonb)
on conflict do nothing;

create or replace function public.admin_config_speichern(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'kein Zugriff'; end if;
  if p_key not in ('preis_monat','preis_jahr','gratis_bis','hinweis') then raise exception 'unbekannter Schlüssel'; end if;
  insert into public.app_config (key, value, updated_at) values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

-- 4) Abos (wer hat bezahlt) – wird später vom Webhook gefüllt, Nutzer sieht nur sein eigenes
create table if not exists public.abos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  anbieter text,
  status text not null default 'aktiv' check (status in ('aktiv','gekuendigt','abgelaufen')),
  plan text,
  kunde_ref text,
  abo_ref text,
  bezahlt_bis timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.abos enable row level security;
revoke all on public.abos from anon, authenticated;
grant select on public.abos to authenticated;
drop policy if exists "eigenes Abo lesen" on public.abos;
create policy "eigenes Abo lesen" on public.abos for select to authenticated using ((select auth.uid()) = user_id);

-- 5) Übersicht für den Admin
create or replace function public.admin_uebersicht()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'kein Zugriff'; end if;
  select jsonb_build_object(
    'nutzer', (select count(*) from auth.users),
    'nutzer_7t', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'aktiv_7t', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'projekte', (select count(*) from public.projects),
    'abos', (select count(*) from public.abos where status = 'aktiv'),
    'neueste', coalesce((select jsonb_agg(x) from (
        select u.email, u.created_at, u.last_sign_in_at, p.company,
               (select count(*) from public.projects pr where pr.user_id = u.id) as projekte
        from auth.users u left join public.profiles p on p.id = u.id
        order by u.created_at desc limit 50) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

revoke all on function public.admin_zahlung_lesen(), public.admin_zahlung_speichern(text,boolean,text,text,text,text,text),
  public.admin_config_speichern(text,jsonb), public.admin_uebersicht() from public, anon;
grant execute on function public.admin_zahlung_lesen(), public.admin_zahlung_speichern(text,boolean,text,text,text,text,text),
  public.admin_config_speichern(text,jsonb), public.admin_uebersicht() to authenticated;
