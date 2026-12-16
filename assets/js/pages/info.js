// Pages d'information et pages légales (à relire / adapter avec un juriste avant mise en production).
import { $, C, R, db, esc, toast, wa } from '../core.js';
import { field } from '../ui.js';
const M = () => $('#main');
const doc = (t, html) => { M().innerHTML = `<article class=card><h1>${t}</h1>${html}</article>`; };

export const pages = {
  faq() {
    const q = [
      ['Comment passer commande ?', 'Ajoutez vos articles au panier, choisissez votre zone, votre créneau de livraison et votre adresse (position GPS en option), puis versez un acompte de 10 à 50 % du total (au choix). Vous pouvez aussi envoyer toute la commande sur WhatsApp.'],
      ['Comment fonctionne l’acompte ?', 'À la commande, vous choisissez un acompte de 10 à 50 % du total et le réglez par MTN MoMo ou Orange Money. Le solde est payé au livreur à la réception. Un reçu est disponible pour chaque paiement.'],
      ['Combien de commandes par créneau ?', 'Chaque créneau accepte au maximum 6 commandes. Un créneau complet est grisé.'],
      ['Puis-je changer mon créneau ?', 'Oui, tant que la commande est « en attente ». Rendez-vous dans Suivi, ouvrez votre commande puis « Modifier le créneau ».'],
      ['Faut-il un compte pour commander ?', 'Non. Vous pouvez commander sans compte et suivre votre commande avec son numéro et votre téléphone.'],
      ['Comment devenir vendeur ou livreur ?', 'Créez un compte vendeur ou livreur. Il est activé après validation par l’équipe Pi-Shop.']
    ];
    M().innerHTML = `<h1>Questions fréquentes</h1>${q.map(([a, b]) => `<details class=card><summary>${a}</summary><p>${b}</p></details>`).join('')}<p>Une autre question ? <a href="contact.html">Contactez-nous</a>.</p>`;
    // Données structurées FAQPage (questions affichées directement dans les résultats de recherche)
    const j = document.createElement('script'); j.type = 'application/ld+json'; j.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: q.map(([a, b]) => ({ '@type': 'Question', name: a, acceptedAnswer: { '@type': 'Answer', text: b } })) }); document.head.append(j);
  },
  apropos() {
    doc('À propos de Pi-Shop', `<p>Pi-Shop est une boutique en ligne pensée pour le mobile et les connexions limitées : pages légères, commande en quelques touches, livraison sur créneau choisi.</p><p>Nous réunissons clients, vendeurs et livreurs sur une même plateforme : acompte de 10 à 50 % à la commande, solde à la livraison, suivi en temps réel et commande directe via WhatsApp.</p><p><a class=btn href="${R}boutique/catalogue.html">Découvrir la boutique</a> <a class="btn o" href="${R}inscription.html?role=vendeur">Vendre sur Pi-Shop</a></p>`);
  },
  contact() {
    M().innerHTML = `<h1>Contact</h1><form id=cf class=card>${field({ k: 'nom', l: 'Votre nom', req: 1 })}${field({ k: 'tel', l: 'Téléphone', t: 'tel', req: 1 })}${field({ k: 'texte', l: 'Message', t: 'textarea', req: 1 })}<div class=ac><button class=btn>Envoyer</button><a class="btn wa" id=cw href="${wa(C.WHATSAPP, 'Bonjour Pi-Shop,')}">Écrire sur WhatsApp</a></div></form><p class=mu>E-mail : <a href="mailto:${esc(C.LEGAL.email)}">${esc(C.LEGAL.email)}</a></p>`;
    $('#cf').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try { await db.add('messages', { nom: f.nom.value.trim(), tel: f.tel.value.trim(), texte: f.texte.value.trim() }); toast('Message envoyé ✔'); f.reset(); } catch (x) { toast(x.message); }
    };
  },
  conditions() {
    doc('Conditions d’utilisation', `<h2>1. Objet</h2><p>Les présentes conditions encadrent l’utilisation de la plateforme Pi-Shop par les clients, vendeurs et livreurs.</p><h2>2. Commandes</h2><p>Une commande est confirmée après vérification de l’acompte (10 à 50 % du total, choisi par le client). Les prix sont indiqués en ${C.CURRENCY}, livraison comprise au moment de la validation.</p><h2>3. Paiement</h2><p>L’acompte (de 10 à 50 % du total) est versé à la commande par Mobile Money ; le solde est réglé au livreur à la livraison.</p><h2>4. Livraison</h2><p>La livraison a lieu dans le créneau choisi (6 commandes maximum par créneau). Le client doit être joignable à l’adresse indiquée.</p><h2>5. Annulation</h2><p>Une commande peut être annulée tant qu’elle est « en attente ». Au-delà, contactez le support.</p><h2>6. Comptes</h2><p>Les comptes vendeur et livreur sont soumis à validation. Pi-Shop peut suspendre un compte en cas d’abus.</p>`);
  },
  confidentialite() {
    doc('Politique de confidentialité', `<p>Pi-Shop collecte uniquement les données nécessaires au service : nom, téléphone, e-mail, adresses de livraison, position GPS (si vous la partagez) et historique de commandes.</p><h2>Utilisation</h2><p>Ces données servent à traiter vos commandes, organiser la livraison (le livreur reçoit votre adresse et votre position) et vous informer du suivi.</p><h2>Conservation et droits</h2><p>Vous pouvez demander l’accès, la correction ou la suppression de vos données via la page <a href="contact.html">Contact</a>.</p><h2>Cookies et stockage local</h2><p>Le panier, le thème et votre session sont conservés dans votre navigateur. Aucun traceur publicitaire n’est utilisé.</p>`);
  },
  mentions() {
    const L = C.LEGAL;
    doc('Mentions légales', `<p><b>Éditeur :</b> ${esc(L.nom)}<br><b>Adresse :</b> ${esc(L.adresse)}<br><b>RCCM :</b> ${esc(L.rccm)}<br><b>Contact :</b> ${esc(L.email)}</p><p><b>Hébergement :</b> Cloudflare Pages · <b>Base de données :</b> Supabase.</p>`);
  },
  notfound() {
    doc('Page introuvable', `<p>La page demandée n’existe pas.</p><a class=btn href="${R}index.html">Retour à l’accueil</a>`);
  }
};
