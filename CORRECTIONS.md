# Journal des corrections (audit Pi-Shop V2)

## Demande métier
- Paiement « 50 % / 50 % » supprimé partout (accueil, panier, FAQ, À propos, conditions, reçus, WhatsApp, admin, SQL) : acompte **10 à 50 %** choisi par le client, contrôlé côté serveur (`taux_acompte`).

## HTML / SEO / accessibilité
- Les 69 pages avaient un `<body>` vide rempli par JavaScript : chaque page contient maintenant `header`, `nav`, `main`, `footer`, `meta description`, `robots`, canonical, Open Graph, Twitter Cards, favicon (SVG, PNG, ICO), apple-touch-icon, `theme-color` clair/sombre, `modulepreload`.
- Fiche produit : titre, description, canonical, Open Graph et JSON-LD `Product` dynamiques ; JSON-LD `WebSite`/`Organization` sur l'accueil.
- `sitemap.xml`, `robots.txt`, image `og-image.png`, lien « Aller au contenu », focus visible, `aria-current`, zones `aria-live`, contrastes corrigés (boutons en thème sombre, bouton WhatsApp).
- Chemins relatifs conservés (profondeur calculée par page) pour fonctionner en sous-dossier et en local ; seule la page 404 (servie à n'importe quelle profondeur) utilise des chemins absolus. La surbrillance du menu comparait des URL avec `.html` alors que Cloudflare Pages sert `/page` : corrigé.

## JavaScript
- Client Supabase créé en double lors des requêtes simultanées (avertissement « Multiple GoTrueClient ») → promesse partagée ; version `supabase-js` figée.
- `readForm` : champs facultatifs vides enregistrés à `0` (latitude/longitude 0,0 ; prix promo) → `null` ; entiers arrondis (colonnes `integer`) ; lecture via `form.elements`.
- Catégorie vide et image vide envoyées en `''` (violation de clé étrangère) → `null`.
- Quantité 0 possible sur un article en rupture ; quantité validée 1–99 côté client et serveur.
- Graphiques : dates en UTC (décalage d'un jour la nuit) → jour local ; info-bulle « FCFA » sur des nombres de commandes.
- Redirection `?next=` : refus de `/\`.
- Dialogues vides qui s'accumulaient ; `onclick="print()"` inline supprimés (compatibles CSP) ; liens `tel:` au format international.
- Connexion Google ajoutée (clients) ; retour OAuth géré ; session déjà ouverte redirigée.

## PWA
- Repli hors ligne renvoyait `index.html` avec des chemins relatifs cassés → vraie page `offline.html`.
- Réponses d'erreur (404/500) mises en cache → seules les réponses valides le sont ; ressources en « cache puis mise à jour » (plus de JS périmé 7 jours).
- Mise à jour : bannière « Actualiser » ; installation : bouton dans l'en-tête ; bannière hors connexion.
- Manifest : `id`, `start_url` absolue, icône `maskable` séparée, raccourcis ; vraies icônes 192/512/maskable/180/32.
- Notifications : pastille de non lues, notifications du navigateur, gestionnaires `push` / `notificationclick` prêts.

## Supabase / SQL
- `vendeurs`, `clients`, `livreurs` : `for all` permettait à un utilisateur d'insérer sa propre ligne (solde arbitraire) → lecture/mise à jour seulement.
- `messages` : `a_id` imposé à `null`, texte limité à 2000 caractères.
- Fonctions de trigger retirées de l'API publique ; index ajoutés ; stockage : limite 1 Mo et types d'images ; scripts relançables ; `seed.sql` sans doublons.
- Nom du profil Google (`full_name`) repris à l'inscription.

## Sécurité / déploiement
- `_headers` : CSP stricte, HSTS, Permissions-Policy, cache adapté ; `_redirects` ; `.gitignore` ; workflow GitHub de contrôle.
- Admin > Paiements : seul l'acompte se valide à la main (le solde est encaissé automatiquement à la livraison, il pouvait être marqué payé avant).

## Mode démo supprimé
- Moteur localStorage, données de test, comptes démo, code `123456` et mentions « mode démo » retirés. Supabase est obligatoire ; sans configuration, un message d'alerte s'affiche en haut des pages.

## Passage en distribution (vérification du mode démo)
- **Bug bloquant corrigé** : `auth.js` appelait encore `demo()` (fonction supprimée) → les pages de connexion, d'inscription et de mot de passe oublié affichaient « demo is not defined ». Aucun utilisateur ne pouvait se connecter.
- Mode démo : plus aucune trace dans le code (moteur, comptes, code `123456`, mentions). Les anciennes données de démo restées dans le navigateur de visiteurs (`pishop_db`, `pishop_uid`) sont effacées au chargement.
- Inscription : si la confirmation d'e-mail est désactivée dans Supabase, la session est déjà ouverte → connexion directe (plus d'étape « code » inutile).
- Service worker : version de cache incrémentée pour que les visiteurs reçoivent la correction.
- Vérifié dans un navigateur avec un Supabase simulé : 73 pages sans erreur (publiques + espaces client, vendeur, livreur, admin).
