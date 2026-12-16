# Guide de sauvegarde

Une sauvegarde qui n'a jamais été restaurée n'est pas une vraie sauvegarde : prévoyez un **essai de restauration** (voir [guide-restauration](guide-restauration.md)).

## Ce qu'il faut sauvegarder
| Élément | Où il se trouve | Comment |
|---|---|---|
| Données de l'application (clients, produits, commandes, paiements…) | base Supabase, schéma `public` | `tools/sauvegarde.sh` |
| Comptes (e-mails, téléphones, mots de passe chiffrés) | base Supabase, schéma `auth` | `tools/sauvegarde.sh` |
| Photos produits, avatars, preuves de paiement | Supabase Storage | `tools/stockage.py` (appelé par `sauvegarde.sh`) |
| Code du site et migrations SQL | GitHub | déjà versionné |
| Secrets (clés, jetons, mot de passe de la base) | Supabase, Cloudflare, vos comptes | **à copier dans un gestionnaire de mots de passe** : aucune sauvegarde ne les contient |
| Réglages Cloudflare (domaine, variables) | Cloudflare | noter les valeurs dans un document privé |

## Fréquence recommandée
- Automatique, **chaque nuit** (voir plus bas).
- Avant chaque migration SQL ou changement important : une sauvegarde manuelle.
- Offre Supabase Pro : les sauvegardes quotidiennes de Supabase s'ajoutent aux vôtres (elles ne contiennent pas les fichiers du Storage).

## Sauvegarde manuelle
Prérequis : `pg_dump` (client PostgreSQL **de version au moins égale** à celle du serveur Supabase) et Python 3.
```bash
export DATABASE_URL='postgresql://postgres.xxxx:MOT_DE_PASSE@aws-0-region.pooler.supabase.com:5432/postgres'   # Supabase > Connect > Session pooler
export SUPABASE_URL='https://xxxx.supabase.co'
export SUPABASE_SERVICE_KEY='eyJ...'                      # clé service_role
./tools/sauvegarde.sh                                     # crée sauvegarde/AAAA-MM-JJ_HHMM/
```
Le dossier contient `donnees_public.sql`, `comptes_auth.sql`, `schema_public.sql` et `fichiers/`.
Utilisez l'adresse **Session pooler** (IPv4) : l'adresse directe de la base est en IPv6 et ne fonctionne pas depuis beaucoup de réseaux.

## Sauvegarde automatique (GitHub Actions)
Le fichier `.github/workflows/sauvegarde.yml` lance la sauvegarde chaque nuit, la chiffre (AES-256) et la garde 30 jours dans l'onglet **Actions** (artefact `sauvegarde-pishop`).
1. Dépôt **privé** obligatoire.
2. Créez les 4 secrets (voir [guide-github](guide-github.md#5-secrets-pour-la-sauvegarde-nocturne-facultatif)).
3. Onglet Actions > Sauvegarde > **Run workflow** pour un premier essai, puis vérifiez qu'un artefact apparaît.
4. Pour lire une sauvegarde : téléchargez l'artefact, puis
   `openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE -in sauvegarde.tar.gz.enc | tar xzf -`

## Règles à respecter
- **Le mot de passe de chiffrement doit être conservé ailleurs** (gestionnaire de mots de passe + copie papier dans un endroit sûr) : s'il est perdu, la sauvegarde est inutilisable.
- Ces fichiers contiennent des données personnelles : stockage chiffré, accès limité, jamais sur GitHub en clair, jamais par WhatsApp ou e-mail.
- Règle 3-2-1 : 3 copies, sur 2 supports différents, dont 1 hors du service (l'artefact GitHub compte pour une seule copie : téléchargez-en une régulièrement sur un disque externe).
- Supprimez les anciennes sauvegardes selon votre politique de conservation des données personnelles.

## Ce qui n'est pas testé
Les scripts de base (`pg_dump` / `psql`) et le workflow GitHub n'ont pas pu être exécutés dans l'environnement de préparation : faites un premier essai complet, sauvegarde **puis restauration sur un projet de test**, avant de dépendre d'eux. Le script des fichiers (`stockage.py`) a été testé avec un faux serveur Storage.
