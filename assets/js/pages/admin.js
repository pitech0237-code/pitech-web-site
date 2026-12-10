// Espace administrateur : utilisateurs, catalogue, commandes, paiements, statistiques, journal, paramètres.
import { $, R, db, esc, fcfa, fd, toast, badge, ST, log, qs, wa } from '../core.js';
import { tbl, stats, bars, last7, localDay, crud, settings, orderHtml, bindOrder, notifPage } from '../ui.js';
const M = () => $('#main');
const people = async () => Object.fromEntries((await db.list('profils')).map(p => [p.id, p]));
const nom = (P, id) => esc(P[id]?.nom || '—');
const div = (...ids) => { M().innerHTML = ids.map(i => `<div id=${i}></div>`).join(''); return ids.map(i => $('#' + i)); };

// Liste d'utilisateurs filtrable par rôle, avec validation / suspension
const users = (user, role, title) => crud({
  title, table: 'profils', del: false,
  rows: async () => (await db.list('profils')).filter(p => !role || p.role === role),
  cols: [['Nom', r => esc(r.nom)], ['Téléphone', r => esc(r.tel || '')], ['E-mail', r => esc(r.email || '')], ['Rôle', r => esc(r.role)], ['Statut', r => badge(r.statut)], ['Inscrit le', r => fd(r.cree_le)]],
  acts: r => [...(r.statut !== 'actif' ? [['ok', r.statut === 'en_attente' ? 'Valider' : 'Réactiver']] : []), ...(r.statut !== 'suspendu' && r.id !== user.id ? [['sus', 'Suspendre']] : [])],
  on: { async ok(r) { await db.set('profils', r.id, { statut: 'actif' }); await db.add('notifications', { user_id: r.id, titre: 'Compte activé', texte: 'Votre compte Pi-Shop est actif.', lu: false }); log(user, 'Activation', r.nom); toast('Compte activé ✔'); }, async sus(r) { await db.set('profils', r.id, { statut: 'suspendu' }); log(user, 'Suspension', r.nom); toast('Compte suspendu'); } }
});

export const pages = {
  async dashboard() {
    const [P, o, pay] = await Promise.all([people(), db.list('commandes'), db.list('paiements')]), u = Object.values(P);
    M().innerHTML = `<h1>Tableau de bord</h1>${stats([['Clients', u.filter(x => x.role === 'client').length], ['Vendeurs', u.filter(x => x.role === 'vendeur').length], ['Livreurs', u.filter(x => x.role === 'livreur').length], ['À valider', u.filter(x => x.statut === 'en_attente').length], ['Commandes', o.length], ['Commandes en attente', o.filter(x => x.statut === 'attente').length], ['Paiements à vérifier', pay.filter(x => x.statut === 'attente' && x.type === 'acompte').length], ['CA livré', fcfa(o.filter(x => x.statut === 'livree').reduce((s, x) => s + x.total, 0))]])}<h2>Dernières commandes</h2>${tbl(['Commande', 'Client', 'Total', 'Statut'], o.slice(0, 6).map(x => [esc(x.ref), esc(x.nom), fcfa(x.total), badge(x.statut)]))}`;
  },
  utilisateurs: ({ user }) => users(user, null, 'Tous les utilisateurs'),
  clients: ({ user }) => users(user, 'client', 'Clients'),
  vendeurs: ({ user }) => users(user, 'vendeur', 'Vendeurs'),
  livreurs: ({ user }) => users(user, 'livreur', 'Livreurs'),
  async produits({ user }) {
    const V = Object.fromEntries((await db.list('vendeurs')).map(v => [v.id, v.boutique]));
    crud({
      title: 'Produits', table: 'produits', del: true, rows: () => db.list('produits'),
      cols: [['Produit', r => esc(r.titre)], ['Boutique', r => esc(V[r.vendeur_id] || '—')], ['Prix', r => fcfa(r.prix_promo || r.prix)], ['Stock', r => r.stock], ['Visible', r => badge(r.actif ? 'actif' : 'suspendu')]],
      acts: r => [['t', r.actif ? 'Masquer' : 'Afficher']], on: { async t(r) { await db.set('produits', r.id, { actif: !r.actif }); log(user, 'Produit ' + (r.actif ? 'masqué' : 'affiché'), r.titre); } }
    });
  },
  categories: ({ user }) => crud({
    title: 'Catégories', table: 'categories', rows: () => db.list('categories'),
    fields: [{ k: 'nom', l: 'Nom', req: 1 }, { k: 'slug', l: 'Identifiant (minuscules, sans espace)', req: 1 }, { k: 'actif', l: 'Active', t: 'checkbox', d: true }],
    cols: [['Nom', r => esc(r.nom)], ['Identifiant', r => esc(r.slug)], ['Active', r => badge(r.actif ? 'actif' : 'suspendu')]]
  }),
  async commandes({ user }) {
    const livreurs = (await db.list('profils')).filter(p => p.role === 'livreur' && p.statut === 'actif');
    crud({
      title: 'Commandes', table: 'commandes', rows: () => db.list('commandes'),
      cols: [['Commande', r => `${esc(r.ref)}<br><small>${fd(r.cree_le)}</small>`], ['Client', r => `${esc(r.nom)}<br><small>${esc(r.tel)}</small>`], ['Total', r => fcfa(r.total)], ['Statut', r => badge(r.statut)],
        ['Livreur', r => `<select data-l="${esc(r.id)}" aria-label="Livreur"><option value="">—</option>${livreurs.map(l => `<option value="${esc(l.id)}"${l.id === r.livreur_id ? ' selected' : ''}>${esc(l.nom)}</option>`).join('')}</select>`],
        ['Changer le statut', r => `<select data-s="${esc(r.id)}" aria-label="Statut">${['attente', 'confirmee', 'preparation', 'livraison', 'livree', 'annulee'].map(s => `<option value="${s}"${s === r.statut ? ' selected' : ''}>${ST[s]}</option>`).join('')}</select>`]],
      acts: r => [['d', 'Détail', 'commande-detail.html?id=' + encodeURIComponent(r.id)], ['save', 'Appliquer']],
      on: {
        async save(r) {
          const l = $(`[data-l="${r.id}"]`).value, s = $(`[data-s="${r.id}"]`).value;
          if (l !== (r.livreur_id || '')) { await db.set('commandes', r.id, { livreur_id: l || null }); if (l) await db.add('notifications', { user_id: l, titre: 'Nouvelle livraison', texte: r.ref, lu: false }); }
          if (s !== r.statut) await db.setStatus(r.id, s);
          log(user, 'Commande mise à jour', r.ref); toast('Commande mise à jour ✔');
        }
      }
    });
  },
  async paiements({ user }) {
    const [a, b] = div('pa', 'pr'), P = await people(); let C = {};
    await crud({
      title: 'Paiements', table: 'paiements', del: false,
      rows: async () => { C = Object.fromEntries((await db.list('commandes')).map(c => [c.id, c])); return db.list('paiements'); },
      cols: [['Commande', r => esc(C[r.commande_id]?.ref || '—')], ['Type', r => r.type === 'acompte' ? `Acompte${C[r.commande_id]?.taux_acompte ? ` (${C[r.commande_id].taux_acompte} %)` : ''}` : 'Solde (livraison)'], ['Montant', r => fcfa(r.montant)], ['Moyen', r => esc(r.moyen)], ['Payeur / réf.', r => `${esc(r.payeur || '')}<br><small>${esc(r.ref_tx || '')}</small>`], ['Statut', r => badge(r.statut)], ['Reçu', r => r.statut === 'paye' ? esc(r.recu) : '—']],
      acts: r => r.statut === 'attente' && r.type === 'acompte' ? [['ok', 'Valider'], ['no', 'Refuser']] : [],
      on: {
        async ok(r) {
          await db.set('paiements', r.id, { statut: 'paye' }); const c = C[r.commande_id];
          if (r.type === 'acompte' && c?.statut === 'attente') { await db.setStatus(c.id, 'confirmee'); if (c.client_id) await db.add('notifications', { user_id: c.client_id, titre: 'Commande ' + c.ref, texte: 'Acompte reçu : commande confirmée', lu: false }); }
          log(user, 'Paiement validé', r.recu); toast('Paiement validé ✔');
        },
        async no(r) { await db.set('paiements', r.id, { statut: 'echec' }); log(user, 'Paiement refusé', r.recu); }
      }
    }, a);
    await crud({
      title: 'Retraits vendeurs', table: 'retraits', del: false, rows: () => db.list('retraits'),
      cols: [['Vendeur', r => nom(P, r.vendeur_id)], ['Montant', r => fcfa(r.montant)], ['Date', r => fd(r.cree_le)], ['Statut', r => badge(r.statut)]],
      acts: r => r.statut === 'attente' ? [['ok', 'Payé'], ['no', 'Refuser']] : [],
      on: {
        async ok(r) { const v = await db.get('vendeurs', r.vendeur_id); if (!v || v.solde < r.montant) throw new Error('Solde vendeur insuffisant'); await db.set('vendeurs', v.id, { solde: v.solde - r.montant }); await db.set('retraits', r.id, { statut: 'paye' }); log(user, 'Retrait payé', r.montant); },
        async no(r) { await db.set('retraits', r.id, { statut: 'refuse' }); }
      }
    }, b);
  },
  async detail() {
    const o = (await db.list('commandes')).find(x => x.id === qs('id'));
    if (!o) { M().innerHTML = '<div class=card>Commande introuvable. <a href="commandes.html">Commandes</a></div>'; return; }
    const load = async () => { const f = await db.track(o.ref, o.tel); M().innerHTML = `<p><a href="commandes.html">← Commandes</a></p>${orderHtml(f)}`; bindOrder(f, o.tel, load); };
    load();
  },
  messages: () => crud({ title: 'Messages reçus', table: 'messages', del: true, rows: () => db.list('messages'), acts: r => r.tel ? [['w', 'Répondre sur WhatsApp', wa(r.tel, 'Bonjour ' + (r.nom || '') + ', Pi-Shop vous répond : ')]] : [], cols: [['Date', r => fd(r.cree_le)], ['De', r => `${esc(r.nom || '—')}<br><small>${esc(r.tel || '')}</small>`], ['Message', r => esc(r.texte)]] }),
  notifications: ({ user }) => notifPage(user),
  async statistiques() {
    const o = await db.list('commandes'), days = last7(), done = o.filter(x => x.statut === 'livree');
    M().innerHTML = `<h1>Statistiques</h1>${stats([['Commandes', o.length], ['Livrées', done.length], ['Annulées', o.filter(x => x.statut === 'annulee').length], ['CA livré', fcfa(done.reduce((s, x) => s + x.total, 0))]])}<div class=card><h2>Commandes des 7 derniers jours</h2>${bars(days.map(d => d.slice(5)), days.map(d => o.filter(x => localDay(new Date(x.cree_le)) === d).length), v => v + ' commande(s)')}</div><h2>Par statut</h2>${tbl(['Statut', 'Nombre'], Object.keys(ST).slice(0, 6).map(s => [badge(s), o.filter(x => x.statut === s).length]))}`;
  },
  async journal() {
    const [j, P] = await Promise.all([db.list('journal'), people()]);
    M().innerHTML = `<h1>Journal d’activité</h1>${tbl(['Date', 'Utilisateur', 'Action', 'Détail'], j.slice(0, 200).map(x => [fd(x.cree_le), nom(P, x.user_id), esc(x.action), esc(x.detail || '')]))}`;
  },
  async parametres({ user }) {
    const [a, b, c] = div('pz', 'pc', 'ps');
    await crud({ title: 'Zones et frais de livraison', table: 'zones', rows: () => db.list('zones'), fields: [{ k: 'libelle', l: 'Zone', req: 1 }, { k: 'frais', l: 'Frais (FCFA)', t: 'number', req: 1 }, { k: 'actif', l: 'Active', t: 'checkbox', d: true }], cols: [['Zone', r => esc(r.libelle)], ['Frais', r => fcfa(r.frais)], ['Active', r => badge(r.actif ? 'actif' : 'suspendu')]] }, a);
    await crud({ title: 'Créneaux de livraison', table: 'creneaux', rows: async () => (await db.list('creneaux')).sort((x, y) => x.debut.localeCompare(y.debut)), fields: [{ k: 'libelle', l: 'Libellé', req: 1, ph: '08:00 – 10:00' }, { k: 'debut', l: 'Début (HH:MM)', req: 1, ph: '08:00' }, { k: 'fin', l: 'Fin (HH:MM)', req: 1, ph: '10:00' }, { k: 'max', l: 'Commandes max par créneau', t: 'number', req: 1, d: 6 }, { k: 'actif', l: 'Actif', t: 'checkbox', d: true }], cols: [['Créneau', r => esc(r.libelle)], ['Max', r => r.max], ['Actif', r => badge(r.actif ? 'actif' : 'suspendu')]] }, b);
    const m = M(); const p = document.createElement('div'); p.id = 'pref'; m.append(p);
    p.innerHTML = '<div class=card><a class=btn href="#" id=pf>Préférences et déconnexion</a></div>';
    $('#pf').onclick = e => { e.preventDefault(); settings(); };
  }
};
