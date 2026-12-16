# Pi-Shop V3 · modules 1 à 11

Ce projet est cumulatif : il contient le résultat des 11 premiers modules. Le module 12 (déploiement et audit final) reste à faire.

## État de validation
Chaque module a été testé dans un navigateur (Chromium) avec un **faux Supabase**. Rien n'a encore été exécuté sur un vrai projet Supabase :
le SQL des migrations, les policies RLS, les Edge Functions et les services externes (SMS, e-mail, WhatsApp, push) sont **à valider chez vous**.

## Ordre d'exécution des migrations (Supabase > SQL Editor)
`001_schema.sql` → `002_storage.sql` → `003_acompte_variable.sql` → `004_catalogue.sql` → `005_admin.sql` → `006_livraison.sql` → `007_notifications_paiements.sql` → `008_commandes.sql` → `009_comptes.sql` → `010_securite.sql`, puis `seed.sql`.
Chaque fichier peut être relancé sans danger.

## Contenu des modules
| # | Module | Principaux éléments |
|---|---|---|
| 1 | Audit | état des lieux de `pi-shop-v2` face au cahier des charges V3 |
| 2 | Catalogue (SQL) | sous-catégories, marques, boutiques, variantes, photos, avis et notes, vues de la boutique, recommandations (`004`) |
| 3 | Boutique | accueil (nouveautés, promotions, meilleures ventes, recommandations), catalogue filtrable, fiche produit |
| 4 | Vendeur | formulaire produit (photos WebP, variantes), boutiques, stock par variante |
| 5 | Administrateur | statistiques en un appel SQL, catégories, marques, boutiques, avis, commission (`005`) |
| 6 | Livreur | tournée, liens Google Maps, partage de position en direct, revenus (`006`) |
| 7 | Notifications et paiements | temps réel, push / e-mail / WhatsApp (Edge Function `notify`), preuves de paiement (`007`) |
| 8 | Commandes | facture avec QR code, annulation, modification des coordonnées (`008`) |
| 9 | Comptes | connexion et inscription corrigées, photo de profil, panier synchronisé (`009`) |
| 10 | PWA et performance | lecture sans supabase-js, mode hors ligne, miniatures, service worker allégé |
| 11 | Sécurité, accessibilité, SEO | limitation des tentatives, journal d'audit, validation côté base (`010`) ; audit d'accessibilité corrigé ; fiches produit et plan du site côté serveur (`functions/`) |

## À renseigner avant la mise en ligne
- Cloudflare Pages > Settings > Variables : `SUPABASE_URL` et `SUPABASE_ANON_KEY` (valeurs publiques), pour le plan du site et les fiches produit (`functions/`).
- `assets/js/config.js` : `SUPABASE_URL`, `SUPABASE_ANON_KEY`, numéro WhatsApp, mentions légales (RCCM, e-mail), `VAPID_PUBLIC_KEY`.
- `supabase/functions/README.md` : secrets et webhook des notifications.
- `docs/authentification.md` : réglages d'authentification Supabase (e-mail, SMS, Google).
- Ensuite, régénérer les pages : `python3 tools/generate-pages.py https://votre-domaine`.

## Limites connues
- Le partage de position du livreur ne fonctionne que page ouverte.
- Première visite sur 2G : plus de 2 s (visites suivantes : moins de 2 s).
- Les longues listes d'administration ne sont pas encore paginées côté serveur.
- Les commandes et paiements ne sont pas possibles hors ligne.
