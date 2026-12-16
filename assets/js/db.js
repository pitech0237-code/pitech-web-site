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
// Message lisible quand le réseau est coupé ou trop lent
const friendly = m => /fetch|network|load failed|abort|timeout/i.test(m || '') ? 'Connexion indisponible : vérifiez votre réseau et réessayez' : m;
const noErr = r => { if (r?.erreur) throw new Error(r.erreur); return r; };
const ok = r => { if (r.error) throw new Error(friendly(r.error.message)); return r.data; };

/* ---------- Lecture légère : l'API REST de Supabase est appelée directement, sans charger supabase-js ----------
   supabase-js pèse plusieurs dizaines de Ko à télécharger et à analyser : on ne le charge que pour écrire, s'abonner
   ou rafraîchir une session. Un visiteur sans compte (ou une session encore valide) lit les données avec fetch. */
const stored = () => { try { const k = Object.keys(localStorage).find(x => /^sb-.+-auth-token$/.test(x)); return k ? JSON.parse(localStorage[k]) : null; } catch { return null; } };
// Jeton utilisable tel quel : clé publique (visiteur) ou session encore valide ; null = supabase-js doit rafraîchir la session
const bearer = () => { const s = stored(); if (!s) return C.SUPABASE_ANON_KEY; return s.access_token && s.expires_at * 1000 > Date.now() + 30000 ? s.access_token : null; };
const lightOn = () => C.LIGHT_READS !== false && CONFIGURED && !sbp && bearer() !== null;

const rest = token => {
  const base = `${C.SUPABASE_URL}/rest/v1`, H = { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` };
  // Appel avec délai maximal de 12 s et une nouvelle tentative (lectures uniquement : sans risque de doublon)
  const call = async (url, init = {}) => {
    for (let i = 0; ; i++) {
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 12000);
      try { const r = await fetch(url, { ...init, headers: { ...H, ...init.headers }, signal: ac.signal }); clearTimeout(timer); return r; }
      catch (e) { clearTimeout(timer); if (i) return { networkError: e }; await new Promise(r => setTimeout(r, 800)); }
    }
  };
  const parse = async r => {
    if (r.networkError) return { data: null, error: { message: 'network' } };
    const txt = await r.text(), j = txt ? JSON.parse(txt) : null;
    return r.ok ? { data: j, error: null } : { data: null, error: { message: j?.message || `Erreur ${r.status}` } };
  };
  class Q {
    constructor(t) { this.t = t; this.p = new URLSearchParams(); this.cols = '*'; this.o = []; }
    select(c = '*', o = {}) { this.cols = c; this.head = !!o.head; return this; }
    eq(k, v) { this.p.append(k, `eq.${v}`); return this; }
    in(k, a) { this.p.append(k, `in.(${a.map(x => `"${String(x).replace(/"/g, '\\"')}"`).join(',')})`); return this; }
    lte(k, v) { this.p.append(k, `lte.${v}`); return this; }
    or(s) { this.p.append('or', `(${s.replace(/%/g, '*')})`); return this; }
    order(c, { ascending = true } = {}) { this.o.push(`${c}.${ascending ? 'asc' : 'desc'}`); return this; }
    range(a, z) { this.p.set('offset', a); this.p.set('limit', z - a + 1); return this; }
    limit(n) { this.p.set('limit', n); return this; }
    maybeSingle() { this.one = 'maybe'; this.p.set('limit', 1); return this; }
    single() { this.one = 'single'; this.p.set('limit', 1); return this; }
    then(res, rej) { return this.run().then(res, rej); }
    async run() {
      const q = new URLSearchParams(this.p); q.set('select', this.cols); if (this.o.length) q.set('order', this.o.join(','));
      const url = `${base}/${this.t}?${q}`;
      if (this.head) {                                                 // comptage seul : l'en-tête Content-Range donne le total
        const r = await call(url, { method: 'HEAD', headers: { Prefer: 'count=exact' } });
        if (r.networkError || !r.ok) return { data: null, count: 0, error: { message: r.networkError ? 'network' : `Erreur ${r.status}` } };
        return { data: null, count: +(r.headers.get('content-range') || '').split('/')[1] || 0, error: null };
      }
      const res = await parse(await call(url));
      if (res.error || !this.one) return res;
      const row = res.data[0] ?? null;
      return this.one === 'single' && !row ? { data: null, error: { message: 'Aucun résultat' } } : { data: row, error: null };
    }
  }
  return {
    from: t => new Q(t),
    rpc: async (n, a = {}) => parse(await call(`${base}/rpc/${n}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) }))
  };
};
// Client pour les lectures : léger si possible, supabase-js sinon
const L = () => lightOn() ? Promise.resolve(rest(bearer())) : S();

const V = {
  // Lignes d'une table, les plus récentes d'abord ; page = { from, size } pour ne charger qu'une partie
  list: async (t, f = {}, page) => { const s = await L(); let q = s.from(t).select('*'); for (const k in f) q = q.eq(k, f[k]); q = q.order('cree_le', { ascending: false }); if (page) q = q.range(page.from, page.from + page.size - 1); return ok(await q); },
  // Lignes d'une table retrouvées par identifiant : { id: ligne } (noms à afficher dans une liste, sans charger toute la table)
  byId: async (t, ids) => { const u = [...new Set(ids.filter(Boolean))]; return u.length ? Object.fromEntries(ok(await (await L()).from(t).select('*').in('id', u)).map(x => [x.id, x])) : {}; },
  get: async (t, i) => ok(await (await L()).from(t).select('*').eq('id', i).maybeSingle()),
  add: async (t, r) => { ok(await (await S()).from(t).insert(r)); return r; },
  set: async (t, i, p) => ok(await (await S()).from(t).update(p).eq('id', i).select().single()),
  rpc: async (n, a = {}) => ok(await (await S()).rpc(n, a)),
  // Paramètre numérique du site (table parametres), avec valeur par défaut
  param: async (cle, d) => { const r = ok(await (await L()).from('parametres').select('valeur').eq('cle', cle).maybeSingle()); return r ? +r.valeur : d; },
  // Commission Pi-Shop (fraction, ex. 0.1), réglée par l'administrateur
  commission: async function () { return (await this.param('commission', 10)) / 100; },
  // Abonnement temps réel à une table ; cb reçoit la ligne modifiée (null si supprimée) et le type d'événement ; retourne la fonction de désabonnement
  sub: async (t, filter, cb) => { const s = await S(), ch = s.channel(`rt-${t}-${uid()}`).on('postgres_changes', { event: '*', schema: 'public', table: t, filter }, p => cb(p.eventType === 'DELETE' ? null : p.new, p.eventType)).subscribe(); return () => s.removeChannel(ch); },
  count: async (t, f = {}) => { let q = (await L()).from(t).select('id', { count: 'exact', head: true }); for (const k in f) q = q.eq(k, f[k]); const r = await q; ok(r); return r.count || 0; },
  // Enregistre le panier de l'utilisateur et retourne la date du serveur
  saveCart: async (id, items) => ok(await (await S()).from('paniers').upsert({ id, items }, { onConflict: 'id' }).select('maj_le').single()),
  upsert: async (t, r, on = 'id') => { ok(await (await S()).from(t).upsert(r, { onConflict: on })); },
  delMany: async (t, ids) => { if (ids.length) ok(await (await S()).from(t).delete().in('id', ids)); },
  del: async (t, i) => { ok(await (await S()).from(t).delete().eq('id', i)); },
  // Vues de la boutique (lecture seule) : recherche, filtres, tri et pagination exécutés côté serveur (peu de données sur le réseau)
  view: async (name, o = {}) => {
    const s = await L(); let q = s.from(name).select('*');
    for (const k in o.eq || {}) q = q.eq(k, o.eq[k]);
    for (const k in o.in || {}) q = q.in(k, o.in[k]);
    if (o.lte) q = q.lte('prix_actuel', o.lte);
    const t = String(o.q || '').replace(/[%,()*\\]/g, ' ').trim().slice(0, 60);
    if (t) q = q.or(`titre.ilike.%${t}%,description.ilike.%${t}%,lieu.ilike.%${t}%`);
    if (o.order) q = q.order(o.order, { ascending: !!o.asc });
    if (o.limit) q = q.range(o.from || 0, (o.from || 0) + o.limit - 1);
    return ok(await q);
  },
  detail: async id => ok(await (await L()).from('v_produit_detail').select('*').eq('id', id).maybeSingle()),
  recos: async n => ok(await (await L()).rpc('recommandations', { p_limite: n })) || [],
  avis: async id => ok(await (await L()).from('v_avis').select('*').eq('produit_id', id).order('cree_le', { ascending: false }).limit(20)),
  rate: async r => { ok(await (await S()).from('avis').upsert(r, { onConflict: 'produit_id,user_id' })); },
  seen: async id => { try { ok(await (await S()).rpc('enregistrer_vue', { p_produit: id })); } catch { } },
  slotLoad: async date => (ok(await (await L()).rpc('charge_creneaux', { p_date: date })) || []).reduce((o, r) => (o[r.creneau_id] = r.n, o), {}),
  create: async p => ok(await (await S()).rpc('creer_commande', { p })),
  track: async (ref, tel) => ok(await (await L()).rpc('suivi_commande', { p_ref: ref, p_tel: tel })),
  changeSlot: async (ref, tel, date, cid) => { noErr(ok(await (await S()).rpc('changer_creneau', { p_ref: ref, p_tel: tel, p_date: date, p_creneau: cid }))); },
  // Ces fonctions retournent { erreur } quand la commande est introuvable (la tentative est comptée côté base)
  cancel: async (ref, tel) => { noErr(ok(await (await S()).rpc('annuler_commande', { p_ref: ref, p_tel: tel }))); },
  modify: async (ref, tel, v) => noErr(ok(await (await S()).rpc('modifier_commande', { p_ref: ref, p_tel: tel, p_nom: v.nom, p_nouveau_tel: v.tel, p_adresse: v.adresse }))),
  setStatus: async (id, st) => { ok(await (await S()).rpc('maj_statut', { p_id: id, p_statut: st })); }
};
export const db = V;

/* ---------- Authentification ---------- */
export const auth = {
  // Profil de l'utilisateur connecté. Visiteur : null sans rien charger. Retour d'une connexion Google (?code=) : supabase-js termine l'échange.
  me: async () => {
    const back = /[?&]code=|access_token=/.test(location.search + location.hash);
    if (!sbp && C.LIGHT_READS !== false && CONFIGURED && !back) {
      const st = stored(); if (!st) return null;
      if (bearer() !== null && st.user?.id) return ok(await rest(bearer()).from('profils').select('*').eq('id', st.user.id).maybeSingle());
    }
    const s = await S(), { data: { session } } = await s.auth.getSession(); return session ? ok(await s.from('profils').select('*').eq('id', session.user.id).maybeSingle()) : null;
  },
  // Envoi du code : canal 'whatsapp' | 'sms' | 'email' (compte déjà existant uniquement)
  requestCode: async (id, ch) => { const s = await S(); ok(await s.auth.signInWithOtp({ ...id, options: { shouldCreateUser: false, ...(ch === 'whatsapp' ? { channel: 'whatsapp' } : {}) } })); },
  verify: async (id, ch, code) => { const s = await S(), type = ch === 'signup' ? (id.email ? 'signup' : 'sms') : ch === 'email' ? 'email' : 'sms'; ok(await s.auth.verifyOtp({ ...id, token: code, type })); return auth.me(); },
  password: async (id, pwd) => { ok(await (await S()).auth.signInWithPassword({ ...id, password: pwd })); return auth.me(); },
  signup: async ({ nom, id, pwd, role }) => { ok(await (await S()).auth.signUp({ ...id, password: pwd, options: { data: { nom, role } } })); },
  setPassword: async pwd => { ok(await (await S()).auth.updateUser({ password: pwd })); },
  google: async next => { const s = await S(); ok(await s.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: new URL('connexion.html', location.href).href.split('?')[0] + '?role=client' + (next ? '&next=' + encodeURIComponent(next) : '') } })); },
  logout: async () => { await (await S()).auth.signOut(); }
};

/* ---------- Photos produits : réduites et converties en WebP avant envoi (économie de données) ---------- */
const shrink = (file, max = 800) => new Promise((res, rej) => {
  const i = new Image(), u = URL.createObjectURL(file);
  i.onload = () => {
    const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
    // WebP quand le navigateur le sait encoder, sinon JPEG
    c.toBlob(w => w && w.type === 'image/webp' ? res(w) : c.toBlob(j => j ? res(j) : rej(new Error('Image illisible')), 'image/jpeg', .75), 'image/webp', .75);
  };
  i.onerror = () => rej(new Error('Image illisible')); i.src = u;
});
// Envoie la photo (800 px) et sa miniature (300 px, utilisée dans les listes) ; retourne { url, vignette }
export const upload = async file => {
  const [b, th] = await Promise.all([shrink(file), shrink(file, 300)]);
  const s = await S(), { data: { session } } = await s.auth.getSession(); if (!session) throw new Error('Session expirée : reconnectez-vous');
  const id = uid(), ext = b.type === 'image/webp' ? 'webp' : 'jpg', send = async (name, blob) => { ok(await s.storage.from('produits').upload(name, blob, { contentType: blob.type })); return s.storage.from('produits').getPublicUrl(name).data.publicUrl; };
  const dir = session.user.id, url = await send(`${dir}/${id}.${ext}`, b), vignette = await send(`${dir}/${id}-t.${th.type === 'image/webp' ? 'webp' : 'jpg'}`, th);
  return { url, vignette };
};
// Supprime une photo et sa miniature du stockage (silencieux si l'adresse n'est pas dans le bucket)
export const unlink = async (...urls) => {
  const names = urls.filter(Boolean).map(u => String(u).split('/produits/')[1]).filter(Boolean).map(decodeURIComponent);
  if (names.length) await (await S()).storage.from('produits').remove(names);
};

/* ---------- Preuves de paiement : bucket privé, image réduite en WebP ou PDF de 2 Mo maximum ---------- */
export const uploadProof = async file => {
  const s = await S(), { data: { session } } = await s.auth.getSession(); if (!session) throw new Error('Session expirée : reconnectez-vous');
  const pdf = file.type === 'application/pdf'; if (pdf && file.size > 2097152) throw new Error('PDF trop lourd (2 Mo maximum)');
  const b = pdf ? file : await shrink(file, 1400), n = `${session.user.id}/${uid()}.${pdf ? 'pdf' : b.type === 'image/webp' ? 'webp' : 'jpg'}`;
  ok(await s.storage.from('preuves').upload(n, b, { contentType: pdf ? 'application/pdf' : b.type }));
  return n;
};
// Adresse temporaire (5 minutes) pour consulter une preuve
export const proofUrl = async path => { const r = await (await S()).storage.from('preuves').createSignedUrl(path, 300); if (r.error) throw new Error(r.error.message); return r.data.signedUrl; };

/* ---------- Photo de profil : 256 px, WebP, un seul fichier par utilisateur (remplacé à chaque changement) ---------- */
export const uploadAvatar = async (file, userId) => {
  const b = await shrink(file, 256), s = await S(), n = `${userId}/avatar.${b.type === 'image/webp' ? 'webp' : 'jpg'}`;
  ok(await s.storage.from('avatars').upload(n, b, { contentType: b.type, upsert: true }));
  return `${s.storage.from('avatars').getPublicUrl(n).data.publicUrl}?v=${Date.now()}`;      // ?v= évite l'ancienne image en cache
};
