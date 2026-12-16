# GitHub et Cloudflare Pages

1. Renseignez `SUPABASE_ANON_KEY` (clé publishable), `WHATSAPP`, `PAY` et `LEGAL` dans `assets/js/config.js`.
2. Envoyez le contenu de ce dossier sur GitHub, dossiers cachés compris (`.github`).
3. Cloudflare Pages > Create project > Connect to Git. Framework : None. Build command : vide. Output : `/`.
4. **Settings > Variables and Secrets** : `SUPABASE_URL` et `SUPABASE_ANON_KEY`, puis redéployez.
5. Adresses du référencement : `python3 tools/generate-pages.py https://votre-site` puis commit.
6. Reportez l'adresse du site dans Supabase (URL Configuration).

## Vérifications après mise en ligne
- Inscription, code reçu, connexion.
- Commande complète, suivi, validation du paiement par l'administrateur.
- `/sitemap.xml` et une fiche produit (fonctions Cloudflare).

## Mises à jour
À chaque publication, augmentez la version `V` dans `sw.js`, sinon les visiteurs gardent l'ancienne version en cache.
