# Edge Function `notify`

Envoie chaque notification Pi-Shop par **push navigateur**, **e-mail** et **WhatsApp**, selon les préférences de l'utilisateur
(table `preferences`). Chaque canal est ignoré s'il n'est pas configuré : la notification reste toujours visible dans l'application.

## 1. Secrets

Copiez `.env.example` en `.env`, remplissez-le, puis envoyez-le à Supabase :

    supabase secrets set --env-file supabase/functions/.env

| Secret | Rôle |
|---|---|
| `SITE_URL` | adresse publique du site (ex. https://pi-shop.pages.dev) |
| `WEBHOOK_SECRET` | mot de passe partagé avec le webhook (invente-le : 32 caractères au hasard) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | clés du push ; générez-les avec `npx web-push generate-vapid-keys` |
| `RESEND_API_KEY`, `MAIL_FROM` | e-mail via Resend (expéditeur sur un domaine vérifié) |
| `WASSENGER_TOKEN` | WhatsApp via Wassenger (numéro déjà connecté dans Wassenger) |

`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement par Supabase.

## 2. Déploiement

    supabase functions deploy notify --no-verify-jwt

## 3. Webhook

Supabase > Database > Webhooks > Create :
table `public.notifications`, événement **Insert**, type **Supabase Edge Functions**, fonction `notify`,
en-tête HTTP `x-webhook-secret` = la valeur de `WEBHOOK_SECRET`.

## 4. Push dans l'application

Mettez la clé **publique** dans `assets/js/config.js` (`VAPID_PUBLIC_KEY`). Sans elle, l'option « push » reste désactivée.
