-- SchnittWundeR – Kundenbereich: Zahlungsverlauf
-- Nach admin.sql im Supabase-Projekt „plattenzuschnitt“ ausführen (SQL-Editor → Run).
-- Jede bezahlte Zahlung (SumUp, Stripe) wird hier von den Edge Functions eingetragen.
-- Kunden sehen nur ihre eigenen Zahlungen, schreiben kann nur der Server (Service-Key).

create table if not exists public.zahlungen (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  anbieter text not null check (anbieter in ('stripe','sumup','2checkout','paypal')),
  ref text not null unique check (char_length(ref) <= 200),           -- Transaktions-/Rechnungs-ID beim Anbieter
  betrag numeric(10,2) not null check (betrag >= 0),
  waehrung text not null default 'EUR' check (char_length(waehrung) = 3),
  status text not null default 'bezahlt' check (status in ('bezahlt','erstattet','fehlgeschlagen')),
  beschreibung text check (char_length(beschreibung) <= 200),
  zeitraum_bis timestamptz,
  beleg_url text check (beleg_url is null or beleg_url like 'https://%'),
  bezahlt_am timestamptz not null default now()
);
create index if not exists zahlungen_user_idx on public.zahlungen (user_id, bezahlt_am desc);

alter table public.zahlungen enable row level security;
revoke all on public.zahlungen from anon, authenticated;
grant select on public.zahlungen to authenticated;
drop policy if exists "eigene Zahlungen lesen" on public.zahlungen;
create policy "eigene Zahlungen lesen" on public.zahlungen for select to authenticated
  using ((select auth.uid()) = user_id);

-- Admin sieht alle Zahlungen
create or replace function public.admin_zahlungen()
returns table (bezahlt_am timestamptz, email text, anbieter text, betrag numeric, status text, beschreibung text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'kein Zugriff'; end if;
  return query select z.bezahlt_am, u.email::text, z.anbieter, z.betrag, z.status, z.beschreibung
    from public.zahlungen z join auth.users u on u.id = z.user_id
    order by z.bezahlt_am desc limit 200;
end $$;
revoke all on function public.admin_zahlungen() from public, anon;
grant execute on function public.admin_zahlungen() to authenticated;

-- Konto löschen nimmt die Zahlungen mit (on delete cascade). Daten-Export: siehe konto.html.
