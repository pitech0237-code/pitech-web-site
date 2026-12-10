// Noyau commun : utilitaires, panier, en-tête / navigation / pied de page, garde d'accès par rôle.
import { CONFIG as C } from './config.js';
import { db, auth, CONFIGURED, intl } from './db.js';
export { C, db, auth, CONFIGURED, intl };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const B = document.body.dataset;               // data-root / data-area / data-page / data-role
export const R = B.root || './';                      // préfixe relatif vers la racine du site (fonctionne en sous-dossier, en local et avec les URL propres de Cloudflare Pages)
const abs = p => new URL(R + p, location.href).href;  // chemin du site -> URL complète
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fcfa = n => Number(n || 0).toLocaleString('fr-FR') + ' ' + C.CURRENCY;
export const qs = k => new URLSearchParams(location.search).get(k);
export const fd = s => s ? new Date(s.length === 10 ? s + 'T12:00' : s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
export const wa = (n, t) => `https://wa.me/${intl(n)}?text=${encodeURIComponent(t)}`;
export const toast = m => {
  let h = $('#ts'); if (!h) { h = document.createElement('div'); h.id = 'ts'; h.setAttribute('role', 'status'); h.setAttribute('aria-live', 'polite'); document.body.append(h); }
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; h.append(t); setTimeout(() => t.remove(), 3500);
};
export const log = (u, a, d = '') => db.add('journal', { user_id: u.id, action: a, detail: String(d) }).catch(() => { });

export const ST = { attente: 'En attente', confirmee: 'Confirmée', preparation: 'En préparation', livraison: 'En livraison', livree: 'Livrée', annulee: 'Annulée', paye: 'Payé', echec: 'Échoué', actif: 'Actif', en_attente: 'À valider', suspendu: 'Suspendu', refuse: 'Refusé' };
export const badge = s => `<span class="bd b-${s}">${ST[s] || esc(s)}</span>`;

// Caractéristiques à choisir par catégorie : [clé, libellé, valeurs, obligatoire]
export const OPTS = {
  mode: [['size', 'Taille', ['S', 'M', 'L', 'XL', 'XXL'], 1], ['color', 'Couleur', ['Noir', 'Blanc', 'Bleu', 'Vert'], 1]],
  chaussures: [['size', 'Pointure', ['39', '40', '41', '42', '43', '44', '45'], 1], ['color', 'Couleur', ['Noir', 'Blanc', 'Marron'], 0]],
  electronique: [['color', 'Couleur', ['Noir', 'Blanc', 'Gris'], 0]]
};
export const optTxt = o => Object.values(o || {}).filter(Boolean).join(', ');

// Pourcentage d'acompte autorisé (10 à 50 %) ; toute autre valeur revient à la valeur par défaut
export const clampPct = v => { v = Math.round(+v); return v >= C.DEPOSIT.MIN && v <= C.DEPOSIT.MAX ? v : C.DEPOSIT.DEFAULT; };
export const pctOptions = () => { const o = []; for (let p = C.DEPOSIT.MIN; p <= C.DEPOSIT.MAX; p += C.DEPOSIT.STEP) o.push([p, p + ' %']); return o; };

/* ---------- Panier (localStorage) ---------- */
const CK = 'pishop_cart';
export const cart = {
  get: () => { try { const l = JSON.parse(localStorage[CK] || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } },
  set(l) { try { localStorage[CK] = JSON.stringify(l); } catch { } cart.badge(); },
  // Une même référence en deux tailles/couleurs = deux lignes
  add(p, o = {}, q = 1) {
    q = Math.max(1, Math.round(+q) || 1);
    const l = cart.get(), k = [p.id, o.size || '', o.color || ''].join('_'), i = l.find(x => x.k === k);
    i ? i.qte += q : l.push({ k, id: p.id, titre: p.titre, categorie: p.categorie, prix: p.prix_promo || p.prix, vendeur_id: p.vendeur_id, options: o, note: '', qte: q });
    cart.set(l);
  },
  upd(k, ch) { const l = cart.get(), i = l.find(x => x.k === k); if (i) { Object.assign(i, ch); i.qte = Math.max(1, Math.min(99, +i.qte || 1)); } cart.set(l); },
  del(k) { cart.set(cart.get().filter(x => x.k !== k)); },
  clear() { cart.set([]); },
  count: () => cart.get().reduce((s, x) => s + x.qte, 0),
  badge() { const e = $('#cc'); if (e) e.textContent = cart.count(); },
  // Totaux affichés (le serveur recalcule tout à la création de la commande)
  totals(fee = 0, pct = C.DEPOSIT.DEFAULT) { const l = cart.get(), sub = l.reduce((s, x) => s + x.prix * x.qte, 0), total = sub + (l.length ? fee : 0), p = clampPct(pct), deposit = Math.ceil(total * p / 100); return { sub, fee, total, pct: p, deposit, balance: total - deposit }; }
};

export const pcard = p => {
  const h = `${R}boutique/produit.html?id=${encodeURIComponent(p.id)}`, pr = p.prix_promo || p.prix;
  return `<article class="card pc"><a href="${h}"><img loading=lazy width=300 height=300 src="${esc(p.image || R + 'assets/images/produit.svg')}" alt="${esc(p.titre)}"></a><div class=pb><small class=mu>${esc(p.lieu || '')}</small><h3>${esc(p.titre)}</h3><div><b>${fcfa(pr)}</b>${p.prix_promo ? ` <s>${fcfa(p.prix)}</s>` : ''}</div><div class=ac><a class="btn s" href="${h}">Voir</a></div></div></article>`;
};

/* ---------- Habillage ---------- */
export const NAV = {
  client: [['dashboard', 'Accueil'], ['commandes', 'Commandes'], ['paiements', 'Reçus'], ['suivi', 'Suivi'], ['favoris', 'Favoris'], ['adresses', 'Adresses'], ['notifications', 'Notifications'], ['profil', 'Profil'], ['parametres', 'Paramètres']],
  vendeur: [['dashboard', 'Dashboard'], ['produits', 'Produits'], ['stock', 'Stock'], ['commandes', 'Commandes'], ['statistiques', 'Statistiques'], ['revenus', 'Revenus'], ['portefeuille', 'Portefeuille'], ['notifications', 'Notifications'], ['parametres', 'Paramètres']],
  livreur: [['dashboard', 'Dashboard'], ['livraisons', 'Livraisons'], ['carte', 'Carte'], ['historique', 'Historique'], ['notifications', 'Notifications'], ['profil', 'Profil'], ['parametres', 'Paramètres']],
  admin: [['dashboard', 'Dashboard'], ['utilisateurs', 'Utilisateurs'], ['clients', 'Clients'], ['vendeurs', 'Vendeurs'], ['livreurs', 'Livreurs'], ['produits', 'Produits'], ['categories', 'Catégories'], ['commandes', 'Commandes'], ['paiements', 'Paiements'], ['statistiques', 'Statistiques'], ['messages', 'Messages'], ['notifications', 'Notifications'], ['journal', 'Journal'], ['parametres', 'Paramètres']]
};
const IC = {
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 7H6"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  dl: '<path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v3h16v-3"/>'
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;

/* ---------- PWA : service worker, mise à jour, installation, hors connexion ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; const b = $('#in'); if (b) b.hidden = false; });
addEventListener('appinstalled', () => { installEvt = null; const b = $('#in'); if (b) b.hidden = true; });

function updateBanner(worker) {
  if ($('#upd')) return;
  const d = document.createElement('div'); d.id = 'upd'; d.className = 'upd'; d.setAttribute('role', 'status');
  d.innerHTML = '<span>Une nouvelle version de Pi-Shop est disponible.</span><button class="btn s" type="button">Actualiser</button>';
  $('button', d).onclick = () => worker.postMessage('SKIP_WAITING');
  document.body.append(d);
}
function registerSW() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const had = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register(R + 'sw.js').then(reg => {
    if (reg.waiting && had) updateBanner(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) updateBanner(w); }); });
  }).catch(() => { });
}
function connectionBanner() {
  const d = document.createElement('div'); d.id = 'off'; d.className = 'net'; d.setAttribute('role', 'status'); d.textContent = 'Vous êtes hors connexion : certaines données peuvent être indisponibles.'; d.hidden = navigator.onLine;
  document.body.append(d);
  addEventListener('online', () => { d.hidden = true; }); addEventListener('offline', () => { d.hidden = false; });
}

/* ---------- Notifications : pastille non lues + notifications du navigateur (application ouverte) ---------- */
export const notifSupported = () => 'Notification' in window;
export async function enableNotifs() {
  if (!notifSupported()) throw new Error('Notifications non prises en charge par ce navigateur');
  const p = await Notification.requestPermission();
  if (p !== 'granted') throw new Error('Autorisation refusée : activez-la dans les réglages du navigateur');
  localStorage.pishop_notif = '1';
}
async function showNotif(n, user) {
  const o = { body: n.texte || '', icon: abs('assets/icons/icon-192.png'), badge: abs('assets/icons/icon-192.png'), tag: 'pishop-' + n.id, data: { url: abs(`${user.role}/notifications.html`) } };
  try { const r = await navigator.serviceWorker.ready; await r.showNotification(n.titre || 'Pi-Shop', o); } catch { try { new Notification(n.titre || 'Pi-Shop', o); } catch { } }
}
function watchNotifs(user) {
  const run = async () => {
    let n; try { n = await db.list('notifications', { user_id: user.id }); } catch { return; }
    const un = n.filter(x => !x.lu), b = $('#nc'); if (b) { b.textContent = un.length > 9 ? '9+' : un.length; b.hidden = !un.length; }
    if (localStorage.pishop_notif === '0' || !notifSupported() || Notification.permission !== 'granted') return;
    const first = localStorage.pishop_seen === undefined; let seen = []; try { seen = JSON.parse(localStorage.pishop_seen || '[]'); } catch { }
    // Première exécution : on mémorise l'existant sans le notifier
    if (!first) for (const x of un.filter(y => !seen.includes(y.id)).slice(0, 3)) await showNotif(x, user);
    localStorage.pishop_seen = JSON.stringify(un.map(x => x.id).slice(0, 100));
  };
  run(); setInterval(() => { if (document.visibilityState === 'visible') run(); }, 60000);
}

// Prépare la page : thème, PWA, garde d'accès, en-tête. Retourne { user } ou null (redirection / accès bloqué).
export async function boot() {
  ['pishop_db', 'pishop_uid'].forEach(k => localStorage.removeItem(k));   // restes de l'ancien mode démo chez d'anciens visiteurs
  document.documentElement.dataset.theme = localStorage.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
  registerSW();
  let user = null; try { user = await auth.me(); } catch { }
  if (B.role && (!user || user.role !== B.role)) { location.replace(`${R}connexion.html?role=${B.role}&next=${encodeURIComponent(location.pathname + location.search)}`); return null; }
  const a = B.area, own = NAV[a];
  const tabs = own ? own.map(([f, l]) => [`${R}${a}/${f}.html`, l]) : [[R, 'Accueil'], [R + 'boutique/catalogue.html', 'Catalogue'], [R + 'boutique/categories.html', 'Catégories'], [R + 'boutique/suivi.html', 'Suivi'], [R + 'boutique/historique.html', 'Historique']];
  // Cloudflare Pages sert /page.html sous l'URL propre /page : on compare sans « .html »
  const norm = s => s.replace(/\.html$/, '').replace(/\/index$/, '/') || '/', here = norm(location.pathname);
  const on = h => norm(new URL(h, location.href).pathname) === here;
  const hd = $('#hd'), nv = $('#nv'), ft = $('#ft');
  hd.innerHTML = `<a class=lg href="${R}"><img src="${R}assets/images/logo.svg" alt="" width=26 height=26>Pi-Shop</a><span class=sp></span><button class=btn type=button id=in hidden aria-label="Installer l’application" style="padding:.3rem .6rem">${svg('dl')}</button><button class=ic type=button id=th aria-label="Mode clair ou sombre">${svg('moon')}</button>${user ? `<a class=ic href="${R}${user.role}/notifications.html" aria-label="Notifications">${svg('bell')}<i id=nc hidden>0</i></a>` : ''}<a class=ic href="${R}boutique/panier.html" aria-label="Panier">${svg('cart')}<i id=cc>0</i></a>${user ? `<a class="btn s" href="${R}${user.role}/dashboard.html">Mon espace</a><button class="btn s o" type=button id=lo>Quitter</button>` : `<a class="btn s" href="${R}connexion.html">Connexion</a>`}`;
  nv.innerHTML = tabs.map(([h, l]) => `<a href="${h}"${on(h) ? ' class=on aria-current=page' : ''}>${l}</a>`).join('');
  if (ft) $('p', ft).textContent = '© Pi-Shop';
  $('#th').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.theme = t; document.documentElement.dataset.theme = t; };
  const lo = $('#lo'); if (lo) lo.onclick = async () => { await auth.logout(); location.href = R; };
  const ins = $('#in'); if (installEvt) ins.hidden = false;
  ins.onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => { }); installEvt = null; ins.hidden = true; };
  connectionBanner();
  if (!CONFIGURED) { const w = document.createElement('p'); w.className = 'card'; w.setAttribute('role', 'alert'); w.textContent = 'Site non configuré : renseignez SUPABASE_URL et SUPABASE_ANON_KEY dans assets/js/config.js.'; $('#main').before(w); }
  cart.badge();
  if (user) watchNotifs(user);
  if (B.role && user.statut !== 'actif') {
    $('#main').innerHTML = `<div class=card><h1>${user.statut === 'suspendu' ? 'Compte suspendu' : 'Compte en attente de validation'}</h1><p>${user.statut === 'suspendu' ? 'Contactez le support Pi-Shop.' : 'Votre compte doit être validé par l’équipe Pi-Shop. Vous serez notifié dès son activation.'}</p><a class=btn href="${R}contact.html">Contacter le support</a></div>`;
    return null;
  }
  return { user };
}
