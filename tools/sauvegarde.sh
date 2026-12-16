#!/usr/bin/env bash
# Sauvegarde complète de Pi-Shop : données de l'application, comptes, et fichiers (photos, avatars, preuves).
#   DATABASE_URL=...  [SUPABASE_URL=... SUPABASE_SERVICE_KEY=...]  ./tools/sauvegarde.sh [dossier]
# Prérequis : pg_dump (client PostgreSQL de version >= celle du serveur Supabase) et python3.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL manquant (Supabase > Connect > Session pooler, adresse URI)}"
D="${1:-sauvegarde/$(date +%Y-%m-%d_%H%M)}"; mkdir -p "$D"
# 1. Données de l'application (à rejouer après avoir recréé les tables avec supabase/schema_seul.sql)
pg_dump "$DATABASE_URL" --data-only --schema=public --no-owner --no-privileges --file "$D/donnees_public.sql"
# 2. Comptes (e-mails, téléphones, mots de passe chiffrés) : données sensibles, à protéger
pg_dump "$DATABASE_URL" --data-only --no-owner --no-privileges --table=auth.users --table=auth.identities --file "$D/comptes_auth.sql"
# 3. Structure actuelle, pour comparaison
pg_dump "$DATABASE_URL" --schema-only --schema=public --no-owner --no-privileges --file "$D/schema_public.sql"
# 4. Fichiers : non inclus dans la base, copiés à part
if [ -n "${SUPABASE_SERVICE_KEY:-}" ] && [ -n "${SUPABASE_URL:-}" ]; then
  python3 "$(dirname "$0")/stockage.py" sauvegarder "$D/fichiers"
else
  echo "Attention : fichiers non sauvegardés (SUPABASE_URL et SUPABASE_SERVICE_KEY absents)."
fi
echo "Sauvegarde terminée : $D"
