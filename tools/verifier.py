#!/usr/bin/env python3
"""Contrôles statiques du projet (aucune dépendance) : imports JS, code mort, TODO, liens, précache, assets, et cohérence du SQL.
Usage : python3 tools/verifier.py        (code de sortie 1 si un contrôle échoue ; lancé automatiquement par GitHub Actions)"""
import glob, json, os, re, sys

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
erreurs = []

def lire(f): return open(f, encoding='utf-8').read()
def controle(nom, problemes):
    print(f"{'OK    ' if not problemes else 'ECHEC '}{nom}" + (f" : {problemes[:6]}" if problemes else ''))
    erreurs.extend(problemes)

# ---------- JavaScript ----------
js = glob.glob('assets/js/**/*.js', recursive=True) + glob.glob('functions/**/*.js', recursive=True) + ['sw.js']
src = {f: lire(f) for f in js}
def exports(t):
    ex = set(re.findall(r'export (?:async )?(?:function\*? |const |let |class )([A-Za-z0-9_$]+)', t))
    for m in re.finditer(r'export \{([^}]*)\}', t): ex |= {x.strip().split(' as ')[-1] for x in m.group(1).split(',') if x.strip()}
    return ex

bad = []
for f, t in src.items():
    for m in re.finditer(r"import\s+(?:\{([^}]*)\}|(\w+))\s+from\s+'(\.[^']+)'", t):
        names, _, path = m.groups(); cible = os.path.normpath(os.path.join(os.path.dirname(f), path))
        if not os.path.exists(cible): bad.append(f'{f}: fichier absent {path}'); continue
        if names:
            ex = exports(lire(cible))
            bad += [f'{f}: {n} non exporté par {path}' for n in [x.strip().split(' as ')[0] for x in names.split(',') if x.strip()] if n not in ex]
    bad += [f'{f}: import dynamique absent {m.group(1)}' for m in re.finditer(r"import\('(\.[^']+)'\)", t) if not os.path.exists(os.path.normpath(os.path.join(os.path.dirname(f), m.group(1))))]
controle('Imports JavaScript résolus', bad)

tout = '\n'.join(src.values()) + '\n'.join(lire(f) for f in glob.glob('*.html') + glob.glob('*/*.html'))
mort = [f'{f}:{n}' for f, t in src.items() if not f.startswith('functions/') and f != 'sw.js' and not f.endswith('main.js')
        for n in exports(t) if n not in ('pages', '$', '$$') and len(re.findall(r'(?<![\w$])' + re.escape(n) + r'(?![\w$])', tout)) <= 1]
controle('Aucun export inutilisé (code mort)', mort)
controle('Aucun TODO / console.log / debugger', [f'{f}:{i + 1}' for f, t in src.items() for i, l in enumerate(t.split('\n')) if re.search(r'\b(TODO|FIXME|XXX|HACK)\b|console\.(log|debug)|debugger', l)])

# ---------- HTML, service worker, manifest ----------
casses = set()
for f in glob.glob('**/*.html', recursive=True):
    for m in re.finditer(r'(?:href|src)="([^"#?:]+?)(?:[?#][^"]*)?"', lire(f)):
        u = m.group(1)
        if u.startswith(('http', '//', 'data:', 'mailto', 'tel', '/')): continue
        p = os.path.normpath(os.path.join(os.path.dirname(f), u))
        if not os.path.exists(p) and not os.path.exists(p + '.html'): casses.add(f'{f} -> {u}')
controle('Liens et fichiers des pages HTML', sorted(casses))
sw = lire('sw.js'); pre = re.findall(r"'((?:assets|offline|manifest)[^']*)'", re.search(r'const PRE = \[(.*?)\];', sw, re.S).group(1))
mf = json.load(open('manifest.json', encoding='utf-8'))
controle('Précache du service worker et icônes du manifest', [p for p in pre + [i['src'] for i in mf['icons']] if not os.path.exists(p)])
refs = tout + lire('manifest.json') + lire('tools/generate-pages.py') + lire('assets/css/main.css')
controle('Aucun fichier d’assets inutilisé', [f for f in glob.glob('assets/**/*.*', recursive=True) if not f.endswith(('.js', '.css')) and os.path.basename(f) not in refs])

# ---------- SQL ----------
fichiers = sorted(glob.glob('supabase/migrations/*.sql')); sql = {f: lire(f) for f in fichiers}; tous = '\n'.join(sql.values())
tables = set(re.findall(r'create table (?:if not exists )?public\.([a-z_]+)', tous))
vues = set(re.findall(r'create (?:or replace )?view public\.([a-z_]+)', tous))
fonctions = set(re.findall(r'create (?:or replace )?function public\.([a-z_]+)', tous))
suites = set(re.findall(r'create sequence (?:if not exists )?public\.([a-z_]+)', tous))
controle('SQL : blocs $$ équilibrés', [f for f, t in sql.items() if t.count('$$') % 2])
controle('SQL : références public.* définies', sorted(r for r in set(re.findall(r'public\.([a-z_]+)', tous)) if r not in tables | vues | fonctions | suites))
premier = {}
for f in fichiers:
    for a, b in re.findall(r'create (?:or replace )?(?:function|view) public\.([a-z_]+)|create table (?:if not exists )?public\.([a-z_]+)', sql[f]):
        premier.setdefault(a or b, f)
controle('SQL : ordre des dépendances entre migrations', sorted({f'{os.path.basename(f)} utilise {n} défini dans {os.path.basename(premier[n])}'
         for f in fichiers for n in set(re.findall(r'public\.([a-z_]+)', sql[f])) if n in premier and premier[n] > f}))
rls = set(re.findall(r'alter table public\.([a-z_]+) enable row level security', tous))
for liste in re.findall(r"foreach t in array array\[([^\]]+)\]", tous): rls |= set(re.findall(r"'([a-z_]+)'", liste))
controle('SQL : toutes les tables ont la sécurité par ligne (RLS)', sorted(tables - rls))
controle('SQL : fonctions « security definer » avec search_path fixé', sorted({n for n, a, h in re.findall(r'create or replace function public\.([a-z_]+)\(([^)]*)\)([^$]*?)\$\$', tous) if 'security definer' in h and 'search_path' not in h}))

print('\nRésultat :', 'tout est conforme' if not erreurs else f'{len(erreurs)} problème(s)')
sys.exit(1 if erreurs else 0)
