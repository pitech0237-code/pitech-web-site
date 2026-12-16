// Livraison : distances et temps estimés, liens Google Maps, partage de position du livreur, suivi en direct par le client.
import { db } from '../db.js';

const SPEED = { moto: 25, velo: 12, vélo: 12, voiture: 22 };   // vitesse moyenne en ville, km/h
const ROAD = 1.3;                                              // la route est plus longue que la ligne droite
const FLAG = 'pishop_partage';

/** Distance à vol d'oiseau en km (formule de haversine). */
export const km = (a, b) => {
  const r = x => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLn = r(b.lng - a.lng);
  return 12742 * Math.asin(Math.sqrt(Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLn / 2) ** 2));
};
/** Distance par la route et durée estimées entre deux points {lat, lng}. */
export const eta = (a, b, vehicule = '') => {
  const d = km(a, b) * ROAD, v = SPEED[Object.keys(SPEED).find(k => String(vehicule).toLowerCase().includes(k))] || 20;
  return { km: Math.round(d * 10) / 10, min: Math.max(1, Math.round(d / v * 60)) };
};
export const etaTxt = e => `≈ ${String(e.km).replace('.', ',')} km · ${e.min < 60 ? e.min + ' min' : Math.floor(e.min / 60) + ' h ' + String(e.min % 60).padStart(2, '0')}`;

/** Commandes triées dans l'ordre de passage : date, puis heure de début du créneau (debut = { idCréneau: 'HH:MM' }). */
export const tournee = (orders, debut = {}) => [...orders].sort((a, b) => (a.date_creneau || '').localeCompare(b.date_creneau || '') || (debut[a.creneau_id] || '').localeCompare(debut[b.creneau_id] || ''));

const where = o => o.lat != null ? `${o.lat},${o.lng}` : `${o.adresse || ''} ${o.zone || ''}`.trim();
/** Lien Google Maps : itinéraire vers le dernier arrêt, avec les autres en étapes (10 arrêts au plus). */
export const gmapsRoute = (stops, from) => {
  const s = stops.slice(0, 10), q = new URLSearchParams({ api: 1, destination: where(s[s.length - 1]), travelmode: 'driving' });
  if (from) q.set('origin', `${from.lat},${from.lng}`);
  if (s.length > 1) q.set('waypoints', s.slice(0, -1).map(where).join('|'));
  return 'https://www.google.com/maps/dir/?' + q;
};

/** Position actuelle de l'appareil. */
export const here = () => new Promise((res, rej) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), e => rej(new Error(e.code === 1 ? 'Autorisez la localisation pour calculer les distances' : 'Position indisponible')), { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 })
  : rej(new Error('Localisation non disponible sur cet appareil')));

/* ---------- Partage de position (livreur) : seulement pendant une livraison, page ouverte ---------- */
let watch = null, last = { t: 0, p: null };
export const sharing = () => watch !== null;
export function stopSharing() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; sessionStorage.removeItem(FLAG); }
export function startSharing(user) {
  if (watch !== null || !navigator.geolocation) return false;
  sessionStorage.setItem(FLAG, '1');
  watch = navigator.geolocation.watchPosition(async g => {
    const p = { lat: g.coords.latitude, lng: g.coords.longitude }, now = Date.now();
    if (now - last.t < 15000 || (last.p && now - last.t < 60000 && km(last.p, p) < .03)) return;   // pas d'envoi inutile
    last = { t: now, p };
    try { await db.upsert('positions_livreurs', [{ livreur_id: user.id, lat: p.lat, lng: p.lng, precision_m: Math.round(g.coords.accuracy), maj_le: new Date().toISOString() }], 'livreur_id'); }
    catch (x) { if (/row-level|policy/i.test(x.message)) stopSharing(); }   // plus de livraison en cours : la base refuse la position
  }, () => stopSharing(), { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  return true;
}
/** À appeler à chaque page livreur : reprend le partage après un changement de page, l'arrête s'il n'y a plus de livraison. */
export const syncSharing = (user, orders) => {
  const live = orders.some(x => x.statut === 'livraison');
  if (live && sessionStorage.getItem(FLAG)) startSharing(user); else if (!live) stopSharing();
};

/* ---------- Suivi par le client : position du livreur en direct, tant que la commande est « en livraison » ---------- */
export async function trackCourier(o, el) {
  if (!el || !o.livreur_id || o.statut !== 'livraison') return;
  const draw = p => {
    if (!p) { el.innerHTML = '<p class=mu>📍 La position du livreur n’est pas disponible pour le moment.</p>'; return; }
    const age = Math.round((Date.now() - new Date(p.maj_le)) / 60000), dest = o.lat != null ? { lat: o.lat, lng: o.lng } : null;
    el.innerHTML = `<p>🛵 <b>Votre livreur est en route</b>${dest ? ` — ${etaTxt(eta(p, dest))} de chez vous` : ''}<br><small class=mu>Position mise à jour ${age < 1 ? 'à l’instant' : 'il y a ' + age + ' min'}${age > 5 ? ' (ancienne)' : ''}</small> <a class="btn s o" href="https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}" target=_blank rel=noopener>Voir sur la carte</a></p>`;
  };
  try { draw((await db.view('positions_livreurs', { eq: { livreur_id: o.livreur_id } }))[0]); } catch { return; }
  const off = await db.sub('positions_livreurs', `livreur_id=eq.${o.livreur_id}`, draw).catch(() => null);
  addEventListener('pagehide', () => off?.(), { once: true });
}
