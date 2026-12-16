// Fiche produit côté serveur (Cloudflare Pages Function) : le titre, la description, la photo, l'adresse canonique et les données
// Schema.org du produit sont écrits dans la page avant son envoi. Les moteurs de recherche et les aperçus de liens (WhatsApp,
// Facebook) n'exécutent pas le JavaScript : sans cela, tous les produits auraient la même fiche.
// Variables Cloudflare Pages à définir : SUPABASE_URL et SUPABASE_ANON_KEY (valeurs publiques). En cas de problème, la page statique est servie telle quelle.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fcfa = n => `${new Intl.NumberFormat('fr-FR').format(n).replace(/[\u202f\u00a0]/g, ' ')} FCFA`;
const cut = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

async function loadProduct(env, id) {
  const q = `${env.SUPABASE_URL}/rest/v1/v_produit_detail?id=eq.${id}&select=titre,description,prix_actuel,disponible,image,marque,note_moyenne,nb_avis,lieu&limit=1`;
  const r = await fetch(q, { headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` }, signal: AbortSignal.timeout(3000) });
  return r.ok ? { ok: true, p: (await r.json())[0] || null } : { ok: false, p: null };
}

// Données Schema.org du produit ; « < » est remplacé pour qu'aucune valeur ne puisse refermer la balise <script>
const jsonLd = (p, url) => JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Product', name: p.titre, description: cut(p.description || p.titre, 300), url,
  ...(p.image ? { image: p.image } : {}), ...(p.marque ? { brand: { '@type': 'Brand', name: p.marque } } : {}),
  ...(p.nb_avis ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.note_moyenne, reviewCount: p.nb_avis } } : {}),
  offers: { '@type': 'Offer', priceCurrency: 'XAF', price: p.prix_actuel, availability: p.disponible ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url }
}).replace(/</g, '\\u003c');

export async function onRequestGet({ request, env, next }) {
  const res = await next();
  const url = new URL(request.url), id = url.searchParams.get('id') || '';
  if (!res.ok || !UUID.test(id) || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return res;
  try {
    const { ok, p } = await loadProduct(env, id);
    if (ok && !p) return new Response(res.body, { status: 404, headers: res.headers });     // produit inexistant ou masqué : vraie erreur 404 pour les moteurs
    if (!p) return res;
    const page = `${url.origin}/boutique/produit?id=${id}`, title = `${p.titre} – Pi-Shop`;
    const desc = cut(`${p.titre} à ${fcfa(p.prix_actuel)}${p.lieu ? ` · ${p.lieu}` : ''}. ${p.description || ''}`, 160);
    const set = (attr, v) => ({ element(e) { e.setAttribute(attr, v); } });
    const out = new HTMLRewriter()
      .on('title', { element(e) { e.setInnerContent(title); } })
      .on('meta[name="description"]', set('content', desc))
      .on('meta[property="og:title"]', set('content', title)).on('meta[name="twitter:title"]', set('content', title))
      .on('meta[property="og:description"]', set('content', desc)).on('meta[name="twitter:description"]', set('content', desc))
      .on('meta[property="og:type"]', set('content', 'product'))
      .on('meta[property="og:url"]', set('content', page)).on('link[rel="canonical"]', set('href', page))
      .on('head', { element(e) { e.append(`<script type="application/ld+json" id="ld">${jsonLd(p, page)}</script>`, { html: true }); } });
    const img = /^https:\/\//.test(p.image || '') ? p.image : '';
    const done = (img ? out.on('meta[property="og:image"]', set('content', img)).on('meta[name="twitter:image"]', set('content', img)) : out).transform(res);
    const headers = new Headers(done.headers); headers.set('Cache-Control', 'public, max-age=0, s-maxage=120');   // 2 minutes au bord du réseau
    return new Response(done.body, { status: done.status, headers });
  } catch { return res; }
}
