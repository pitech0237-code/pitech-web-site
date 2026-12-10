// Configuration Pi-Shop V2.
// Renseignez SUPABASE_URL et SUPABASE_ANON_KEY (Supabase > Project Settings > API) : le site en a besoin pour fonctionner.
// La clé « anon » est publique par conception : la sécurité repose sur les règles RLS du dossier /supabase.
export const CONFIG = {
  SUPABASE_URL: "https://vihfgfzknfsmygaqenpq.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_ENcuRn0WrQrxeNXBrcUHWA_1mpB6QcM",
  WHATSAPP: "237659379745",        // numéro WhatsApp de la boutique (reçoit les commandes)
  CURRENCY: "FCFA",
  // Acompte à la commande : le client choisit un pourcentage entre MIN et MAX, le solde est payé à la livraison.
  // Mêmes bornes dans le SQL (fonction creer_commande + contrainte commandes.taux_acompte).
  DEPOSIT: { MIN: 10, MAX: 50, DEFAULT: 30, STEP: 10 },
  COMMISSION: 0.1,                 // commission Pi-Shop sur les ventes (même valeur dans le SQL)
  GOOGLE_LOGIN: true,              // bouton « Continuer avec Google » 
  PAY: { "MTN MoMo": "6XX XX XX XX", "Orange Money": "659379745" }, // numéros recevant l'acompte
  LEGAL: { nom: "Pi-Shop", adresse: "Yaoundé, Cameroun", rccm: "À renseigner", email: "pitech0237@gmail.com" }
};
