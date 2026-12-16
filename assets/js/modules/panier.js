// Panier synchronisé : le panier d'un client connecté est enregistré sur Supabase et retrouvé sur ses autres appareils.
// Dates comparées = dates du serveur uniquement (les horloges des téléphones ne sont pas fiables).
import { cart, db } from '../core.js';

const KEY = 'pishop_cart_sync', DIRTY = 'pishop_cart_dirty';
const last = user => { try { const s = JSON.parse(localStorage[KEY] || '{}'); return s.u === user.id ? new Date(s.t) : null; } catch { return null; } };
// Réunit deux paniers : une ligne identique garde la plus grande quantité
const merge = (a, b) => { const m = new Map(a.map(x => [x.k, x])); b.forEach(x => { const y = m.get(x.k); m.set(x.k, y ? { ...y, qte: Math.max(y.qte, x.qte) } : x); }); return [...m.values()]; };

async function push(user) {
  const r = await db.saveCart(user.id, cart.get());
  localStorage[KEY] = JSON.stringify({ u: user.id, t: r.maj_le }); localStorage.removeItem(DIRTY);
}

/** À appeler au chargement d'une page client : récupère le panier du serveur, puis l'envoie à chaque modification. */
export async function syncCart(user) {
  const s = await db.get('paniers', user.id).catch(() => null), t = last(user), dirty = !!localStorage[DIRTY];
  if (!s) { if (cart.get().length) await push(user).catch(() => { }); }
  else if (!t) { cart.set(merge(s.items, cart.get())); await push(user).catch(() => { }); }                 // premier appareil connu : on réunit
  else if (new Date(s.maj_le) > t) { cart.set(dirty ? merge(s.items, cart.get()) : s.items); if (dirty) await push(user).catch(() => { }); }   // un autre appareil a modifié le panier
  else if (dirty) await push(user).catch(() => { });                                                          // modifications faites hors ligne
  let timer; const later = () => { clearTimeout(timer); timer = setTimeout(() => push(user).catch(() => { }), 1500); };
  addEventListener('pishop:cart', () => { localStorage[DIRTY] = '1'; later(); });
  addEventListener('online', () => { if (localStorage[DIRTY]) later(); });
}
