# Recette : tests à faire sur votre projet

Ces tests valident le site **avec votre vrai projet Supabase**, ce que la préparation n'a pas pu faire. Faites-les sur un projet de **test** (puis refaites les essentiels en production). Cochez chaque ligne ; arrêtez-vous au premier échec et corrigez.

**Préparation** : migrations exécutées, `config.js` rempli, site déployé, 4 comptes de test : client, vendeur, livreur, administrateur (voir [guide-supabase](guide-supabase.md)). Deux appareils (ou deux navigateurs) pour les tests marqués ⇄.

## A. Installation
| # | Étapes | Résultat attendu |
|---|---|---|
| A1 | Table Editor | une trentaine de tables, toutes « RLS enabled » ; 3 buckets Storage (`produits`, `avatars`, `preuves`) |
| A2 | Inscription client avec une adresse e-mail | e-mail reçu avec un code à 6 chiffres ; le code valide le compte |
| A3 | Connexion par code (téléphone, puis WhatsApp si configuré) | code reçu et connexion réussie |
| A4 | « Mot de passe oublié » | code reçu, nouveau mot de passe accepté (8 caractères, lettres et chiffres) |
| A5 | Inscription vendeur | compte « en attente » : aucune action possible ; après validation par l'admin, accès à l'espace |
| A6 | Se connecter en administrateur | menu administrateur visible |

## B. Vendeur
| # | Étapes | Résultat attendu |
|---|---|---|
| B1 | Ajouter un produit avec 2 photos et 2 variantes (couleur + taille) | produit enregistré ; sa boutique a été créée ; les photos apparaissent |
| B2 | Stock > modifier le stock d'une variante | mis à jour ; le stock total du produit change |
| B3 | Prix promo supérieur au prix | refusé avec un message |

## C. Boutique et commande
| # | Étapes | Résultat attendu |
|---|---|---|
| C1 | Accueil | nouveautés visibles ; promotions et meilleures ventes apparaissent en descendant |
| C2 | Catalogue : recherche, catégorie, marque, prix max, « en stock » | résultats cohérents ; « Voir plus » après 24 produits |
| C3 | Fiche produit : choisir couleur + taille | prix et disponibilité mis à jour ; variante en rupture : bouton bloqué |
| C4 ⇄ | Connecté en client : ajouter au panier sur l'appareil 1, ouvrir l'appareil 2 | le panier est identique |
| C5 | Commander (invité) : zone, créneau, acompte 30 % | numéro de commande ; total, acompte et solde corrects ; message WhatsApp complet |
| C6 | Remplir un créneau avec 6 commandes, tenter une 7e | la 7e est refusée (« créneau complet ») |
| C7 | Suivi avec numéro + téléphone corrects, puis 31 essais avec un mauvais téléphone | suivi affiché ; après ~30 échecs : message « Trop de tentatives » |
| C8 | Commande « en attente » : modifier l'adresse, puis l'annuler | modifications prises en compte ; annulation : stock du produit (et de la variante) restitué |
| C9 | Client : envoyer une preuve de paiement ; admin : la consulter et valider | commande « confirmée », notification reçue, reçu disponible |
| C10 | Facture d'une commande | affichée et imprimable ; le QR code, scanné avec un téléphone, ouvre le suivi |

## D. Livraison
| # | Étapes | Résultat attendu |
|---|---|---|
| D1 | Admin : assigner un livreur ; livreur : « Je pars » (autoriser la localisation) | commande « en livraison » |
| D2 ⇄ | Client connecté : ouvrir la commande pendant la livraison | « Votre livreur est en route » avec distance estimée, mise à jour en direct |
| D3 | Livreur : « Livrée – solde encaissé » | paiement du solde « payé » ; solde du vendeur crédité (commission déduite) ; la position du livreur disparaît |
| D4 | Livreur : liens Google Maps (tournée, itinéraire) | Google Maps s'ouvre avec les bons arrêts |

## E. Administration
| # | Étapes | Résultat attendu |
|---|---|---|
| E1 | Tableau de bord et statistiques | chiffres cohérents avec les commandes de test |
| E2 | Paramètres : changer la commission, livrer une commande | le vendeur est crédité avec la nouvelle commission |
| E3 | Vendeur : demander un retrait supérieur au solde | refusé ; demande valide : l'admin la paie, le solde est débité une seule fois |
| E4 | Journal d'activité | lignes pour changements de statut, rôles, paramètres |
| E5 | Plus de 50 commandes ou produits | liste par pages de 50, « Voir plus » |
| E6 | Catégories : créer une sous-catégorie | visible dans le catalogue et le formulaire produit |

## F. Notifications
| # | Étapes | Résultat attendu |
|---|---|---|
| F1 ⇄ | Changer le statut d'une commande | message instantané dans l'application du client |
| F2 | Activer le push (Android, HTTPS), application fermée | notification système reçue |
| F3 | E-mail activé | e-mail reçu |
| F4 | WhatsApp activé (numéro du profil) | message WhatsApp reçu |

## G. Mobile, hors ligne, performance
| # | Étapes | Résultat attendu |
|---|---|---|
| G1 | Chrome Android > « Installer l'application » | icône Pi-Shop sur l'écran d'accueil, ouverture plein écran |
| G2 | Visiter l'accueil, couper le réseau, rouvrir | produits affichés ; bandeau « hors connexion » ; une page jamais visitée affiche la page de secours |
| G3 | Lighthouse (mobile) sur l'accueil et une fiche produit | notez les scores ; accessibilité attendue ≥ 90 |
| G4 | DevTools > Network > « Slow 3G » + « CPU 4× slowdown », rechargement | contenu visible en quelques secondes ; visite suivante < 2 s |

## H. Sécurité
| # | Étapes | Résultat attendu |
|---|---|---|
| H1 | Avec le compte client A, tenter de lire une commande du client B (API ou numéro de commande) | refusé / introuvable |
| H2 | Compte vendeur : modifier son propre solde (API) | refusé (« Solde non modifiable ») |
| H3 | Sans connexion : lire `profils`, `paiements`, `commandes` | aucune ligne |
| H4 | Un vendeur modifie le produit d'un autre vendeur | refusé |
| H5 | securityheaders.com sur le site | note A ou A+ |
| H6 | Fichier de preuve de paiement : ouvrir son adresse sans connexion | refusé (bucket privé) |

## I. Référencement
| # | Étapes | Résultat attendu |
|---|---|---|
| I1 | `/sitemap.xml` | pages + produits |
| I2 | Lien d'un produit collé dans WhatsApp | aperçu avec nom, prix et photo |
| I3 | Outil Google « Résultats enrichis » sur une fiche produit | données Product valides |

## J. Sauvegarde
| # | Étapes | Résultat attendu |
|---|---|---|
| J1 | `./tools/sauvegarde.sh` | dossier avec 3 fichiers SQL et les fichiers du Storage |
| J2 | Restauration complète sur un projet de test ([guide-restauration](guide-restauration.md)) | toutes les cases de contrôle cochées |

**Bilan** : si tout est coché, le site peut ouvrir. Sinon, notez le numéro du test et envoyez-moi le message d'erreur.
