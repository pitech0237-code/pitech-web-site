#!/usr/bin/env bash
# Restaure une sauvegarde dans un projet Supabase NEUF dont les tables viennent d'être créées avec supabase/schema_seul.sql.
#   DATABASE_URL=...  [SUPABASE_URL=... SUPABASE_SERVICE_KEY=...]  ./tools/restauration.sh dossier_de_sauvegarde
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL manquant}"
D="${1:?Indiquez le dossier de sauvegarde}"
[ -f "$D/donnees_public.sql" ] && [ -f "$D/comptes_auth.sql" ] || { echo "Dossier invalide : donnees_public.sql ou comptes_auth.sql absent"; exit 1; }
read -r -p "Restaurer « $D » dans la base indiquée ? Les tables doivent être vides. (oui/non) " r; [ "$r" = "oui" ] || { echo "Annulé."; exit 1; }
# Les triggers (journal, limites, stock, horodatage…) sont suspendus pendant l'import pour que les données soient recopiées telles quelles.
export PGOPTIONS='-c session_replication_role=replica'
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "$D/comptes_auth.sql"      # d'abord les comptes : les profils en dépendent
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "$D/donnees_public.sql"
if [ -d "$D/fichiers" ] && [ -n "${SUPABASE_SERVICE_KEY:-}" ] && [ -n "${SUPABASE_URL:-}" ]; then
  python3 "$(dirname "$0")/stockage.py" restaurer "$D/fichiers"
else
  echo "Fichiers non restaurés : renseignez SUPABASE_URL et SUPABASE_SERVICE_KEY (projet de destination)."
fi
echo "Restauration terminée. Suivez maintenant la liste de contrôle de docs/guide-restauration.md."
