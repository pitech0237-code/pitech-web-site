# Guide GitHub

GitHub garde le code, l'historique des modifications, et déclenche le déploiement sur Cloudflare.

## 1. Créer un dépôt **privé**
1. Compte sur github.com > **New repository**.
2. Nom : `pi-shop`. **Visibilité : Private.** Ne cochez pas « Add a README » (le projet en contient déjà un).
Un dépôt privé protège votre code et vos réglages ; les sauvegardes automatiques (voir [guide-sauvegarde](guide-sauvegarde.md)) l'exigent.

## 2. Envoyer le code
**Depuis un ordinateur avec Git** (recommandé) : dans le dossier du projet,
```bash
git init
git add .
git commit -m "Pi-Shop V3"
git branch -M main
git remote add origin https://github.com/VOTRE-COMPTE/pi-shop.git
git push -u origin main
```
**Sans Git** : sur la page du dépôt, *Add file > Upload files*, puis glissez le **contenu** du dossier (pas le dossier lui-même) depuis un ordinateur. Le navigateur d'un téléphone ne sait pas envoyer des dossiers entiers : utilisez un ordinateur, ou l'éditeur en ligne (touche `.` sur la page du dépôt).

Le fichier `.gitignore` empêche d'envoyer par erreur les fichiers `.env`, les sauvegardes et les fichiers chiffrés.

## 3. Ce qu'il ne faut JAMAIS envoyer sur GitHub
- la clé **service_role** de Supabase,
- le mot de passe de la base,
- les sauvegardes,
- les clés privées des notifications (`VAPID_PRIVATE_KEY`), les jetons Resend / Wassenger.

La clé **anon** et l'adresse du projet dans `config.js` sont publiques par conception : la sécurité vient des règles RLS de la base.

## 4. Les vérifications automatiques
À chaque envoi, GitHub Actions (onglet **Actions**) exécute `.github/workflows/verification.yml` : syntaxe du JavaScript, contrôles du projet (`tools/verifier.py`), installation SQL à jour. Une croix rouge = un problème à corriger avant de continuer ; cliquez dessus pour lire le message.

## 5. Secrets pour la sauvegarde nocturne (facultatif)
*Settings > Secrets and variables > Actions > New repository secret* : `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `BACKUP_PASSPHRASE`. Détails : [guide-sauvegarde](guide-sauvegarde.md).

## 6. Bonnes habitudes
- Un changement = un envoi (« commit ») avec un message clair.
- Protégez la branche `main` (*Settings > Branches*) pour exiger que les vérifications passent.
- Si un secret a été envoyé par erreur : **changez-le tout de suite** chez Supabase / le fournisseur (le supprimer de GitHub ne suffit pas, l'historique le conserve).
