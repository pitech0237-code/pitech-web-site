#!/usr/bin/env python3
"""Assemble les migrations dans l'ordre en un seul fichier à coller dans Supabase > SQL Editor :
  supabase/install_complet.sql : première installation (avec les données de départ de seed.sql)
  supabase/schema_seul.sql     : sans seed.sql, pour restaurer une sauvegarde dans un projet neuf
Les migrations restent la référence ; relancer ce script après chaque nouvelle migration."""
import glob, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
def assembler(fichiers, titre, sortie):
    parts = [f'-- Pi-Shop V3 · {titre} (fichier généré par tools/build-install.py : ne pas modifier à la main)\n']
    for f in fichiers: parts.append(f'\n\n/* ============================== {os.path.basename(f)} ============================== */\n' + open(f, encoding='utf-8').read())
    open(sortie, 'w', encoding='utf-8').write(''.join(parts)); print(f'{sortie} : {len(fichiers)} fichiers, {os.path.getsize(sortie) // 1024} Ko')

migrations = sorted(glob.glob('supabase/migrations/*.sql'))
assembler(migrations + ['supabase/seed.sql'], 'installation complète (tables, règles, données de départ)', 'supabase/install_complet.sql')
assembler(migrations, 'schéma seul, sans données de départ (restauration d\'une sauvegarde)', 'supabase/schema_seul.sql')
