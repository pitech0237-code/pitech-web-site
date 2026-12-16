// Envoi des notifications Pi-Shop : push navigateur, e-mail (Resend) et WhatsApp (Wassenger).
// Déclenché par un Database Webhook sur INSERT dans public.notifications (voir supabase/functions/README.md).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const SITE = env("SITE_URL").replace(/\/$/, "");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
// Numéro au format international sans « + » : 9 chiffres = numéro camerounais
const phone = (t: string) => { const d = (t || "").replace(/\D/g, ""); return d.length === 9 ? "237" + d : d; };

type Notif = { id: string; user_id: string; titre: string | null; texte: string | null };
type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

if (env("VAPID_PUBLIC_KEY") && env("VAPID_PRIVATE_KEY")) {
  webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:contact@pi-shop.example", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
}

/** Push navigateur : les abonnements expirés (404 / 410) sont supprimés. */
async function sendPush(subs: Sub[], payload: string) {
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_abonnements").delete().eq("id", s.id);
      else throw e;
    }
  }));
}

async function sendEmail(to: string, titre: string, texte: string, url: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("MAIL_FROM"), to, subject: titre,
      html: `<p><b>${esc(titre)}</b></p><p>${esc(texte)}</p><p><a href="${esc(url)}">Ouvrir Pi-Shop</a></p>`,
    }),
  });
  if (!r.ok) throw new Error(`E-mail refusé (${r.status})`);
}

async function sendWhatsapp(tel: string, titre: string, texte: string, url: string) {
  const r = await fetch("https://api.wassenger.com/v1/messages", {
    method: "POST",
    headers: { Token: env("WASSENGER_TOKEN"), "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "+" + phone(tel), message: `*${titre}*\n${texte}\n${url}` }),
  });
  if (!r.ok) throw new Error(`WhatsApp refusé (${r.status})`);
}

Deno.serve(async (req) => {
  if (!env("WEBHOOK_SECRET") || req.headers.get("x-webhook-secret") !== env("WEBHOOK_SECRET")) return new Response("Non autorisé", { status: 401 });
  const n = (await req.json()).record as Notif | undefined;
  if (!n?.user_id) return new Response("Notification invalide", { status: 400 });

  const [{ data: u }, { data: p }, { data: subs }] = await Promise.all([
    db.from("profils").select("role, email, tel").eq("id", n.user_id).maybeSingle(),
    db.from("preferences").select("push, email, whatsapp").eq("id", n.user_id).maybeSingle(),
    db.from("push_abonnements").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id),
  ]);
  if (!u) return new Response("Utilisateur introuvable", { status: 404 });
  const pref = { push: true, email: true, whatsapp: false, ...(p ?? {}) };      // valeurs par défaut sans ligne de préférences
  const titre = n.titre || "Pi-Shop", texte = n.texte || "", url = `${SITE}/${u.role}/notifications.html`;

  const jobs: Promise<void>[] = [];
  if (pref.push && subs?.length && env("VAPID_PRIVATE_KEY")) jobs.push(sendPush(subs, JSON.stringify({ titre, texte, url })));
  if (pref.email && u.email && env("RESEND_API_KEY") && env("MAIL_FROM")) jobs.push(sendEmail(u.email, titre, texte, url));
  if (pref.whatsapp && u.tel && env("WASSENGER_TOKEN")) jobs.push(sendWhatsapp(u.tel, titre, texte, url));

  const res = await Promise.allSettled(jobs);
  const failed = res.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason));
  if (failed.length) console.error("Notification", n.id, failed);
  return Response.json({ envoyes: res.length - failed.length, echecs: failed.length });
});
