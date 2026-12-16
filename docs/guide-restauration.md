# Guide de restauration

À lire **avant** d'en avoir besoin, et à répéter une fois sur un projet de test.

## Quel cas ?
| Situation | Solution |
|---|---|
| Une mise en ligne a cassé le site | **A.** revenir au déploiement précédent |
| Une donnée a été supprimée ou modifiée par erreur | **B.** récupérer la donnée dans une sauvegarde |
| Le projet Supabase est perdu ou corrompu | **C.** restauration complète dans un projet neuf |

## A. Revenir au déploiement précédent (2 minutes)
Cloudflare Pages > votre projet > **Deployments** > un déploiement qui fonctionnait > **Rollback to this deployment**. Aucune donnée n'est touchée.

## B. Récupérer une donnée précise
1. Préparez un projet Supabase **de test** (jamais le projet réel) et restaurez-y la sauvegarde (cas C).
2. Dans le projet de test, retrouvez les lignes concernées (SQL Editor ou Table Editor).
3. Recopiez-les dans le projet réel avec une requête `insert` / `update` ciblée, après en avoir fait une sauvegarde.
Avec l'offre Supabase Pro, la restauration « à un instant précis » (*Database > Backups*) remplace cette méthode pour la base (pas pour les fichiers).

## C. Restauration complète dans un projet neuf
Prérequis : un dossier de sauvegarde (`donnees_public.sql`, `comptes_auth.sql`, `fichiers/`), `psql`, Python 3.

1. **Nouveau projet** Supabase (nouvelle adresse, nouvelles clés).
2. **Tables et règles** : SQL Editor > exécutez `supabase/schema_seul.sql` (**sans** les données de départ : la sauvegarde les contient déjà).
3. **Données** :
   ```bash
   export DATABASE_URL='...Session pooler du NOUVEAU projet...'
   export SUPABASE_URL='https://nouveau.supabase.co'
   export SUPABASE_SERVICE_KEY='...clé service_role du NOUVEAU projet...'
   ./tools/restauration.sh sauvegarde/AAAA-MM-JJ_HHMM
   ```
   Le script restaure d'abord les comptes, puis les données, puis les fichiers, en suspendant les déclencheurs (journal, limites, stock) pour que tout soit recopié tel quel.
4. **Réglages à refaire** (ils ne sont pas dans la base) :
   - Authentication : modèles d'e-mail, fournisseurs (SMS, Google), URL du site et de redirection ([authentification.md](authentification.md)),
   - Edge Function `notify` : secrets, déploiement et Database Webhook ([supabase/functions/README.md](../supabase/functions/README.md)),
   - `assets/js/config.js` : nouvelles `SUPABASE_URL` et `SUPABASE_ANON_KEY` ; puis `python3 tools/generate-pages.py https://votre-domaine` et envoi sur GitHub,
   - Cloudflare Pages : variables `SUPABASE_URL` et `SUPABASE_ANON_KEY`, puis nouveau déploiement.
5. **Contrôles** (cochez chaque ligne) :
   - [ ] connexion avec un compte existant (e-mail + mot de passe ou code),
   - [ ] nombre de clients, produits, commandes identique à avant (comparez avec l'ancien tableau de bord ou `schema_public.sql`),
   - [ ] photos des produits visibles, un reçu et une preuve de paiement consultables par l'administrateur,
   - [ ] une commande de test passe du début à la fin ([recette.md](recette.md)),
   - [ ] le prochain numéro de commande ne réutilise pas un ancien numéro,
   - [ ] une notification arrive (push, e-mail, WhatsApp selon ce que vous utilisez).

## Si la restauration échoue
- `psql` s'arrête à la première erreur (`ON_ERROR_STOP`) et annule tout : le projet neuf reste vide, vous pouvez corriger et relancer.
- « role does not exist » ou « must be owner » sur `auth.users` : le projet de destination n'est pas assez récent ou les droits manquent ; contactez le support Supabase en mentionnant l'import de `auth.users`.
- Version de `pg_dump` trop ancienne : installez un client PostgreSQL de version égale ou supérieure à celle du serveur.

## Ce qui n'est pas testé
Comme pour la sauvegarde, `psql` et `pg_dump` n'ont pas été exécutés dans l'environnement de préparation. **Faites ce parcours une fois sur un projet de test** avant la mise en production.
