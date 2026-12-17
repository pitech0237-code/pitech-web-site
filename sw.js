// Service worker Pi-Shop : application utilisable hors connexion et rapide sur connexion lente.
// Pages : réseau d'abord (4 s) puis cache ; ressources statiques : cache puis mise à jour ; données publiques de la boutique :
// réseau d'abord (3,5 s) puis dernière version reçue ; photos des produits : cache d'abord. Écritures et données privées : jamais interceptées.
// Tous les chemins sont relatifs à l'emplacement du site (racine d'un domaine ou sous-dossier).
const V = 'pishop-v5.4';                                   // coque de l'application (changer à chaque publication)
const IMG = 'pishop-img', API = 'pishop-api', LIB = 'pishop-lib';   // caches conservés d'une version à l'autre
const KEEP = [V, IMG, API, LIB];
const U = p => new URL(p, self.registration.scope).href;
// Précache minimal (clients de la boutique) : les écrans des autres rôles sont mis en cache à la première visite
const PRE = ['', 'offline.html', 'manifest.json',
  'assets/css/main.css', 'assets/fonts/is-400.woff2', 'assets/fonts/is-600.woff2', 'assets/fonts/is-700.woff2', 'assets/fonts/wix-700.woff2', 'assets/fonts/mono-600.woff2', 'assets/js/theme.js', 'assets/js/main.js', 'assets/js/config.js', 'assets/js/db.js', 'assets/vendor/supabase.js', 'assets/js/core.js', 'assets/js/ui.js',
  'assets/js/pages/boutique.js', 'assets/js/pages/auth.js', 'assets/images/logo.png', 'assets/images/produit.svg', 'assets/icons/icon-192.png'];
// Données publiques de la boutique : disponibles hors connexion (dernière version reçue)
const PUBLIC_API = /^\/rest\/v1\/(v_produits|v_produit_detail|v_nouveautes|v_promotions|v_meilleures_ventes|v_avis|categories|marques)(\?|$)/;

self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(PRE.map(U)))); });   // pas de skipWaiting automatique : la page propose « Actualiser »
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => !KEEP.includes(x)).map(x => caches.delete(x)))).then(() => self.clients.claim())); });

const put = (name, r, res, max) => {
  if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {         // jamais de réponse opaque : elle compte pour des Mo dans le quota
    const c = res.clone(); caches.open(name).then(async k => { await k.put(r, c); if (max) { const keys = await k.keys(); await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map(x => k.delete(x))); } });
  }
  return res;
};
const wait = ms => new Promise((_, rej) => setTimeout(() => rej(new Error('lent')), ms));
// Réseau d'abord ; si la connexion est lente (délai dépassé) ou coupée, dernière version en cache. La réponse tardive est quand même enregistrée.
const networkFirst = (r, name, ms, max, ignoreVary) => {
  const net = fetch(r).then(res => put(name, r, res, max)); net.catch(() => { });
  return Promise.race([net, wait(ms)]).catch(async () => (await caches.match(r, { ignoreVary })) || net);
};
// Cache d'abord (contenu qui ne change pas : images, bibliothèque versionnée)
const cacheFirst = (r, name, max) => caches.match(r, { ignoreVary: true }).then(m => m || fetch(r).then(res => put(name, r, res, max)));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || r.headers.has('range')) return;
  if (u.origin === location.origin) {
    if (u.href === U('sw.js')) return;
    if (r.mode === 'navigate') { e.respondWith(networkFirst(r, V, 4000, 0, false).catch(async () => (await caches.match(U('offline.html'))))); return; }
    if (u.href.startsWith(U('assets/')) || u.href === U('manifest.json')) {
      e.respondWith(caches.match(r).then(m => { const net = fetch(r).then(res => put(V, r, res)).catch(() => m); return m || net; }));    // cache puis mise à jour
    }
    return;
  }
  if (u.hostname.endsWith('.supabase.co')) {
    if (u.pathname.startsWith('/storage/v1/object/public/')) e.respondWith(cacheFirst(r, IMG, 150));
    else if (PUBLIC_API.test(u.pathname + u.search)) e.respondWith(networkFirst(r, API, 3500, 80, true));
    return;
  }
  if (u.hostname === 'cdn.jsdelivr.net') e.respondWith(cacheFirst(r, LIB, 20));      // bibliothèque Supabase : utilisable hors connexion
});

// Notification affichée par l'application (ou un futur serveur Web Push) : ouvre la bonne page au clic
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { }
  // Application visible : la notification s'affiche déjà dans la page (temps réel), pas de doublon système
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.some(c => c.visibilityState === 'visible') ? null : self.registration.showNotification(d.titre || 'Pi-Shop', { body: d.texte || '', icon: U('assets/icons/icon-192.png'), badge: U('assets/icons/icon-192.png'), data: { url: d.url || U('') } })));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || U('');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const w = l.find(c => new URL(c.url).origin === location.origin); return w ? (w.navigate(url), w.focus()) : self.clients.openWindow(url); }));
});
