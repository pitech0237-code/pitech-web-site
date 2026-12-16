# Guide Supabase

Durée : environ 30 minutes. Vous aurez besoin d'un ordinateur pour la partie SQL (c'est possible sur téléphone, mais moins confortable).

## 1. Créer le projet
1. Créez un compte sur supabase.com, puis **New project**.
2. Choisissez une région proche de vos clients, et un **mot de passe de base de données** solide : notez-le dans un gestionnaire de mots de passe (il sert aux sauvegardes).
3. **Pour la production, prévoyez l'offre payante (Pro)** : l'offre gratuite met le projet en pause après une semaine sans activité et n'inclut pas de sauvegardes automatiques.

## 2. Récupérer l'adresse et la clé publique
*Project Settings > API* : copiez **Project URL** et la clé **anon public**. Ce sont les deux valeurs à mettre dans `assets/js/config.js` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`).
La clé **service_role** donne tous les droits : ne la mettez jamais dans le site ni sur GitHub.

## 3. Créer les tables et les règles
*SQL Editor > New query*, puis collez et exécutez :
- **Première installation** : le contenu de `supabase/install_complet.sql` (tout en un, avec les catégories, zones et créneaux de départ). Si l'éditeur est lent, exécutez plutôt les fichiers de `supabase/migrations/` un par un, dans l'ordre (001 à 011), puis `supabase/seed.sql`.
- Un message « Success » doit apparaître. Si une erreur s'affiche, **arrêtez-vous**, notez le texte et le nom du fichier : ne continuez pas avec les suivants.

Contrôle : dans *Table Editor*, vous devez voir une trentaine de tables (profils, produits, commandes, paiements…), chacune avec la mention « RLS enabled ». Dans *Storage*, trois buckets : `produits`, `avatars` (publics) et `preuves` (privé).

## 4. Authentification
Suivez [authentification.md](authentification.md) : adresse du site, modèles d'e-mail avec le code `{{ .Token }}`, fournisseur SMS (et Twilio pour WhatsApp), Google si vous l'utilisez.

## 5. Premier administrateur
Inscrivez-vous sur le site (compte client), puis dans SQL Editor (en remplaçant l'e-mail) :
```sql
update public.profils set role = 'admin', statut = 'actif' where email = 'votre@email.com';
insert into public.administrateurs (id) select id from public.profils where email = 'votre@email.com' on conflict do nothing;
```
Déconnectez-vous puis reconnectez-vous : l'espace administrateur apparaît. Les vendeurs et livreurs qui s'inscrivent doivent ensuite être validés depuis *Admin > Vendeurs / Livreurs*.

## 6. Données de départ à adapter
Depuis l'espace administrateur : **Zones et frais de livraison**, **Créneaux**, **Catégories**, **Marques**, et la **commission** (*Paramètres*). Les valeurs de `seed.sql` sont des exemples pour Yaoundé.

## 7. Notifications (facultatif au début)
Push, e-mail et WhatsApp : [supabase/functions/README.md](../supabase/functions/README.md). Sans cela, les notifications restent visibles dans l'application.

## 8. Temps réel
*Database > Publications* : la publication `supabase_realtime` doit contenir `notifications` et `positions_livreurs` (les migrations 006 et 007 les ajoutent).

## 9. Après chaque nouvelle migration
Exécutez le nouveau fichier dans SQL Editor, puis `python3 tools/build-install.py` pour régénérer les fichiers d'installation, et envoyez le tout sur GitHub.
