#!/usr/bin/env python3
"""Régénère toutes les pages HTML (squelette identique, métadonnées SEO), sitemap.xml et robots.txt.
Usage : python3 tools/generate-pages.py https://votre-domaine.fr
Le site se déploie tel quel (aucune commande de build sur Cloudflare Pages) : ce script n'est utile
que pour changer le domaine ou ajouter une page."""
import json, os, sys, html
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
<link rel="icon" href="{P}assets/images/logo.svg" type="image/svg+xml">
<link rel="icon" href="{P}assets/icons/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="{P}assets/icons/apple-touch-icon.png">
<link rel="stylesheet" href="{P}assets/css/main.css">
<script src="{P}assets/js/theme.js"></script>
{mods}
{ld}</head>
<body data-root="{P}" data-area="{area}" data-page="{page}" data-role="{role}">
<a class="skip" href="#main">Aller au contenu</a>
<header class="hd" id="hd"><a class="lg" href="{P}"><img src="{P}assets/images/logo.svg" alt="" width="26" height="26">Pi-Shop</a><span class="sp"></span></header>
<nav class="tabs" id="nv" aria-label="Navigation principale">{head_nav(area, P)}</nav>
<main id="main" class="wrap" tabindex="-1"><h1 class="mu">{e(title)}</h1><noscript><p>JavaScript est nécessaire pour utiliser Pi-Shop.</p></noscript></main>
<footer class="ft" id="ft">{''.join(f'<a href="{P}{h}">{l}</a>' for h, l in FOOT)}<p>© Pi-Shop</p></footer>
<script type="module" src="{P}assets/js/main.js"></script>
</body>
</html>
'''
for p in PAGES:
    out = os.path.join(ROOT, p['path']); os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'w', encoding='utf-8').write(build(p))
urls = ''.join(f'<url><loc>{SITE}{clean(x)}</loc></url>' for x in sorted(SITEMAP))
open(os.path.join(ROOT, 'sitemap.xml'), 'w', encoding='utf-8').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n')
open(os.path.join(ROOT, 'robots.txt'), 'w', encoding='utf-8').write(f'User-agent: *\nAllow: /\nDisallow: /client/\nDisallow: /vendeur/\nDisallow: /livreur/\nDisallow: /admin/\nDisallow: /tools/\n\nSitemap: {SITE}/sitemap.xml\n')
print(len(PAGES), 'pages générées pour', SITE)
