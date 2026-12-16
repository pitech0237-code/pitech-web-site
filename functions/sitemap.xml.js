// Plan du site dynamique (Cloudflare Pages Function) : pages publiques + un lien par produit visible. Fichier généré par tools/generate-pages.py.
// Variables Cloudflare Pages à définir : SUPABASE_URL et SUPABASE_ANON_KEY (valeurs publiques). Sans elles, seules les pages sont listées.
const PAGES = ["/", "/apropos", "/boutique/catalogue", "/boutique/categories", "/conditions-utilisation", "/contact", "/faq", "/mentions-legales", "/politique-confidentialite"];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function products(env) {
  const out = [];
  for (let from = 0; from < 5000; from += 1000) {                 // 1000 lignes par requête, 5000 produits au plus
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/v_produits?select=id,cree_le&order=cree_le.desc&limit=1000&offset=${from}`, {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) break;
    const rows = await r.json(); out.push(...rows); if (rows.length < 1000) break;
  }
  return out;
}

export async function onRequestGet({ request, env }) {
  const origin = new URL(request.url).origin;
  let prods = []; try { if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) prods = await products(env); } catch { }
  const urls = [...PAGES.map(p => `<url><loc>${esc(origin + p)}</loc></url>`),
    ...prods.map(p => `<url><loc>${esc(`${origin}/boutique/produit?id=${p.id}`)}</loc><lastmod>${esc(String(p.cree_le).slice(0, 10))}</lastmod></url>`)].join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
