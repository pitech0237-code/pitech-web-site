# Pi-Shop V3

Boutique en ligne mobile (HTML, CSS, JavaScript sans build), Supabase, PWA, Cloudflare Pages.
Espaces : client, vendeur, livreur, administrateur.

## Installation (dans cet ordre)
1. [Supabase : base, e-mails, administrateur](docs/SUPABASE.md)
2. [GitHub et Cloudflare Pages](docs/DEPLOIEMENT.md)
3. [Sauvegarde et restauration](docs/SAUVEGARDE.md)

## Règles métier
- Acompte de 10 à 50 % choisi par le client, solde à la livraison (`config.js` et SQL à garder identiques).
- 6 commandes maximum par créneau. Prix, stock et acompte recalculés par la base.
- Les clients paient directement le vendeur ; une commande par boutique ; aucune commission prélevée (migration 011).

## Sécurité
RLS sur les tables, limitation des tentatives de suivi et de commande, journal d'audit (migration 010).
La clé `publishable`/`anon` est publique. La clé `secret`/`service_role` ne doit jamais être dans ce dépôt.

## Limites connues
- Paiement Mobile Money validé à la main par l'administrateur.
- Push, e-mail et WhatsApp de notification : facultatifs, voir `supabase/functions/README.md`.
- La bibliothèque Supabase est chargée depuis jsDelivr, sans contrôle d'intégrité.
- 10 commandes par jour et par téléphone : un tiers peut épuiser ce quota pour un numéro qu'il connaît.
- Écrans panier, paiement et facture : pas encore audités pour l'accessibilité.
- Textes légaux : modèles à faire relire.
