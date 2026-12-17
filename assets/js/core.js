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
// Pastille de profil : photo ou initiales
export const avatar = (u, size = 64) => u?.photo ? `<img class=av src="${esc(u.photo)}" alt="Photo de profil" width=${size} height=${size} loading=lazy>` : `<span class=av style="width:${size}px;height:${size}px" aria-hidden=true>${esc((u?.nom || '?').trim().charAt(0).toUpperCase())}</span>`;

export const cart = {
  get: () => { try { const l = JSON.parse(localStorage[CK] || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } },
  set(l) { try { localStorage[CK] = JSON.stringify(l); } catch { } cart.badge(); dispatchEvent(new Event('pishop:cart')); },
  // Une même référence en deux variantes (taille / couleur) = deux lignes ; v = variante choisie (supplément de prix inclus)
  add(p, o = {}, q = 1, v = null) {
    q = Math.max(1, Math.round(+q) || 1);
    const l = cart.get(), k = [p.id, v?.id || o.size || '', o.color || ''].join('_'), i = l.find(x => x.k === k);
    const prix = (p.prix_actuel ?? (p.prix_promo || p.prix)) + (v?.supplement || 0);
    i ? i.qte += q : l.push({ k, id: p.id, variante_id: v?.id || null, titre: p.titre, categorie: p.categorie, prix, vendeur_id: p.vendeur_id, options: o, note: '', qte: q });
    cart.set(l);
  },
  upd(k, ch) { const l = cart.get(), i = l.find(x => x.k === k); if (i) { Object.assign(i, ch); i.qte = Math.max(1, Math.min(99, +i.qte || 1)); } cart.set(l); },
  del(k) { cart.set(cart.get().filter(x => x.k !== k)); },
  clear() { cart.set([]); },
  // Une commande = une boutique : sélection en cours, et retrait des seuls articles commandés
  shop: () => { const l = cart.get(), id = localStorage.pishop_vendeur; return String((l.find(x => String(x.vendeur_id) === id) || l[0])?.vendeur_id); },
  sel: () => { const s = cart.shop(); return cart.get().filter(x => String(x.vendeur_id) === s); },
  done() { const s = cart.shop(); cart.set(cart.get().filter(x => String(x.vendeur_id) !== s)); },
  count: () => cart.get().reduce((s, x) => s + x.qte, 0),
  badge() { const e = $('#cc'); if (e) e.textContent = cart.count(); },
  // Totaux affichés (le serveur recalcule tout à la création de la commande)
  totals(fee = 0, pct = C.DEPOSIT.DEFAULT) { const l = cart.sel(), sub = l.reduce((s, x) => s + x.prix * x.qte, 0), total = sub + (l.length ? fee : 0), p = clampPct(pct), deposit = Math.ceil(total * p / 100); return { sub, fee, total, pct: p, deposit, balance: total - deposit }; }
};

// Carte produit : accepte une ligne des vues v_* (prix_actuel, ancien_prix, marque, note…) ou de la table produits
export const stars = n => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
export const pcard = p => {
  const h = `${R}boutique/produit.html?id=${encodeURIComponent(p.id)}`, now = p.prix_actuel ?? (p.prix_promo || p.prix), old = p.ancien_prix ?? (p.prix_promo ? p.prix : 0);
  const off = old ? Math.round((old - now) * 100 / old) : 0, out = p.stock < 1;
  const meta = [p.note_moyenne > 0 ? `<span aria-label="Note ${p.note_moyenne} sur 5">★ ${Number(p.note_moyenne).toFixed(1)} (${p.nb_avis})</span>` : '', p.ventes > 0 ? `<span>${p.ventes} vendu${p.ventes > 1 ? 's' : ''}</span>` : ''].filter(Boolean).join(' · ');
  return `<article class="card pc"><a href="${h}" class=pi>${off ? `<span class=tg>-${off} %</span>` : ''}${out ? '<span class="tg ou">Rupture</span>' : ''}<img loading=lazy decoding=async crossorigin=anonymous width=300 height=300 src="${esc(p.vignette || p.image || R + 'assets/images/produit.svg')}" alt="${esc(p.titre)}"></a><div class=pb><small class=mu>${esc(p.marque || p.lieu || '')}</small><h3>${esc(p.titre)}</h3><div><b>${fcfa(now)}</b>${old ? ` <s>${fcfa(old)}</s>` : ''}</div>${meta ? `<small class=mu>${meta}</small>` : ''}<div class=ac><a class="btn s" href="${h}">Voir</a><button class="btn s o" type=button data-share="${esc(p.id)}" data-titre="${esc(p.titre)}" data-prix="${now}" data-img="${esc(p.image || p.vignette || '')}" aria-label="Partager"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg></button></div></div></article>`;
};

// Miniature + nom, pour les listes de produits (p absent : produit supprimé, image par défaut)
export const prodCell = (p, label) => `<span class=prod><img loading=lazy decoding=async crossorigin=anonymous width=56 height=56 alt="" src="${esc(p?.vignette || p?.image || R + 'assets/images/produit.svg')}"><span>${label}</span></span>`;

/* ---------- Partage d'un produit (photo jointe si le téléphone l'accepte) ---------- */
const shots = new Map();   // photos déjà téléchargées
export async function shareProduct(p, invite = 'Regarde ce produit :') {
  const url = new URL(`${R}boutique/produit.html?id=${encodeURIComponent(p.id)}`, location.href).href;
  const text = `🛍️ ${p.titre}\nPrix : ${new Intl.NumberFormat('fr-FR').format(p.prix)} FCFA\n${invite}`;
  if (!navigator.share) { location.href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url); return; }
  if (p.image && !shots.has(p.id)) {
    toast('Préparation de la photo…');
    const b = await fetch(p.image).then(r => r.ok ? r.blob() : null).catch(() => null);
    if (b?.type.startsWith('image/')) shots.set(p.id, new File([b], 'produit.' + (b.type.split('/')[1] || 'jpg'), { type: b.type }));
  }
  const file = shots.get(p.id), data = file && navigator.canShare?.({ files: [file] }) ? { files: [file], text: text + ' ' + url } : { title: p.titre, text, url };
  await navigator.share(data).catch(e => {
    if (e.name === 'NotAllowedError') toast('Photo prête : touchez l’icône de partage à nouveau.');
    else if (e.name !== 'AbortError') toast('Partage impossible sur cet appareil.');
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-share]');
  if (b) shareProduct({ id: b.dataset.share, titre: b.dataset.titre, prix: +b.dataset.prix, image: b.dataset.img });
});

/* ---------- Habillage ---------- */
export const NAV = {
  client: [['dashboard', 'Accueil'], ['commandes', 'Commandes'], ['paiements', 'Reçus'], ['suivi', 'Suivi'], ['favoris', 'Favoris'], ['adresses', 'Adresses'], ['notifications', 'Notifications'], ['profil', 'Profil'], ['parametres', 'Paramètres']],
  vendeur: [['dashboard', 'Dashboard'], ['produits', 'Produits'], ['boutiques', 'Boutiques'], ['stock', 'Stock'], ['commandes', 'Commandes'], ['statistiques', 'Statistiques'], ['revenus', 'Revenus'], ['notifications', 'Notifications'], ['parametres', 'Paramètres']],
  livreur: [['dashboard', 'Dashboard'], ['livraisons', 'Livraisons'], ['carte', 'Carte'], ['historique', 'Historique'], ['revenus', 'Revenus'], ['notifications', 'Notifications'], ['profil', 'Profil'], ['parametres', 'Paramètres']],
  admin: [['dashboard', 'Dashboard'], ['utilisateurs', 'Utilisateurs'], ['clients', 'Clients'], ['vendeurs', 'Vendeurs'], ['livreurs', 'Livreurs'], ['produits', 'Produits'], ['categories', 'Catégories'], ['marques', 'Marques'], ['boutiques', 'Boutiques'], ['avis', 'Avis'], ['commandes', 'Commandes'], ['paiements', 'Paiements'], ['statistiques', 'Statistiques'], ['messages', 'Messages'], ['notifications', 'Notifications'], ['journal', 'Journal'], ['parametres', 'Paramètres']]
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

/* ---------- Notifications : pastille des non lues, temps réel, notifications du navigateur ---------- */
const notifSupported = () => 'Notification' in window;
async function showNotif(n, user) {
  if (localStorage.pishop_notif === '0' || !notifSupported() || Notification.permission !== 'granted') return;
  const o = { body: n.texte || '', icon: abs('assets/icons/icon-192.png'), badge: abs('assets/icons/icon-192.png'), tag: 'pishop-' + n.id, data: { url: abs(`${user.role}/notifications.html`) } };
  try { const r = await navigator.serviceWorker.ready; await r.showNotification(n.titre || 'Pi-Shop', o); } catch { try { new Notification(n.titre || 'Pi-Shop', o); } catch { } }
}
// Pastille des non lues + notifications en temps réel (Realtime) ; repli : mise à jour toutes les 5 minutes
function watchNotifs(user) {
  const badgeUpdate = async () => {
    let n = 0; try { n = await db.count('notifications', { user_id: user.id, lu: false }); } catch { return; }
    const b = $('#nc'); if (b) { b.textContent = n > 9 ? '9+' : n; b.hidden = !n; }
  };
  badgeUpdate();
  db.sub('notifications', `user_id=eq.${user.id}`, (n, type) => {
    badgeUpdate();
    if (type !== 'INSERT' || !n) return;
    toast([n.titre, n.texte].filter(Boolean).join(' : '));
    if (document.hidden && !localStorage.pishop_push) showNotif(n, user);       // avec le push serveur, le système affiche déjà la notification
  }).catch(() => { });
  setInterval(() => { if (document.visibilityState === 'visible') badgeUpdate(); }, 300000);
}

// Prépare la page : thème, PWA, garde d'accès, en-tête. Retourne { user } ou null (redirection / accès bloqué).
export async function boot() {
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
  // Qui est connecté : photo (ou initiale) et rôle ; sans compte : mode visiteur
  const role = { client: 'Client', vendeur: 'Vendeur', livreur: 'Livreur', admin: 'Admin' }[user?.role] || 'Visiteur';
  const mine = user ? `${R}${user.role}/${['client', 'livreur'].includes(user.role) ? 'profil' : 'parametres'}.html` : '';
  hd.innerHTML = `${user ? `<button class=ic type=button id=mo aria-label="Ouvrir le menu" aria-haspopup=dialog><svg viewBox="0 0 24 24" aria-hidden=true><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>` : ''}<a class=lg href="${R}"><img src="${R}assets/images/logo.png" alt="" width=26 height=26>Pi-Shop</a><span class=sp></span><button class=btn type=button id=in hidden aria-label="Installer l’application" style="padding:.3rem .6rem">${svg('dl')}</button><button class=ic type=button id=th aria-label="Mode clair ou sombre">${svg('moon')}</button>${user ? `<a class=ic href="${R}${user.role}/notifications.html" aria-label="Notifications">${svg('bell')}<i id=nc hidden>0</i></a>` : ''}<a class=ic href="${R}boutique/panier.html" aria-label="Panier">${svg('cart')}<i id=cc>0</i></a>${user ? `<a class=me href="${mine}" aria-label="Mon profil (${role})">${avatar(user, 32)}<small>${role}</small></a>` : `<span class=me><a class="btn s" href="${R}connexion.html">Connexion</a><small>${role}</small></span>`}`;
  nv.innerHTML = tabs.map(([h, l]) => `<a href="${h}"${on(h) ? ' class=on aria-current=page' : ''}>${l}</a>`).join('');
  if (user) {
    // Menu latéral gauche : les pages de l’espace du compte, puis « Quitter »
    const dr = document.createElement('dialog'); dr.className = 'drawer'; dr.setAttribute('aria-label', 'Menu');
    dr.innerHTML = `<button class="btn s o" type=button id=mc>Fermer</button><nav>${[[R, 'Accueil'], ...(NAV[user.role] || []).map(([f, l]) => [`${R}${user.role}/${f}.html`, l])].map(([h, l]) => `<a href="${h}"${on(h) ? ' class=on aria-current=page' : ''}>${l}</a>`).join('')}<div class=qui><a class=me href="${mine}">${avatar(user, 44)}<span><b>${esc(user.nom || 'Mon compte')}</b><small>${role}</small></span></a><button class=btn type=button id=lo>Quitter</button></div></nav>`;
    document.body.append(dr);
    $('#mo').onclick = () => dr.showModal();
    $('#mc').onclick = () => dr.close();
    dr.onclick = e => { if (e.target === dr) dr.close(); };
  }
  if (a === 'admin') nv.style.display = 'none';
  if (ft) $('p', ft).textContent = '© Pi-Shop';
  $('#th').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.theme = t; document.documentElement.dataset.theme = t; };
  const lo = $('#lo'); if (lo) lo.onclick = async () => { await auth.logout(); location.href = R; };
  const ins = $('#in'); if (installEvt) ins.hidden = false;
  ins.onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => { }); installEvt = null; ins.hidden = true; };
  connectionBanner();
  if (!CONFIGURED) { const w = document.createElement('p'); w.className = 'card'; w.setAttribute('role', 'alert'); w.textContent = 'Site non configuré : renseignez SUPABASE_URL et SUPABASE_ANON_KEY dans assets/js/config.js.'; $('#main').before(w); }
  cart.badge();
  if (user) watchNotifs(user);
  // Panier du client : récupéré avant l'affichage de la page (2,5 s au plus : la synchronisation se poursuit en arrière-plan sur une connexion lente)
  if (user?.role === 'client') await Promise.race([import('./modules/panier.js').then(m => m.syncCart(user)), new Promise(r => setTimeout(r, 2500))]).catch(() => { });
  if (B.role && user.statut !== 'actif') {
    $('#main').innerHTML = `<div class=card><h1>${user.statut === 'suspendu' ? 'Compte suspendu' : 'Compte en attente de validation'}</h1><p>${user.statut === 'suspendu' ? 'Contactez le support Pi-Shop.' : 'Votre compte doit être validé par l’équipe Pi-Shop. Vous serez notifié dès son activation.'}</p><a class=btn href="${R}contact.html">Contacter le support</a></div>`;
    return null;
  }
  return { user };
}
