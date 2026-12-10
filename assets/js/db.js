// Couche d'accès aux données : Supabase (tables + fonctions SQL du dossier /supabase).
import { CONFIG as C } from './config.js';
export const CONFIGURED = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY);
const uid = () => crypto.randomUUID();

// Numéro au format international (Cameroun : 9 chiffres -> 237...)
export const pn = v => { const d = String(v || '').replace(/\D/g, ''); return d.length === 9 ? '237' + d : d; };
export const intl = pn;
// Identifiant saisi -> { email } ou { phone }
export const ident = v => String(v).includes('@') ? { email: String(v).trim().toLowerCase() } : { phone: '+' + pn(v) };

// Client Supabase créé une seule fois (promesse partagée) ; version figée pour éviter une mise à jour surprise en production
let sbp;
const S = () => { if (!CONFIGURED) return Promise.reject(new Error('Site non configuré : renseignez SUPABASE_URL et SUPABASE_ANON_KEY dans assets/js/config.js')); return sbp || (sbp = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm').then(m => m.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } }))); };
const ok = r => { if (r.error) throw new Error(r.error.message); return r.data; };

const V = {
  list: async (t, f = {}) => { const s = await S(); let q = s.from(t).select('*'); for (const k in f) q = q.eq(k, f[k]); return ok(await q.order('cree_le', { ascending: false })); },
  get: async (t, i) => ok(await (await S()).from(t).select('*').eq('id', i).maybeSingle()),
  add: async (t, r) => { ok(await (await S()).from(t).insert(r)); return r; },
  set: async (t, i, p) => ok(await (await S()).from(t).update(p).eq('id', i).select().single()),
  del: async (t, i) => { ok(await (await S()).from(t).delete().eq('id', i)); },
  slotLoad: async date => (ok(await (await S()).rpc('charge_creneaux', { p_date: date })) || []).reduce((o, r) => (o[r.creneau_id] = r.n, o), {}),
  create: async p => ok(await (await S()).rpc('creer_commande', { p })),
  track: async (ref, tel) => ok(await (await S()).rpc('suivi_commande', { p_ref: ref, p_tel: tel })),
  changeSlot: async (ref, tel, date, cid) => { ok(await (await S()).rpc('changer_creneau', { p_ref: ref, p_tel: tel, p_date: date, p_creneau: cid })); },
  setStatus: async (id, st) => { ok(await (await S()).rpc('maj_statut', { p_id: id, p_statut: st })); }
};
export const db = V;

/* ---------- Authentification ---------- */
export const auth = {
  me: async () => { const s = await S(), { data: { session } } = await s.auth.getSession(); return session ? ok(await s.from('profils').select('*').eq('id', session.user.id).maybeSingle()) : null; },
  // Envoi du code : canal 'whatsapp' | 'sms' | 'email' (compte déjà existant uniquement)
  requestCode: async (id, ch) => { const s = await S(); ok(await s.auth.signInWithOtp({ ...id, options: { shouldCreateUser: false, ...(ch === 'whatsapp' ? { channel: 'whatsapp' } : {}) } })); },
  verify: async (id, ch, code) => { const s = await S(), type = ch === 'signup' ? (id.email ? 'signup' : 'sms') : ch === 'email' ? 'email' : 'sms'; ok(await s.auth.verifyOtp({ ...id, token: code, type })); return auth.me(); },
  password: async (id, pwd) => { ok(await (await S()).auth.signInWithPassword({ ...id, password: pwd })); return auth.me(); },
  signup: async ({ nom, id, pwd, role }) => !!ok(await (await S()).auth.signUp({ ...id, password: pwd, options: { data: { nom, role } } })).session,  // true = session déjà ouverte
  setPassword: async pwd => { ok(await (await S()).auth.updateUser({ password: pwd })); },
  google: async next => { const s = await S(); ok(await s.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: new URL('connexion.html', location.href).href.split('?')[0] + '?role=client' + (next ? '&next=' + encodeURIComponent(next) : '') } })); },
  logout: async () => { await (await S()).auth.signOut(); }
};

/* ---------- Photos produits : réduites avant envoi (économie de données) ---------- */
const shrink = (file, max = 640) => new Promise((res, rej) => {
  const i = new Image(), u = URL.createObjectURL(file);
  i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('Image illisible')), 'image/jpeg', .72); };
  i.onerror = () => rej(new Error('Image illisible')); i.src = u;
});
export const upload = async file => {
  const b = await shrink(file);
  const s = await S(), { data: { session } } = await s.auth.getSession(); if (!session) throw new Error('Session expirée : reconnectez-vous');
  const n = `${session.user.id}/${uid()}.jpg`;
  ok(await s.storage.from('produits').upload(n, b, { contentType: 'image/jpeg' }));
  return s.storage.from('produits').getPublicUrl(n).data.publicUrl;
};
