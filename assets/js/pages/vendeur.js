// Espace vendeur : produits, stock, commandes, statistiques, revenus, portefeuille.
import { $, C, R, db, esc, fcfa, fd, toast, badge, qs, log } from '../core.js';
import { tbl, stats, bars, last7, localDay, crud, field, readForm, editor, settings, notifPage } from '../ui.js';
import { upload } from '../db.js';
const M = () => $('#main');
const OPEN = ['attente', 'confirmee', 'preparation', 'livraison'];
// Lignes de commande du vendeur + commandes correspondantes
const data = async u => { const [l, c] = await Promise.all([db.list('lignes_commande', { vendeur_id: u.id }), db.list('commandes')]); const ids = new Set(l.map(x => x.commande_id)); return { l, c: c.filter(x => ids.has(x.id)) }; };

// Formulaire produit partagé (ajout / modification)
async function productForm(user, id) {
  const [cats, p] = await Promise.all([db.list('categories', { actif: true }), id ? db.get('produits', id) : null]);
  if (id && (!p || p.vendeur_id !== user.id)) { M().innerHTML = '<div class=card>Produit introuvable. <a href="produits.html">Mes produits</a></div>'; return; }
  const F = [{ k: 'titre', l: 'Titre', req: 1 }, { k: 'categorie', l: 'Catégorie', t: 'select', opts: cats.map(c => [c.slug, c.nom]) }, { k: 'description', l: 'Description', t: 'textarea' }, { k: 'prix', l: 'Prix (FCFA)', t: 'number', req: 1 }, { k: 'prix_promo', l: 'Prix promo (optionnel)', t: 'number' }, { k: 'stock', l: 'Stock', t: 'number', req: 1 }, { k: 'lieu', l: 'Quartier / lieu', req: 1 }, { k: 'image', l: 'URL de l’image (optionnel)', t: 'url' }, { k: 'actif', l: 'Visible dans la boutique', t: 'checkbox', d: true }];
  M().innerHTML = `<h1>${id ? 'Modifier' : 'Ajouter'} un produit</h1><form id=pf class=card>${F.map(f => field(f, p?.[f.k])).join('')}<label class=fl>Photo (envoyée réduite pour économiser les données)<input type=file id=im accept="image/*"></label><button class=btn>Enregistrer</button> <a class="btn o" href="produits.html">Annuler</a></form>`;
  $('#pf').onsubmit = async e => {
    e.preventDefault(); const v = readForm(e.target, F); const im = $('#im').files[0]; if (im) { try { v.image = await upload(im); } catch (x) { return toast(x.message); } }
    if (!v.prix_promo || v.prix_promo <= 0 || v.prix_promo >= v.prix) v.prix_promo = null;
    v.categorie = v.categorie || null; v.image = v.image || null;
    if (v.prix <= 0) return toast('Indiquez un prix supérieur à 0');
    try { id ? await db.set('produits', id, v) : await db.add('produits', { ...v, vendeur_id: user.id }); toast('Produit enregistré ✔'); setTimeout(() => location.href = 'produits.html', 600); } catch (x) { toast(x.message); }
  };
}

export const pages = {
  async dashboard({ user }) {
    const [p, { c }, v] = await Promise.all([db.list('produits', { vendeur_id: user.id }), data(user), db.get('vendeurs', user.id)]);
    M().innerHTML = `<h1>${esc(v?.boutique || 'Ma boutique')}</h1>${stats([['Produits actifs', p.filter(x => x.actif).length], ['Stock faible (< 5)', p.filter(x => x.stock < 5).length], ['Commandes en cours', c.filter(x => OPEN.includes(x.statut)).length], ['Solde du portefeuille', fcfa(v?.solde)]])}<div class=ac><a class=btn href="produit-ajouter.html">+ Ajouter un produit</a><a class="btn o" href="commandes.html">Voir les commandes</a></div>`;
  },
  produits({ user }) {
    crud({ title: 'Mes produits', table: 'produits', del: true, addHref: 'produit-ajouter.html', rows: () => db.list('produits', { vendeur_id: user.id }), acts: r => [['m', 'Modifier', `produit-modifier.html?id=${encodeURIComponent(r.id)}`]], cols: [['Produit', r => esc(r.titre)], ['Prix', r => fcfa(r.prix_promo || r.prix)], ['Stock', r => r.stock], ['Visible', r => r.actif ? 'Oui' : 'Non']] });
  },
  ajouter: ({ user }) => productForm(user),
  modifier: ({ user }) => productForm(user, qs('id')),
  stock({ user }) {
    crud({
      title: 'Gestion du stock', table: 'produits', rows: () => db.list('produits', { vendeur_id: user.id }),
      cols: [['Produit', r => esc(r.titre)], ['Stock', r => `<input type=number min=0 data-s="${esc(r.id)}" value="${r.stock}" style="width:6rem" aria-label="Stock">`]],
      acts: () => [['save', 'Mettre à jour']], on: { async save(r) { await db.set('produits', r.id, { stock: Math.max(0, +$(`[data-s="${r.id}"]`).value || 0) }); toast('Stock mis à jour ✔'); } }
    });
  },
  async commandes({ user }) {
    const el = M();
    crud({
      title: 'Commandes à traiter', table: 'commandes',
      rows: async () => { const { l, c } = await data(user); return c.map(o => ({ ...o, mes: l.filter(x => x.commande_id === o.id) })); },
      cols: [['Commande', r => esc(r.ref)], ['Date', r => fd(r.cree_le)], ['Client', r => `${esc(r.nom)}<br><small>${esc(r.tel)}</small>`], ['Mes articles', r => r.mes.map(x => `${x.qte}× ${esc(x.titre)}`).join('<br>')], ['Statut', r => badge(r.statut)]],
      acts: r => r.statut === 'confirmee' ? [['prep', 'Marquer en préparation']] : [],
      on: { async prep(r) { await db.setStatus(r.id, 'preparation'); toast('Commande en préparation ✔'); } }
    }, el);
  },
  async statistiques({ user }) {
    const { l, c } = await data(user), days = last7(), done = new Set(c.filter(x => x.statut === 'livree').map(x => x.id));
    const byDay = days.map(d => l.filter(x => done.has(x.commande_id) && localDay(new Date(c.find(o => o.id === x.commande_id).cree_le)) === d).reduce((s, x) => s + x.prix * x.qte, 0));
    const top = {}; l.filter(x => done.has(x.commande_id)).forEach(x => top[x.titre] = (top[x.titre] || 0) + x.qte);
    M().innerHTML = `<h1>Statistiques</h1>${stats([['Commandes', c.length], ['Livrées', done.size], ['Chiffre d’affaires (livré)', fcfa(byDay.reduce((a, b) => a + b, 0))]])}<div class=card><h2>Ventes des 7 derniers jours</h2>${bars(days.map(d => d.slice(5)), byDay)}</div><h2>Meilleures ventes</h2>${tbl(['Produit', 'Quantité vendue'], Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, q]) => [esc(t), q]))}`;
  },
  async revenus({ user }) {
    const { l, c } = await data(user), done = new Map(c.filter(x => x.statut === 'livree').map(x => [x.id, x])), rows = l.filter(x => done.has(x.commande_id));
    const brut = rows.reduce((s, x) => s + x.prix * x.qte, 0), net = rows.reduce((s, x) => s + Math.floor(x.prix * x.qte * (1 - C.COMMISSION)), 0);
    M().innerHTML = `<h1>Revenus</h1>${stats([['Ventes livrées', fcfa(brut)], [`Commission (${C.COMMISSION * 100} %)`, fcfa(brut - net)], ['Net à percevoir', fcfa(net)]])}${tbl(['Commande', 'Date', 'Article', 'Montant', 'Net'], rows.map(x => [esc(done.get(x.commande_id).ref), fd(done.get(x.commande_id).cree_le), `${x.qte}× ${esc(x.titre)}`, fcfa(x.prix * x.qte), fcfa(Math.floor(x.prix * x.qte * (1 - C.COMMISSION)))]))}`;
  },
  async portefeuille({ user }) {
    const draw = async () => {
      const [v, r] = await Promise.all([db.get('vendeurs', user.id), db.list('retraits', { vendeur_id: user.id })]);
      const dispo = (v?.solde || 0) - r.filter(x => x.statut === 'attente').reduce((s, x) => s + x.montant, 0);
      M().innerHTML = `<h1>Portefeuille</h1>${stats([['Solde', fcfa(v?.solde)], ['Disponible au retrait', fcfa(dispo)]])}<form id=rf class=card>${field({ k: 'montant', l: 'Montant à retirer (FCFA)', t: 'number', req: 1 })}<button class=btn>Demander un retrait</button></form><h2>Historique des retraits</h2>${tbl(['Date', 'Montant', 'Statut'], r.map(x => [fd(x.cree_le), fcfa(x.montant), badge(x.statut)]))}`;
      $('#rf').onsubmit = async e => {
        e.preventDefault(); const m = +e.target.montant.value;
        if (m <= 0 || m > dispo) return toast('Montant invalide ou supérieur au solde disponible');
        try { await db.add('retraits', { vendeur_id: user.id, montant: m, statut: 'attente' }); toast('Demande envoyée ✔'); draw(); } catch (x) { toast(x.message); }
      };
    };
    draw();
  },
  notifications: ({ user }) => notifPage(user),
  async parametres({ user }) {
    const v = await db.get('vendeurs', user.id);
    editor('Paramètres de la boutique', [{ table: 'profils', id: user.id, data: user, fields: [{ k: 'nom', l: 'Nom du responsable', req: 1 }, { k: 'tel', l: 'Téléphone', t: 'tel' }] }, { table: 'vendeurs', id: user.id, data: v || {}, fields: [{ k: 'boutique', l: 'Nom de la boutique', req: 1 }, { k: 'whatsapp', l: 'Numéro WhatsApp de la boutique', t: 'tel' }, { k: 'lieu', l: 'Quartier / lieu' }] }]);
    M().insertAdjacentHTML('beforeend', '<p><a class=btn href="#" id=th2>Préférences et déconnexion</a></p>');
    $('#th2').onclick = e => { e.preventDefault(); settings(); };
  }
};
