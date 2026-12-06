// SchnittWundeR – Stripe meldet Zahlungen (Supabase Edge Function „stripe-webhook“)
// Deploy: supabase functions deploy stripe-webhook --no-verify-jwt
// In Stripe: Entwickler → Webhooks → Endpoint https://otumisjdoxjzfyyuuklj.supabase.co/functions/v1/stripe-webhook
// Ereignisse: checkout.session.completed, customer.subscription.updated, customer.subscription.deleted, invoice.paid
// Das Signing-Secret (whsec_…) im Admin-Bereich bei Stripe → Webhook-Secret eintragen.
const SB = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: SRK, Authorization: `Bearer ${SRK}`, "Content-Type": "application/json" };

async function hmac(secret: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const upsertAbo = (row: Record<string, unknown>) =>
  fetch(`${SB}/rest/v1/abos?on_conflict=user_id`, {
    method: "POST",
    headers: { ...H, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...row, anbieter: "stripe", updated_at: new Date().toISOString() }),
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("nur POST", { status: 405 });
  const body = await req.text();

  const [prov] = await fetch(`${SB}/rest/v1/zahlung_anbieter?anbieter=eq.stripe&select=webhook_secret,secret_key`, { headers: H }).then((r) => r.json());
  if (!prov?.webhook_secret) return new Response("kein Webhook-Secret", { status: 503 });

  // Signatur prüfen (Stripe-Signature: t=…,v1=…)
  const sh = Object.fromEntries((req.headers.get("stripe-signature") || "").split(",").map((p) => p.split("=", 2)));
  const t = Number(sh.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return new Response("zu alt", { status: 400 });
  const want = await hmac(prov.webhook_secret, `${t}.${body}`);
  const got = (req.headers.get("stripe-signature") || "").split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!got.some((g) => same(g, want))) return new Response("Signatur falsch", { status: 400 });

  const ev = JSON.parse(body);
  const o = ev.data?.object || {};

  if (ev.type === "checkout.session.completed" && o.client_reference_id) {
    let bis: string | null = null;
    if (o.subscription && prov.secret_key) {
      const sub = await fetch(`https://api.stripe.com/v1/subscriptions/${o.subscription}`, { headers: { Authorization: `Bearer ${prov.secret_key}` } }).then((r) => r.json());
      const end = sub?.current_period_end ?? sub?.items?.data?.[0]?.current_period_end;
      if (end) bis = new Date(end * 1000).toISOString();
    }
    await upsertAbo({ user_id: o.client_reference_id, status: "aktiv", kunde_ref: o.customer, abo_ref: o.subscription, bezahlt_bis: bis });
  } else if ((ev.type === "customer.subscription.updated" || ev.type === "customer.subscription.deleted") && o.metadata?.user_id) {
    const end = o.current_period_end ?? o.items?.data?.[0]?.current_period_end;
    const status = ev.type === "customer.subscription.deleted" ? "abgelaufen" : o.cancel_at_period_end ? "gekuendigt" : (o.status === "active" || o.status === "trialing") ? "aktiv" : "abgelaufen";
    await upsertAbo({ user_id: o.metadata.user_id, status, plan: o.metadata.plan, kunde_ref: o.customer, abo_ref: o.id, bezahlt_bis: end ? new Date(end * 1000).toISOString() : null });
  }
  // Rechnung bezahlt → im Kundenbereich unter „Zahlungen“ zeigen
  if (ev.type === "invoice.paid" || ev.type === "invoice.payment_succeeded") {
    const uid = o.subscription_details?.metadata?.user_id ?? o.parent?.subscription_details?.metadata?.user_id;
    if (uid && o.id) {
      const end = o.lines?.data?.[0]?.period?.end;
      await fetch(`${SB}/rest/v1/zahlungen?on_conflict=ref`, {
        method: "POST",
        headers: { ...H, Prefer: "resolution=ignore-duplicates,return=minimal" },
        body: JSON.stringify({ user_id: uid, anbieter: "stripe", ref: o.id, betrag: (o.amount_paid ?? 0) / 100,
          waehrung: String(o.currency || "eur").toUpperCase(), status: "bezahlt",
          beschreibung: String(o.lines?.data?.[0]?.description || "SchnittWundeR Pro").slice(0, 200),
          zeitraum_bis: end ? new Date(end * 1000).toISOString() : null,
          beleg_url: o.hosted_invoice_url || null,
          bezahlt_am: new Date(((o.status_transitions?.paid_at) || ev.created) * 1000).toISOString() }),
      });
    }
  }
  return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
});
