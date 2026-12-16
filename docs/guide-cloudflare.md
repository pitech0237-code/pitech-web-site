# Guide Cloudflare Pages

Cloudflare Pages héberge le site, fournit HTTPS, la compression (Brotli) et un réseau mondial. Les libellés de l'interface peuvent légèrement changer : cherchez les mêmes mots.

## 1. Créer le projet
1. Compte sur cloudflare.com > **Workers & Pages > Create > Pages > Connect to Git**.
2. Autorisez GitHub, choisissez le dépôt `pi-shop`, branche `main`.
3. Réglages de build :
   - **Framework preset** : None
   - **Build command** : laissez vide (option simple) — ou voir l'option B plus bas
   - **Build output directory** : `/` (la racine du dépôt)
4. **Save and Deploy**. Après quelques minutes, le site est en ligne sur `https://nom-du-projet.pages.dev`.

## 2. Variables (pour les fonctions `functions/`)
*Settings > Variables and Secrets* (environnement **Production**) :
| Variable | Valeur |
|---|---|
| `SUPABASE_URL` | adresse du projet Supabase |
| `SUPABASE_ANON_KEY` | clé **anon** (publique) |

Elles servent à la fiche produit côté serveur (aperçus WhatsApp, référencement) et au plan du site. Sans elles, le site fonctionne mais les aperçus de liens n'affichent pas le produit.
Après avoir ajouté des variables, **relancez un déploiement** (*Deployments > Retry deployment*).

## 3. Adresse du site dans les pages
Les URL canoniques, balises de partage et plan du site contiennent l'adresse du site. Deux façons :
- **Option A (simple)** : sur votre ordinateur, `python3 tools/generate-pages.py https://votre-domaine` puis envoyez les fichiers modifiés sur GitHub.
- **Option B (automatique)** : *Build command* = `python3 tools/generate-pages.py "$SITE_URL"` et ajoutez la variable `SITE_URL` (ex. `https://www.pi-shop.cm`). Les pages sont régénérées à chaque déploiement, sans modifier le dépôt GitHub.

## 4. Domaine personnalisé
*Custom domains > Set up a custom domain*, suivez l'assistant (CNAME vers le projet). HTTPS est activé automatiquement. Après changement de domaine :
1. Option A ou B ci-dessus (adresse dans les pages),
2. **Supabase > Authentication > URL Configuration** : Site URL et Redirect URLs avec le nouveau domaine,
3. Google Cloud (si connexion Google) : adresses de redirection autorisées.

## 5. Ce qui est déjà configuré
- `_headers` : protections (CSP, HSTS, X-Frame-Options, Permissions-Policy, COOP) et règles de cache. Si vous ajoutez un service externe (autre domaine de scripts, d'images ou de requêtes), il faut l'autoriser dans la ligne `Content-Security-Policy`, sinon le navigateur le bloque.
- `_redirects` : `/boutique`, `/client`, etc. vers la bonne page d'accueil de chaque espace.
- `functions/` : déployé automatiquement avec le site (fiche produit et plan du site).

## 6. Vérifications après le premier déploiement
1. Ouvrez le site sur un téléphone Android avec Chrome : le menu propose **Installer l'application**.
2. Chrome sur ordinateur > DevTools > **Application** : Manifest sans erreur, Service Worker « activated ».
3. DevTools > **Lighthouse** (mode mobile) : notez les scores. Ils servent de référence.
4. `https://votre-domaine/sitemap.xml` : doit lister les pages **et** les produits. `https://votre-domaine/robots.txt` : doit pointer vers le sitemap.
5. Partagez le lien d'un produit dans WhatsApp : l'aperçu doit afficher son nom et sa photo.
6. Passez la **recette** ([recette.md](recette.md)).

## 7. Revenir en arrière
*Deployments* : choisissez un déploiement précédent qui fonctionnait > **Rollback to this deployment**. Le site précédent revient en quelques secondes (les données Supabase ne sont pas concernées).

## 8. Protection supplémentaire (facultatif)
*Security > WAF > Rate limiting rules* : une règle de limitation sur les pages de connexion et d'inscription ajoute une protection devant celle de Supabase. La limitation des recherches de commande est déjà faite dans la base (migration 010).
