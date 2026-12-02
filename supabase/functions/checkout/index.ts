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

  const { plan = "monat" } = await req.json().catch(() => ({}));
  if (plan !== "monat" && plan !== "jahr") return json({ error: "Plan unbekannt" }, 400);

  // 2) Anbieter + Preis
  const [prov] = await rest("zahlung_anbieter?aktiv=eq.true&select=anbieter,modus,secret_key&limit=1");
  if (!prov || !prov.secret_key) return json({ error: "Zahlung ist noch nicht eingerichtet" }, 503);
  const cfg = Object.fromEntries(
    (await rest("app_config?select=key,value")).map((r: { key: string; value: unknown }) => [r.key, r.value]),
  );
  const preis = Number(plan === "jahr" ? cfg.preis_jahr : cfg.preis_monat);
  if (!(preis > 0)) return json({ error: "Kein Preis hinterlegt" }, 503);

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
