// SchnittWundeR – Bezahlung starten (Supabase Edge Function „checkout“)
// Liest den aktiven Anbieter + Secret Key aus public.zahlung_anbieter (nur mit Service-Key lesbar)
// und den Preis aus public.app_config. Aktuell umgesetzt: Stripe Checkout (Abo).
// Deploy: supabase functions deploy checkout
const SB = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://schnittwunder.eu";
const CORS = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const rest = (path: string) =>
  fetch(`${SB}/rest/v1/${path}`, { headers: { apikey: SRK, Authorization: `Bearer ${SRK}` } }).then((r) => r.json());

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "nur POST" }, 405);

  // 1) Wer ist angemeldet?
  const auth = req.headers.get("Authorization") || "";
  const ur = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRK, Authorization: auth } });
  if (!ur.ok) return json({ error: "nicht angemeldet" }, 401);
  const user = await ur.json();

  const body = await req.json().catch(() => ({}));
  const { plan = "monat" } = body;

  // Vorerst nur für Admins (Testphase bis zum Verkaufsstart)
  const adm = await rest(`admins?user_id=eq.${user.id}&select=user_id`);
  if (!Array.isArray(adm) || !adm.length) return json({ error: "Kaufen ist noch nicht freigeschaltet" }, 403);

  // SumUp: Rückkehr prüfen und Abo eintragen
  if (body.pruefen) return sumupPruefen(String(body.pruefen), user.id);
  if (plan !== "monat" && plan !== "jahr") return json({ error: "Plan unbekannt" }, 400);

  // 2) Anbieter + Preis
  const [prov] = await rest("zahlung_anbieter?aktiv=eq.true&select=anbieter,modus,secret_key,konto_id&limit=1");
  if (!prov || !prov.secret_key) return json({ error: "Zahlung ist noch nicht eingerichtet" }, 503);
  const cfg = Object.fromEntries(
    (await rest("app_config?select=key,value")).map((r: { key: string; value: unknown }) => [r.key, r.value]),
  );
  const preis = Number(plan === "jahr" ? cfg.preis_jahr : cfg.preis_monat);
  if (!(preis > 0)) return json({ error: "Kein Preis hinterlegt" }, 503);

  if (prov.anbieter === "sumup") {
    if (!prov.konto_id) return json({ error: "SumUp Merchant-Code fehlt im Admin" }, 503);
    const ref = `${user.id}-${Date.now()}`;
    const sr = await fetch("https://api.sumup.com/v0.1/checkouts", {
      method: "POST",
      headers: { Authorization: `Bearer ${prov.secret_key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        checkout_reference: ref,
        amount: Math.round(preis * 100) / 100,
        currency: "EUR",
        merchant_code: prov.konto_id,
        description: `SchnittWundeR Pro (${plan === "jahr" ? "1 Jahr" : "1 Monat"})`,
        redirect_url: `${SITE}/konto.html?sumup=${encodeURIComponent(ref)}&plan=${plan}#abo`,
        hosted_checkout: { enabled: true },
      }),
    });
    const s = await sr.json().catch(() => ({}));
    if (!sr.ok || !s.hosted_checkout_url) return json({ error: s?.message || s?.error_message || `SumUp-Fehler (${sr.status})` }, 502);
    return json({ url: s.hosted_checkout_url });
  }

  if (prov.anbieter !== "stripe") return json({ error: `${prov.anbieter} ist noch nicht angebunden – bitte Stripe aktivieren` }, 501);

  // 3) Stripe Checkout Session (Abo, Preis direkt mitgeschickt – kein Produkt im Dashboard nötig)
  const f = new URLSearchParams({
    mode: "subscription",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(Math.round(preis * 100)),
    "line_items[0][price_data][recurring][interval]": plan === "jahr" ? "year" : "month",
    "line_items[0][price_data][product_data][name]": `SchnittWundeR Pro (${plan === "jahr" ? "jährlich" : "monatlich"})`,
    client_reference_id: user.id,
    customer_email: user.email,
    "subscription_data[metadata][user_id]": user.id,
    "subscription_data[metadata][plan]": plan,
    allow_promotion_codes: "true",
    billing_address_collection: "required",
    "tax_id_collection[enabled]": "true",
    locale: "de",
    success_url: `${SITE}/konto.html?bezahlt=1`,
    cancel_url: `${SITE}/konto.html?abgebrochen=1`,
  });
  const sr = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${prov.secret_key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: f,
  });
  const s = await sr.json();
  if (!sr.ok) return json({ error: s?.error?.message || "Stripe-Fehler" }, 502);
  return json({ url: s.url });
});

// SumUp hat keine Abos: jede bezahlte Zahlung verlängert um 1 Monat bzw. 1 Jahr
async function sumupPruefen(ref: string, uid: string) {
  if (!ref.startsWith(uid + "-")) return json({ error: "falsche Referenz" }, 400);
  const [prov] = await rest("zahlung_anbieter?anbieter=eq.sumup&select=secret_key&limit=1");
  if (!prov?.secret_key) return json({ error: "SumUp nicht eingerichtet" }, 503);
  const r = await fetch(`https://api.sumup.com/v0.1/checkouts?checkout_reference=${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${prov.secret_key}` },
  });
  const list = await r.json().catch(() => []);
  const c = (Array.isArray(list) ? list : []).find((x: { status: string }) => x.status === "PAID");
  if (!c) return json({ bezahlt: false, status: (Array.isArray(list) && list[0]?.status) || "unbekannt" });
  const [abo] = await rest(`abos?user_id=eq.${uid}&select=abo_ref,bezahlt_bis`);
  if (abo?.abo_ref === c.id) return json({ bezahlt: true, bezahlt_bis: abo.bezahlt_bis });
  const jahr = /\b1 Jahr\b/.test(c.description || "");
  const start = new Date(Math.max(Date.now(), abo?.bezahlt_bis ? Date.parse(abo.bezahlt_bis) : 0));
  if (jahr) start.setFullYear(start.getFullYear() + 1); else start.setMonth(start.getMonth() + 1);
  const w = await fetch(`${SB}/rest/v1/abos?on_conflict=user_id`, {
    method: "POST",
    headers: { apikey: SRK, Authorization: `Bearer ${SRK}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ user_id: uid, anbieter: "sumup", status: "aktiv", plan: jahr ? "jahr" : "monat",
      kunde_ref: ref, abo_ref: c.id, bezahlt_bis: start.toISOString(), updated_at: new Date().toISOString() }),
  });
  if (!w.ok) return json({ error: "Abo konnte nicht gespeichert werden" }, 500);
  // Zahlung für den Kundenbereich festhalten (doppelte Meldungen werden ignoriert)
  await fetch(`${SB}/rest/v1/zahlungen?on_conflict=ref`, {
    method: "POST",
    headers: { apikey: SRK, Authorization: `Bearer ${SRK}`, "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ user_id: uid, anbieter: "sumup", ref: c.id, betrag: Number(c.amount) || 0,
      waehrung: c.currency || "EUR", status: "bezahlt", beschreibung: (c.description || "SchnittWundeR Pro").slice(0, 200),
      zeitraum_bis: start.toISOString(), bezahlt_am: c.date || new Date().toISOString() }),
  }).catch(() => {});
  return json({ bezahlt: true, bezahlt_bis: start.toISOString() });
}
