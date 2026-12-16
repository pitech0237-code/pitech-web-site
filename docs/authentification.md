# Authentification : réglages Supabase à faire une fois

L'application utilise l'authentification de Supabase. Voici ce qu'il faut régler dans le tableau de bord (Authentication) pour que chaque parcours fonctionne.

## 1. Adresse du site
Authentication > URL Configuration : mettez l'adresse publique (ex. `https://pi-shop.pages.dev`) dans **Site URL**, et ajoutez-la avec `/connexion.html` dans **Redirect URLs** (retour de Google).

## 2. E-mail : code de confirmation
Authentication > Email Templates : dans les modèles **Confirm signup** et **Magic Link**, affichez le code avec `{{ .Token }}`
(exemple : « Votre code Pi-Shop : {{ .Token }} »). L'application demande ce code à 6 chiffres, pas un lien.
Pour la production, configurez votre propre serveur d'envoi (Authentication > SMTP Settings) : le service par défaut est limité à quelques e-mails par heure.

## 3. Téléphone : SMS et WhatsApp
Authentication > Providers > Phone : activez-le et choisissez un fournisseur (Twilio, MessageBird, Vonage ou TextLocal).
Le code par **WhatsApp** n'est disponible qu'avec Twilio (canal WhatsApp activé chez Twilio). Activez « Confirm phone » pour que l'inscription par téléphone exige le code.

## 4. Google (facultatif)
Authentication > Providers > Google : renseignez l'identifiant et le secret créés dans Google Cloud Console. Si vous ne l'utilisez pas, mettez `GOOGLE_LOGIN: false` dans `assets/js/config.js`.

## 5. Mots de passe
Authentication > Policies : longueur minimale 8 et « Letters and digits » (l'application impose la même règle).

## 6. Comptes vendeur et livreur
Ils sont créés « en attente » et ne peuvent rien faire tant qu'un administrateur ne les a pas validés (Administration > Utilisateurs).
Le premier administrateur se crée à la main : après une inscription normale, dans SQL Editor :
`update public.profils set role = 'admin', statut = 'actif' where email = 'votre@email.com';`
