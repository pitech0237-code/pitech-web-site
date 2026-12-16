#!/usr/bin/env python3
"""Sauvegarde et restauration des fichiers de Supabase Storage (photos des produits, avatars, preuves de paiement).
La sauvegarde de la base ne contient PAS les fichiers : ce script les copie dans un dossier local, et les renvoie en cas de besoin.

    export SUPABASE_URL=https://xxxx.supabase.co
    export SUPABASE_SERVICE_KEY=...          # clé « service_role » (Project Settings > API) : à ne jamais publier
    python3 tools/stockage.py sauvegarder ./sauvegarde/fichiers
    python3 tools/stockage.py restaurer   ./sauvegarde/fichiers
"""
import json, mimetypes, os, sys, urllib.error, urllib.parse, urllib.request

BUCKETS = ['produits', 'avatars', 'preuves']
URL = os.environ.get('SUPABASE_URL', '').rstrip('/')
CLE = os.environ.get('SUPABASE_SERVICE_KEY', '')

def appel(chemin, methode='GET', corps=None, entetes=None):
    req = urllib.request.Request(f'{URL}/storage/v1/{chemin}', data=corps, method=methode, headers={'apikey': CLE, 'Authorization': f'Bearer {CLE}', **(entetes or {})})
    try:
        with urllib.request.urlopen(req, timeout=60) as r: return r.read()
    except urllib.error.HTTPError as e: raise SystemExit(f'Erreur {e.code} sur {chemin} : {e.read().decode(errors="replace")[:200]}')

def lister(bucket, prefixe=''):
    """Chemins de tous les fichiers du bucket (descend dans les dossiers)."""
    fichiers, offset = [], 0
    while True:
        corps = json.dumps({'prefix': prefixe, 'limit': 100, 'offset': offset, 'sortBy': {'column': 'name', 'order': 'asc'}}).encode()
        page = json.loads(appel(f'object/list/{bucket}', 'POST', corps, {'Content-Type': 'application/json'}))
        for x in page:
            chemin = f'{prefixe}{x["name"]}'
            if x.get('id') is None: fichiers += lister(bucket, chemin + '/')      # dossier
            else: fichiers.append(chemin)
        if len(page) < 100: return fichiers
        offset += 100

def sauvegarder(dossier):
    total = 0
    for b in BUCKETS:
        for chemin in lister(b):
            cible = os.path.join(dossier, b, *chemin.split('/')); os.makedirs(os.path.dirname(cible), exist_ok=True)
            with open(cible, 'wb') as f: f.write(appel(f'object/{b}/{urllib.parse.quote(chemin)}'))
            total += 1
    print(f'{total} fichier(s) sauvegardé(s) dans {dossier}')

def restaurer(dossier):
    total = 0
    for b in BUCKETS:
        base = os.path.join(dossier, b)
        for racine, _, noms in os.walk(base):
            for nom in noms:
                p = os.path.join(racine, nom); chemin = os.path.relpath(p, base).replace(os.sep, '/')
                with open(p, 'rb') as f: corps = f.read()
                appel(f'object/{b}/{urllib.parse.quote(chemin)}', 'POST', corps, {'Content-Type': mimetypes.guess_type(nom)[0] or 'application/octet-stream', 'x-upsert': 'true'})
                total += 1
    print(f'{total} fichier(s) restauré(s) depuis {dossier}')

if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('sauvegarder', 'restaurer') or not URL or not CLE:
        raise SystemExit(__doc__)
    (sauvegarder if sys.argv[1] == 'sauvegarder' else restaurer)(sys.argv[2])
