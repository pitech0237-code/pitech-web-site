#!/bin/sh
# Exécute les migrations d'une base neuve puis seed.sql. Variables PG* standard ; la base doit être vide.
set -e
cd "$(dirname "$0")/.."
for f in tools/test-supabase-stub.sql supabase/migrations/00[12456789]_*.sql supabase/migrations/010_*.sql supabase/migrations/011_*.sql supabase/migrations/012_*.sql supabase/seed.sql; do
  echo "== $f"; psql -q -v ON_ERROR_STOP=1 -f "$f"
done
