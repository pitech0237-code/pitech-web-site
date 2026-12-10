// Service worker Pi-Shop : application utilisable hors connexion (pages déjà visitées + page de secours),
// ressources statiques « cache puis mise à jour », pages réseau d'abord. Les appels Supabase ne sont jamais interceptés.
// Tous les chemins sont relatifs à l'emplacement du site (racine d'un domaine ou sous-dossier).
const V = 'pishop-v2.2';
const U = p => new URL(p, self.registration.scope).href;
const PRE = ['', 'offline.html', 'manifest.json',
  'assets/css/main.css', 'assets/js/theme.js', 'assets/js/main.js', 'assets/js/config.js', 'assets/js/db.js', 'assets/js/core.js', 'assets/js/ui.js',
  ...['boutique', 'auth', 'info', 'client', 'vendeur', 'livreur', 'admin'].map(a => `assets/js/pages/${a}.js`),
  'assets/images/logo.svg', 'assets/images/produit.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(PRE.map(U)))); });   // pas de skipWaiting automatique : la page propose « Actualiser »
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });

const store = (r, res) => { if (res && res.ok && res.type === 'basic') { const c = res.clone(); caches.open(V).then(k => k.put(r, c)); } return res; };

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.href === U('sw.js') || r.headers.has('range')) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => store(r, res)).catch(async () => (await caches.match(r)) || (await caches.match(U('offline.html')))));
    return;
  }
  if (u.href.startsWith(U('assets/')) || u.href === U('manifest.json')) {
    e.respondWith(caches.match(r).then(m => {
      const net = fetch(r).then(res => store(r, res)).catch(() => m);
      return m || net;
    }));
  }
});

// Notification affichée par l'application (ou un futur serveur Web Push) : ouvre la bonne page au clic
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { }
  e.waitUntil(self.registration.showNotification(d.titre || 'Pi-Shop', { body: d.texte || '', icon: U('assets/icons/icon-192.png'), badge: U('assets/icons/icon-192.png'), data: { url: d.url || U('') } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || U('');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const w = l.find(c => new URL(c.url).origin === location.origin); return w ? (w.navigate(url), w.focus()) : self.clients.openWindow(url); }));
});
