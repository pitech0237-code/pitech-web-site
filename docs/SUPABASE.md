# Supabase

## Base
Au moment de créer le projet, cochez **Grant API access to new tables automatically** (obligatoire : les migrations ne donnent pas ces accès).
Dans **SQL Editor**, exécutez un fichier à la fois : `001`, `002`, `004`, `005`, `006`, `007`, `008`, `009`, `010`, `seed.sql`, puis `011`.
`003` sert uniquement à mettre à niveau une ancienne base.

## E-mails
1. **Authentication > Emails > SMTP Settings** : configurez un SMTP (Brevo : `smtp-relay.brevo.com`, port 587).
2. Modèles **Confirm sign up** et **Magic link or OTP** : ils doivent contenir `{{ .Token }}`.
3. **URL Configuration** : Site URL = adresse du site ; Redirect URLs = la même suivie de `/connexion.html`.

## Premier administrateur
Inscrivez-vous sur le site, puis :

    update public.profils set role='admin', statut='actif' where email='votre@email.com';
    insert into public.administrateurs (id) select id from public.profils where email='votre@email.com' on conflict do nothing;

## Google (facultatif)
Configurez **Providers > Google**, puis `GOOGLE_LOGIN: true` dans `assets/js/config.js`.
