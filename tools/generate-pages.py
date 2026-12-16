#!/usr/bin/env python3
"""Régénère toutes les pages HTML (squelette identique, métadonnées SEO), sitemap.xml et robots.txt.
Usage : python3 tools/generate-pages.py https://votre-domaine.fr
Le site se déploie tel quel (aucune commande de build sur Cloudflare Pages) : ce script n'est utile
que pour changer le domaine ou ajouter une page."""
import re, json, os, sys, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = (sys.argv[1] if len(sys.argv) > 1 else 'https://pi-shop.pages.dev').rstrip('/')
PAGES = json.load(open(os.path.join(ROOT, 'tools', 'pages.json'), encoding='utf-8'))
DESC = {
 'index.html': "Pi-Shop : boutique en ligne rapide et légère. Choisissez votre créneau de livraison, versez un acompte de 10 à 50 %, payez le solde à la livraison.",
 'boutique/accueil.html': "Pi-Shop : boutique en ligne rapide et légère, livraison sur créneau.",
 'boutique/catalogue.html': "Catalogue Pi-Shop : mode, chaussures, électronique. Filtrez par catégorie, quartier et prix, livraison sur créneau.",
 'boutique/categories.html': "Toutes les catégories de la boutique Pi-Shop : mode, chaussures, électronique et accessoires.",
 'boutique/produit.html': "Fiche produit Pi-Shop : prix, stock, options et ajout au panier.",
 'faq.html': "Questions fréquentes Pi-Shop : commande, acompte de 10 à 50 %, créneaux de livraison, suivi, compte vendeur ou livreur.",
 'apropos.html': "Pi-Shop réunit clients, vendeurs et livreurs : pages légères, commande en quelques touches, livraison sur créneau.",
 'contact.html': "Contactez Pi-Shop par formulaire, WhatsApp ou e-mail.",
 'conditions-utilisation.html': "Conditions d’utilisation de la plateforme Pi-Shop.",
 'politique-confidentialite.html': "Politique de confidentialité Pi-Shop : données collectées, usage, droits.",
 'mentions-legales.html': "Mentions légales de Pi-Shop.",
}
INDEX = {'index.html','boutique/catalogue.html','boutique/categories.html','boutique/produit.html','faq.html','apropos.html','contact.html','conditions-utilisation.html','politique-confidentialite.html','mentions-legales.html'}
SITEMAP = [p for p in INDEX if p != 'boutique/produit.html']
CANON = {'boutique/accueil.html': ''}     # doublon de l'accueil -> canonique « / »
AREAS = {'client','vendeur','livreur','admin'}
def clean(path):
    if path == 'index.html': return '/'
    return '/' + (path[:-5] if path.endswith('.html') else path)
def pre(path):
    if path == '404.html': return '/'
    d = path.count('/')
    return '../' * d if d else './'
def head_nav(area, P):
    if area in AREAS: return ''
    items = [('', 'Accueil'), ('boutique/catalogue.html', 'Catalogue'), ('boutique/categories.html', 'Catégories'), ('boutique/suivi.html', 'Suivi'), ('boutique/historique.html', 'Historique')]
    return ''.join(f'<a href="{P}{h}">{l}</a>' for h, l in items)
FOOT = [('faq.html','FAQ'),('apropos.html','À propos'),('contact.html','Contact'),('conditions-utilisation.html','Conditions'),('politique-confidentialite.html','Confidentialité'),('mentions-legales.html','Mentions légales')]
def build(p):
    path, area, page, role, title = p['path'], p['area'], p['page'], p['role'], p['title']
    private = area in AREAS
    indexable = path in INDEX
    desc = DESC.get(path) or ("Espace privé Pi-Shop : " + title.lower() + "." if private else f"Pi-Shop – {title}. Boutique en ligne avec livraison sur créneau.")
    full_title = 'Pi-Shop – Boutique en ligne, livraison sur créneau' if path == 'index.html' else f'{title} – Pi-Shop'
    if path == 'boutique/accueil.html': canon = SITE + '/'
    else: canon = SITE + clean(path)
    robots = 'index,follow,max-image-preview:large' if indexable or path == 'index.html' else 'noindex,nofollow'
    if path == '404.html': robots = 'noindex,nofollow'
    e = html.escape
    P = pre(path)
    ld = ''
    if path == 'index.html':
        ld = ('<script type="application/ld+json">' + json.dumps({"@context":"https://schema.org","@graph":[
            {"@type":"WebSite","name":"Pi-Shop","url":SITE+"/","inLanguage":"fr","potentialAction":{"@type":"SearchAction","target":SITE+"/boutique/recherche.html?q={search_term_string}","query-input":"required name=search_term_string"}},
            {"@type":"Organization","name":"Pi-Shop","url":SITE+"/","logo":SITE+"/assets/icons/icon-512.png"}]}, ensure_ascii=False) + '</script>\n')
    # Connexion anticipée à Supabase (DNS + TLS en parallèle du chargement des scripts) si l'adresse est renseignée dans config.js
    cfg = re.search(r'SUPABASE_URL:\s*"(https://[^"]+)"', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'js', 'config.js'), encoding='utf-8').read())
    preco = f'<link rel="preconnect" href="{cfg.group(1)}" crossorigin>' if cfg else ''
    mods = ''.join(f'<link rel="modulepreload" href="{P}assets/js/{m}.js">' for m in ('config','db','core','ui', 'pages/'+area))
    return f'''<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{e(full_title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="robots" content="{robots}">
<link rel="canonical" href="{canon}">
<meta name="theme-color" content="#5b3df5" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1115" media="(prefers-color-scheme: dark)">
<meta name="color-scheme" content="light dark">
<meta name="application-name" content="Pi-Shop">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Pi-Shop">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Pi-Shop">
<meta property="og:locale" content="fr_FR">
<meta property="og:title" content="{e(full_title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{canon}">
<meta property="og:image" content="{SITE}/assets/images/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(full_title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{SITE}/assets/images/og-image.png">
<link rel="manifest" href="{P}manifest.json">
<link rel="icon" href="{P}assets/images/logo.png" type="image/png">
<link rel="icon" href="{P}assets/icons/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="{P}assets/icons/apple-touch-icon.png">
{preco}<link rel="stylesheet" href="{P}assets/css/main.css">
<script src="{P}assets/js/theme.js"></script>
{mods}
{ld}</head>
<body data-root="{P}" data-area="{area}" data-page="{page}" data-role="{role}">
<a class="skip" href="#main">Aller au contenu</a>
<header class="hd" id="hd"><a class="lg" href="{P}"><img src="{P}assets/images/logo.png" alt="" width="26" height="26">Pi-Shop</a><span class="sp"></span></header>
<nav class="tabs" id="nv" aria-label="Navigation principale">{head_nav(area, P)}</nav>
<main id="main" class="wrap" tabindex="-1"><h1 class="mu">{e(title)}</h1><noscript><p>JavaScript est nécessaire pour utiliser Pi-Shop.</p></noscript></main>
<footer class="ft" id="ft">{''.join(f'<a href="{P}{h}">{l}</a>' for h, l in FOOT)}<p>© Pi-Shop</p></footer>
<script type="module" src="{P}assets/js/main.js"></script>
</body>
</html>
'''
SITEMAP_FN = """// Plan du site dynamique (Cloudflare Pages Function) : pages publiques + un lien par produit visible. Fichier généré par tools/generate-pages.py.
// Variables Cloudflare Pages à définir : SUPABASE_URL et SUPABASE_ANON_KEY (valeurs publiques). Sans elles, seules les pages sont listées.
const PAGES = __PAGES__;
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
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
"""

for p in PAGES:
    out = os.path.join(ROOT, p['path']); os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'w', encoding='utf-8').write(build(p))
# Plan du site : une version statique (pages seulement, secours) et une Cloudflare Pages Function qui ajoute un lien par produit
urls = ''.join(f'<url><loc>{SITE}{clean(x)}</loc></url>' for x in sorted(SITEMAP))
open(os.path.join(ROOT, 'sitemap-pages.xml'), 'w', encoding='utf-8').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n')
if os.path.exists(os.path.join(ROOT, 'sitemap.xml')): os.remove(os.path.join(ROOT, 'sitemap.xml'))   # remplacé par la fonction functions/sitemap.xml.js
os.makedirs(os.path.join(ROOT, 'functions'), exist_ok=True)
open(os.path.join(ROOT, 'functions', 'sitemap.xml.js'), 'w', encoding='utf-8').write(SITEMAP_FN.replace('__PAGES__', json.dumps(sorted(clean(x) for x in SITEMAP))))
open(os.path.join(ROOT, 'robots.txt'), 'w', encoding='utf-8').write(f'User-agent: *\nAllow: /\nDisallow: /client/\nDisallow: /vendeur/\nDisallow: /livreur/\nDisallow: /admin/\nDisallow: /tools/\n\nSitemap: {SITE}/sitemap.xml\nSitemap: {SITE}/sitemap-pages.xml\n')
print(len(PAGES), 'pages générées pour', SITE)
