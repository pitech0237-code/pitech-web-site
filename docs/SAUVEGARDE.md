# Sauvegarde et restauration

L'offre gratuite ne fournit pas de sauvegarde à télécharger : faites-la vous-même, chaque semaine, depuis un ordinateur avec les outils PostgreSQL.
L'adresse de connexion (`URL_BASE`) se trouve dans le bouton **Connect** du projet (choisissez Session pooler).

    pg_dump "URL_BASE" --schema=public --no-owner -Fc -f public.dump
    pg_dump "URL_BASE" --data-only --table=auth.users --table=auth.identities -f comptes.sql

Les images et preuves de paiement (**Storage**) ne sont pas incluses : téléchargez-les à part.
Ces fichiers contiennent des données personnelles : gardez-les hors de GitHub.

## Restauration
Testez toujours d'abord sur un projet neuf. Une restauration complète (comptes, puis données, puis déclencheurs et stockage)
demande de l'attention : suivez le guide officiel de Supabase sur la sauvegarde et restauration en ligne de commande.
Cette procédure n'a pas été testée sur ce projet.
