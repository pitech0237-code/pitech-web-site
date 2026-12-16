// Configuration Pi-Shop V2.
// Renseignez SUPABASE_URL et SUPABASE_ANON_KEY (Supabase > Project Settings > API) : le site en a besoin pour fonctionner.
// La clé « anon » est publique par conception : la sécurité repose sur les règles RLS du dossier /supabase.
export const CONFIG = {
  SUPABASE_URL: "https://xpkhgwnacqkkmbysrwsz.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_Q6GMhKvCfyp1lEX7GRpWlQ_EwobAABJ",
  WHATSAPP: "237659379745",        // numéro WhatsApp de la boutique (reçoit les commandes)
  CURRENCY: "FCFA",
  // Acompte à la commande : le client choisit un pourcentage entre MIN et MAX, le solde est payé à la livraison.
  // Mêmes bornes dans le SQL (fonction creer_commande + contrainte commandes.taux_acompte).
  DEPOSIT: { MIN: 10, MAX: 50, DEFAULT: 30, STEP: 10 },
  LIGHT_READS: true,                // lecture directe de l'API REST (sans supabase-js) : beaucoup plus léger sur connexion lente
  VAPID_PUBLIC_KEY: "",             // clé publique Web Push (voir supabase/functions/README.md) ; vide = push désactivé
  GOOGLE_LOGIN: true,              // bouton « Continuer avec Google » 
  PAY: { "MTN MoMo": "6XX XX XX XX", "Orange Money": "659379745" }, // numéros recevant l'acompte
  LEGAL: { nom: "Pi-Shop", adresse: "Yaoundé, Cameroun", rccm: "À renseigner", email: "pitech0237@gmail.com" }
};
