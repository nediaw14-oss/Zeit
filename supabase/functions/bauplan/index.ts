// SchnittWundeR – Bauplan-Shop (Supabase Edge Function „bauplan“)
// Aktionen (POST, angemeldet):
//   {kaufen: slug}   → SumUp-Checkout starten, gibt {url} zurück
//   {pruefen: ref}   → nach der Rückkehr von SumUp: Zahlung prüfen und Kauf in public.zahlungen eintragen
//   {kaeufe: true}   → Liste der gekauften Baupläne
//   {download: slug} → PDF (base64), nur wenn gekauft (Admins immer)
// Die PDFs liegen nur VERSCHLÜSSELT (AES-256-GCM) im Repo unter /bauplaene/*.bin. Der Schlüssel steht in
// schluessel.ts, das nur mitdeployt und nie committet wird (.gitignore).
// Verkauf an Nicht-Admins erst, wenn in public.app_config der Schlüssel shop_offen = true steht.
import { SCHLUESSEL } from "./schluessel.ts";

const SB = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://schnittwunder.eu";
const PREIS = 5;
const TITEL: Record<string, string> = {
  werkbank: "Werkbank 150 × 65 cm", regal: "Regal 80 × 180 cm",
  hochbeet: "Hochbeet 120 × 60 cm", schuhschrank: "Schuhschrank 80 × 100 cm",
};
const CORS = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const H = { apikey: SRK, Authorization: `Bearer ${SRK}` };
const rest = (path: string) => fetch(`${SB}/rest/v1/${path}`, { headers: H }).then((r) => r.json());
async function pdfLaden(slug: string) {
  const r = await fetch(`${SITE}/bauplaene/${slug}.bin`);
  if (!r.ok) throw new Error("Datei fehlt");
  const buf = new Uint8Array(await r.arrayBuffer());
  const raw = Uint8Array.from(atob(SCHLUESSEL), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const pdf = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12)));
  let bin = "";
  for (let i = 0; i < pdf.length; i += 0x8000) bin += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
  return btoa(bin);
}
const beschr = (slug: string) => `Bauplan: ${TITEL[slug]}`;

async function gekauft(uid: string) {
  const rows = await rest(`zahlungen?user_id=eq.${uid}&status=eq.bezahlt&beschreibung=like.Bauplan:*&select=beschreibung`);
  const titel = new Set((Array.isArray(rows) ? rows : []).map((r: { beschreibung: string }) => r.beschreibung));
  return Object.keys(TITEL).filter((s) => titel.has(beschr(s)));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "nur POST" }, 405);

  const auth = req.headers.get("Authorization") || "";
  const ur = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: SRK, Authorization: auth } });
  if (!ur.ok) return json({ error: "nicht angemeldet" }, 401);
  const user = await ur.json();
  const body = await req.json().catch(() => ({}));
  const adm = await rest(`admins?user_id=eq.${user.id}&select=user_id`);
  const isAdmin = Array.isArray(adm) && adm.length > 0;

  if (body.kaeufe) return json({ gekauft: isAdmin ? Object.keys(TITEL) : await gekauft(user.id), admin: isAdmin });

  if (body.download) {
    const slug = String(body.download);
    if (!TITEL[slug]) return json({ error: "Bauplan unbekannt" }, 404);
    if (!isAdmin && !(await gekauft(user.id)).includes(slug)) return json({ error: "Noch nicht gekauft" }, 403);
    try {
      return json({ name: `SchnittWundeR-Bauplan-${slug}.pdf`, pdf: await pdfLaden(slug) });
    } catch {
      return json({ error: "PDF konnte nicht geladen werden" }, 502);
    }
  }

  // Ab hier: kaufen / prüfen – vor der Freigabe nur Admins
  const [cfg] = await rest("app_config?key=eq.shop_offen&select=value");
  if (!isAdmin && cfg?.value !== true) return json({ error: "Der Shop ist noch nicht freigeschaltet" }, 403);
  const [prov] = await rest("zahlung_anbieter?anbieter=eq.sumup&aktiv=eq.true&select=secret_key,konto_id&limit=1");
  if (!prov?.secret_key || !prov?.konto_id) return json({ error: "SumUp ist noch nicht eingerichtet" }, 503);

  if (body.pruefen) {
    const ref = String(body.pruefen);
    const m = ref.match(/^([0-9a-f-]{36})-bp-([a-z]+)-\d+$/);
    if (!m || m[1] !== user.id || !TITEL[m[2]]) return json({ error: "falsche Referenz" }, 400);
    const slug = m[2];
    const r = await fetch(`https://api.sumup.com/v0.1/checkouts?checkout_reference=${encodeURIComponent(ref)}`, {
      headers: { Authorization: `Bearer ${prov.secret_key}` },
    });
    const list = await r.json().catch(() => []);
    const c = (Array.isArray(list) ? list : []).find((x: { status: string }) => x.status === "PAID");
    if (!c) return json({ bezahlt: false, status: (Array.isArray(list) && list[0]?.status) || "unbekannt" });
    const w = await fetch(`${SB}/rest/v1/zahlungen?on_conflict=ref`, {
      method: "POST",
      headers: { ...H, "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ user_id: user.id, anbieter: "sumup", ref: c.id, betrag: Number(c.amount) || 0,
        waehrung: c.currency || "EUR", status: "bezahlt", beschreibung: beschr(slug), bezahlt_am: c.date || new Date().toISOString() }),
    });
    if (!w.ok) return json({ error: "Kauf konnte nicht gespeichert werden" }, 500);
    return json({ bezahlt: true, slug });
  }

  if (body.kaufen) {
    const slug = String(body.kaufen);
    if (!TITEL[slug]) return json({ error: "Bauplan unbekannt" }, 404);
    const ref = `${user.id}-bp-${slug}-${Date.now()}`;
    const sr = await fetch("https://api.sumup.com/v0.1/checkouts", {
      method: "POST",
      headers: { Authorization: `Bearer ${prov.secret_key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        checkout_reference: ref, amount: PREIS, currency: "EUR", merchant_code: prov.konto_id,
        description: beschr(slug),
        redirect_url: `${SITE}/bauplaene.html?sumup=${encodeURIComponent(ref)}`,
        hosted_checkout: { enabled: true },
      }),
    });
    const s = await sr.json().catch(() => ({}));
    if (!sr.ok || !s.hosted_checkout_url) return json({ error: s?.message || s?.error_message || `SumUp-Fehler (${sr.status})` }, 502);
    return json({ url: s.hosted_checkout_url });
  }
  return json({ error: "unbekannte Aktion" }, 400);
});
