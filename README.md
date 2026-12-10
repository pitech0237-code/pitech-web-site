# Pi-Shop V2

Plateforme e-commerce mobile-first : HTML5 / CSS3 / JavaScript modulaire (sans build), Supabase, PWA, déployable sur Cloudflare Pages.

## Prérequis
Le site a besoin de Supabase pour fonctionner (il n'y a plus de mode démo). Suivez « Passer en production » ci-dessous, puis renseignez `SUPABASE_URL` et `SUPABASE_ANON_KEY` dans `assets/js/config.js`.
En local : `python3 -m http.server 8080` puis http://localhost:8080 (les chemins sont relatifs).

## Règle d'acompte
Le client choisit à la commande un **acompte de 10 à 50 %** du total (10, 20, 30, 40 ou 50 %). Le solde est payé au livreur à la livraison.
Bornes et valeur par défaut : `CONFIG.DEPOSIT` dans `assets/js/config.js` et, côté serveur, la fonction `creer_commande` + la contrainte `commandes.taux_acompte` (`supabase/migrations/001_schema.sql`). Gardez les deux identiques.

## Passer en production
1. **Supabase** : créez un projet, puis dans SQL Editor collez **le contenu** (pas le nom) de `supabase/installer-tout-en-un.sql` et cliquez sur Run. Il remplace tout ancien schéma de test. Sinon, exécutez dans l'ordre `001_schema.sql`, `002_storage.sql`, `seed.sql`.
   Base déjà créée avec l'ancienne version (acompte 50 %) : exécutez seulement `003_acompte_variable.sql`.
2. **Authentication** : activez Email et Phone (SMS ; WhatsApp via Twilio). Dans les modèles d'e-mail, utilisez le code `{{ .Token }}`.
   *Authentication > URL Configuration* : Site URL = votre domaine, Redirect URLs = `https://votre-domaine/connexion.html`.
3. **Connexion Google** (clients) : *Authentication > Providers > Google*, collez l'ID et le secret client Google Cloud ; ajoutez l'URL de callback Supabase affichée dans la console Google.
4. Renseignez `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `WHATSAPP`, `PAY`, `LEGAL` dans `assets/js/config.js` (la clé anon est publique : la sécurité vient des règles RLS).
5. **Premier administrateur** : instructions en bas de `seed.sql`. Vendeurs et livreurs inscrits sont validés depuis Admin > Vendeurs / Livreurs.
6. **Domaine** : `python3 tools/generate-pages.py https://votre-domaine.fr` met à jour les URL canoniques, Open Graph, `sitemap.xml` et `robots.txt`, puis committez.

## Déploiement GitHub + Cloudflare Pages
1. Poussez ce dossier sur GitHub (le workflow `.github/workflows/verification.yml` contrôle la syntaxe JS).
2. Cloudflare Pages > Create project > Connect to Git. **Framework : None. Build command : vide. Build output directory : `/`.**
3. HTTPS est automatique ; `_headers` ajoute CSP, HSTS et cache, `_redirects` les raccourcis d'espaces.
4. Après le premier déploiement, vérifiez dans Chrome > DevTools > Application que le manifest et le service worker sont valides.

## Structure
- Racine : pages publiques (`index`, `connexion`, `inscription`, `mot-de-passe-oublie`, `contact`, `faq`, `apropos`, pages légales, `404`, `offline`).
- `boutique/` catalogue, panier, créneau, paiement, confirmation, commande WhatsApp, suivi, historique.
- `client/`, `vendeur/`, `livreur/`, `admin/` : espaces par rôle (accès protégé, non indexés).
- `assets/js/` : `core.js` (panier, en-tête, PWA, notifications), `db.js` (Supabase), `ui.js` (composants), `pages/*.js` (une page = une fonction).
- `supabase/` : schéma + RLS + fonctions métier, stockage, seed, mise à niveau.
- `tools/` : générateur des pages HTML (squelette `header / nav / main / footer`, SEO, Open Graph, Twitter Cards).

## Règles métier
- 6 commandes maximum par créneau (contrôle côté serveur) ; changement de créneau possible tant que la commande est « en attente ».
- Prix, stock, créneau et acompte sont recalculés par le serveur (`creer_commande`).
- Le GPS du client est enregistré avec la commande et affiché au livreur (appel, WhatsApp, itinéraire Google Maps / Waze, carte OpenStreetMap).
- Commission Pi-Shop : 10 % (`CONFIG.COMMISSION` et `maj_statut` dans le SQL, à garder identiques).

## Limites connues
- Paiement Mobile Money : validation manuelle par l'admin (pas d'API opérateur).
- Notifications : pastille de non lues + notifications du navigateur **quand l'application est ouverte**. Les notifications poussées application fermée demandent un serveur Web Push (clés VAPID) non inclus.
- Le suivi public (numéro + téléphone) n'a pas de limitation de débit : ajoutez une règle Cloudflare (Rate limiting) sur `/rest/v1/rpc/suivi_commande` côté Supabase ou devant le site.
- Les textes légaux sont des modèles : faites-les relire.
- Hors connexion : pages déjà visitées + page de secours ; les données Supabase exigent le réseau.
