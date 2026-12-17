// Espace administrateur : utilisateurs, catalogue (catégories, marques, boutiques, avis), commandes, paiements, statistiques, journal, paramètres.
import { proofUrl } from '../db.js';
import { $, R, db, esc, fcfa, fd, toast, badge, ST, log, qs, wa, prodCell } from '../core.js';
import { tbl, stats, bars, last7, localDay, crud, settings, orderHtml, bindOrder, notifPage } from '../ui.js';
const M = () => $('#main');
const SIZE = 50;                                        // lignes par page dans les listes
const nom = (P, id) => esc(P[id]?.nom || '—');
const div = (...ids) => { M().innerHTML = ids.map(i => `<div id=${i}></div>`).join(''); return ids.map(i => $('#' + i)); };

// Liste d'utilisateurs filtrable par rôle, avec validation / suspension
const users = (user, role, title) => {
  let V = null;                                          // soldes et boutiques des vendeurs de la page
  return crud({
  title, table: 'profils', del: false, size: SIZE,
  rows: async (f, s) => { const l = await db.list('profils', role ? { role } : {}, { from: f, size: s }); if (role === 'vendeur') V = await db.byId('vendeurs', l.map(x => x.id)); return l; },
  cols: [['Nom', r => esc(r.nom)], ['Téléphone', r => esc(r.tel || '')], ['E-mail', r => esc(r.email || '')], ...(role === 'vendeur' ? [['Boutique', r => esc(V?.[r.id]?.boutique || '—')], ['Solde', r => fcfa(V?.[r.id]?.solde)]] : [['Rôle', r => esc(r.role)]]), ['Statut', r => badge(r.statut)], ['Inscrit le', r => fd(r.cree_le)]],
  acts: r => [...(r.statut !== 'actif' ? [['ok', r.statut === 'en_attente' ? 'Valider' : 'Réactiver']] : []), ...(r.statut !== 'suspendu' && r.id !== user.id ? [['sus', 'Suspendre']] : [])],
  on: { async ok(r) { await db.set('profils', r.id, { statut: 'actif' }); await db.add('notifications', { user_id: r.id, titre: 'Compte activé', texte: 'Votre compte Pi-Shop est actif.', lu: false }); toast('Compte activé ✔'); }, async sus(r) { await db.set('profils', r.id, { statut: 'suspendu' }); toast('Compte suspendu'); } }
  });
};

// Paramètre numérique du site (en %), modifiable par l'administrateur
async function param(user, { cle, titre, aide, max, def }) {
  const v = await db.param(cle, def), f = document.createElement('form'); f.className = 'card'; M().append(f);
  f.innerHTML = `<h2>${titre}</h2><p class=mu>${aide}</p><label class=fl>${titre} (%)<input name=v type=number min=0 max=${max} step=0.5 value="${v}" required></label><button class=btn>Enregistrer</button>`;
  f.onsubmit = async e => {
    e.preventDefault(); const n = +f.v.value; if (!(n >= 0 && n <= max)) return toast(`Indiquez une valeur entre 0 et ${max} %`);
    try { await db.upsert('parametres', [{ cle, valeur: String(n), maj_le: new Date().toISOString() }], 'cle'); toast('Enregistré ✔'); } catch (x) { toast(x.message); }
  };
}

export const pages = {
  async dashboard() {
    const [s, o] = await Promise.all([db.rpc('stats_admin'), db.view('commandes', { order: 'cree_le', limit: 6 })]), u = s.utilisateurs, c = s.commandes;
    M().innerHTML = `<h1>Tableau de bord</h1>${stats([['Clients', u.client || 0], ['Vendeurs', u.vendeur || 0], ['Livreurs', u.livreur || 0], ['Comptes à valider', s.a_valider], ['Commandes en attente', c.attente || 0], ['Paiements à vérifier', s.paiements_a_verifier], ['Retraits à payer', s.retraits_en_attente], ['Stock faible (< 5)', s.stock_faible], ['CA livré', fcfa(s.ca_livre)], ['Commission estimée', fcfa(s.commission)]])}<h2>Dernières commandes</h2>${tbl(['Commande', 'Client', 'Total', 'Statut'], o.map(x => [esc(x.ref), esc(x.nom), fcfa(x.total), badge(x.statut)]))}`;
  },
  utilisateurs: ({ user }) => users(user, null, 'Tous les utilisateurs'),
  clients: ({ user }) => users(user, 'client', 'Clients'),
  vendeurs: ({ user }) => users(user, 'vendeur', 'Vendeurs'),
  livreurs: ({ user }) => users(user, 'livreur', 'Livreurs'),
  async produits({ user }) {
    let B = {}, K = {};                                    // boutiques et marques des produits de la page
    crud({
      title: 'Produits', table: 'produits', del: true, size: SIZE,
      rows: async (f, s) => { const l = await db.list('produits', {}, { from: f, size: s }); [B, K] = await Promise.all([db.byId('boutiques', l.map(x => x.boutique_id)), db.byId('marques', l.map(x => x.marque_id))]); return l; },
      cols: [['Produit', r => prodCell(r, esc(r.titre))], ['Boutique', r => esc(B[r.boutique_id]?.nom || '—')], ['Marque', r => esc(K[r.marque_id]?.nom || '—')], ['Prix', r => fcfa(r.prix_promo || r.prix)], ['Stock', r => r.stock], ['Vendus', r => r.ventes], ['Note', r => r.nb_avis ? `${r.note_moyenne} (${r.nb_avis})` : '—'], ['Visible', r => badge(r.actif ? 'actif' : 'suspendu')]],
      acts: r => [['t', r.actif ? 'Masquer' : 'Afficher']], on: { async t(r) { await db.set('produits', r.id, { actif: !r.actif }); log(user, 'Produit ' + (r.actif ? 'masqué' : 'affiché'), r.titre); } }
    });
  },
  // Catégories : une catégorie peut avoir un parent (sous-catégorie) ; l'identifiant est généré si laissé vide
  categories() {
    let all = [];
    const top = () => all.filter(c => !c.parent_id), parentName = id => all.find(c => c.id === id)?.nom || '—';
    return crud({
      title: 'Catégories et sous-catégories', table: 'categories', rows: async () => (all = (await db.list('categories')).sort((a, b) => a.position - b.position || a.nom.localeCompare(b.nom))),
      fields: () => [{ k: 'nom', l: 'Nom', req: 1 }, { k: 'parent_id', l: 'Catégorie parente (laisser vide pour une catégorie principale)', t: 'select', nul: 1, opts: [['', 'Aucune'], ...top().map(c => [c.id, c.nom])] }, { k: 'slug', l: 'Identifiant (facultatif, généré sinon)' }, { k: 'position', l: 'Ordre d’affichage', t: 'number', req: 1, d: 0 }, { k: 'actif', l: 'Active', t: 'checkbox', d: true }],
      cols: [['Nom', r => esc(r.nom)], ['Parent', r => r.parent_id ? esc(parentName(r.parent_id)) : '—'], ['Identifiant', r => esc(r.slug)], ['Ordre', r => r.position], ['Active', r => badge(r.actif ? 'actif' : 'suspendu')]]
    });
  },
  marques: () => crud({
    title: 'Marques', table: 'marques', rows: () => db.list('marques'),
    fields: [{ k: 'nom', l: 'Nom', req: 1 }, { k: 'logo', l: 'Adresse du logo (optionnel)', t: 'url' }, { k: 'actif', l: 'Active', t: 'checkbox', d: true }],
    cols: [['Marque', r => esc(r.nom)], ['Active', r => badge(r.actif ? 'actif' : 'suspendu')]]
  }),
  // Modération des boutiques : afficher ou masquer
  async boutiques({ user }) {
    let P = {};
    crud({
      title: 'Boutiques', table: 'boutiques', del: false, size: SIZE,
      rows: async (f, s) => { const l = await db.list('boutiques', {}, { from: f, size: s }); P = await db.byId('profils', l.map(x => x.vendeur_id)); return l; },
      cols: [['Boutique', r => esc(r.nom)], ['Vendeur', r => nom(P, r.vendeur_id)], ['Créée le', r => fd(r.cree_le)], ['Visible', r => badge(r.actif ? 'actif' : 'suspendu')]],
      acts: r => [['t', r.actif ? 'Masquer' : 'Afficher']], on: { async t(r) { await db.set('boutiques', r.id, { actif: !r.actif }); log(user, 'Boutique ' + (r.actif ? 'masquée' : 'affichée'), r.nom); } }
    });
  },
  // Modération des avis : suppression
  async avis() {
    let P = {}, T = {};
    crud({
      title: 'Avis des clients', table: 'avis', del: true,
      rows: async () => { const a = await db.view('avis', { order: 'cree_le', limit: 100 }), ids = [...new Set(a.map(x => x.produit_id))]; T = Object.fromEntries(Object.entries(await db.byId('produits', ids)).map(([k, x]) => [k, x.titre])); P = await db.byId('profils', a.map(x => x.user_id)); return a; },
      cols: [['Date', r => fd(r.cree_le)], ['Produit', r => esc(T[r.produit_id] || '—')], ['Client', r => nom(P, r.user_id)], ['Note', r => `${r.note} / 5`], ['Commentaire', r => esc(r.commentaire || '')]]
    });
  },
  async commandes({ user }) {
    const livreurs = await db.list('profils', { role: 'livreur', statut: 'actif' });
    crud({
      title: 'Commandes', table: 'commandes', size: SIZE, rows: (f, s) => db.list('commandes', qs('ref') ? { ref: qs('ref') } : {}, { from: f, size: s }),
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
  facture: () => import('../modules/facture.js').then(m => m.facturePage()),
  async paiements({ user }) {
    const [a, b] = div('pa', 'pr'); let C = {}, P = {};
    await crud({
      title: 'Paiements', table: 'paiements', del: false, size: SIZE,
      rows: async (f, s) => { const l = await db.list('paiements', {}, { from: f, size: s }); C = await db.byId('commandes', l.map(x => x.commande_id)); return l; },
      cols: [['Commande', r => esc(C[r.commande_id]?.ref || '—')], ['Type', r => r.type === 'acompte' ? `Acompte${C[r.commande_id]?.taux_acompte ? ` (${C[r.commande_id].taux_acompte} %)` : ''}` : 'Solde (livraison)'], ['Montant', r => fcfa(r.montant)], ['Moyen', r => esc(r.moyen)], ['Payeur / réf.', r => `${esc(r.payeur || '')}<br><small>${esc(r.ref_tx || '')}</small>`], ['Statut', r => badge(r.statut) + (r.motif_refus ? `<br><small>${esc(r.motif_refus)}</small>` : '')], ['Reçu', r => r.statut === 'paye' ? esc(r.recu) : '—']],
      acts: r => [...(r.preuve ? [['pv', 'Voir la preuve']] : []), ...(r.statut === 'attente' ? [['ok', 'Valider'], ['no', 'Refuser']] : [])],
      on: {
        // La fenêtre est ouverte tout de suite (anti-bloqueur de fenêtres), puis dirigée vers l'adresse temporaire de la preuve
        async pv(r) { const w = open('', '_blank'); try { w.location.href = await proofUrl(r.preuve); } catch (x) { w.close(); throw x; } },
        async ok(r) { await db.rpc('valider_paiement', { p_id: r.id, p_ok: true }); toast('Paiement validé ✔'); },
        async no(r) { const m = prompt('Motif du refus (visible par le client)'); if (m === null) throw new Error('Refus annulé'); await db.rpc('valider_paiement', { p_id: r.id, p_ok: false, p_motif: m }); toast('Paiement refusé'); }
      }
    }, a);
    await crud({
      title: 'Retraits vendeurs', table: 'retraits', del: false, size: SIZE,
      rows: async (f, s) => { const l = await db.list('retraits', {}, { from: f, size: s }); P = await db.byId('profils', l.map(x => x.vendeur_id)); return l; },
      cols: [['Vendeur', r => nom(P, r.vendeur_id)], ['Montant', r => fcfa(r.montant)], ['Date', r => fd(r.cree_le)], ['Statut', r => badge(r.statut)]],
      acts: r => r.statut === 'attente' ? [['ok', 'Payé'], ['no', 'Refuser']] : [],
      on: {
        // Opération atomique côté base : solde débité, statut changé et vendeur prévenu ensemble
        async ok(r) { await db.rpc('traiter_retrait', { p_id: r.id, p_ok: true }); toast('Retrait payé ✔'); },
        async no(r) { await db.rpc('traiter_retrait', { p_id: r.id, p_ok: false }); toast('Retrait refusé'); }
      }
    }, b);
  },
  async detail() {
    const o = await db.get('commandes', qs('id'));
    if (!o) { M().innerHTML = '<div class=card>Commande introuvable. <a href="commandes.html">Commandes</a></div>'; return; }
    const load = async () => { const f = await db.track(o.ref, o.tel); if (!f) { M().innerHTML = '<div class=card>Détail indisponible pour le moment. <a href="commandes.html">Commandes</a></div>'; return; } M().innerHTML = `<p><a href="commandes.html">← Commandes</a></p>${orderHtml(f)}`; bindOrder(f, o.tel, load); };
    load();
  },
  messages: () => crud({ title: 'Messages reçus', table: 'messages', del: true, size: SIZE, rows: (f, s) => db.list('messages', {}, { from: f, size: s }), acts: r => r.tel ? [['w', 'Répondre sur WhatsApp', wa(r.tel, 'Bonjour ' + (r.nom || '') + ', Pi-Shop vous répond : ')]] : [], cols: [['Date', r => fd(r.cree_le)], ['De', r => `${esc(r.nom || '—')}<br><small>${esc(r.tel || '')}</small>`], ['Message', r => esc(r.texte)]] }),
  notifications: ({ user }) => notifPage(user),
  async statistiques() {
    const s = await db.rpc('stats_admin'), c = s.commandes, n = k => c[k] || 0, total = Object.values(c).reduce((x, y) => x + y, 0), j = s.jours;
    M().innerHTML = `<h1>Statistiques</h1>${stats([['Commandes', total], ['Livrées', n('livree')], ['Annulées', n('annulee')], ['CA livré', fcfa(s.ca_livre)], ['Commission estimée', fcfa(s.commission)], ['Produits actifs', s.produits_actifs], ['Avis clients', s.avis]])}<div class=card><h2>Commandes des 7 derniers jours</h2>${bars(j.map(x => x.jour.slice(5)), j.map(x => x.commandes), v => v + ' commande(s)')}</div><div class=card><h2>Chiffre d’affaires livré des 7 derniers jours</h2>${bars(j.map(x => x.jour.slice(5)), j.map(x => x.ca))}</div><h2>Par statut</h2>${tbl(['Statut', 'Nombre'], Object.keys(ST).slice(0, 6).map(k => [badge(k), n(k)]))}<h2>Produits les plus vendus</h2>${tbl(['Produit', 'Vendus', 'Note'], s.top_produits.map(x => [esc(x.titre), x.ventes, x.note || '—']))}`;
  },
  async journal() {
    const j = await db.list('journal', {}, { from: 0, size: 200 }), P = await db.byId('profils', j.map(x => x.user_id));       // les 200 dernières lignes
    M().innerHTML = `<h1>Journal d’activité</h1>${tbl(['Date', 'Utilisateur', 'Action', 'Détail'], j.map(x => [fd(x.cree_le), nom(P, x.user_id), esc(x.action), esc(x.detail || '')]))}`;
  },
  async parametres({ user }) {
    const [a, b, c] = div('pz', 'pc', 'ps');
    await crud({ title: 'Zones et frais de livraison', table: 'zones', rows: () => db.list('zones'), fields: [{ k: 'libelle', l: 'Zone', req: 1 }, { k: 'frais', l: 'Frais (FCFA)', t: 'number', req: 1 }, { k: 'actif', l: 'Active', t: 'checkbox', d: true }], cols: [['Zone', r => esc(r.libelle)], ['Frais', r => fcfa(r.frais)], ['Active', r => badge(r.actif ? 'actif' : 'suspendu')]] }, a);
    await crud({ title: 'Créneaux de livraison', table: 'creneaux', rows: async () => (await db.list('creneaux')).sort((x, y) => x.debut.localeCompare(y.debut)), fields: [{ k: 'libelle', l: 'Libellé', req: 1, ph: '08:00 – 10:00' }, { k: 'debut', l: 'Début (HH:MM)', req: 1, ph: '08:00' }, { k: 'fin', l: 'Fin (HH:MM)', req: 1, ph: '10:00' }, { k: 'max', l: 'Commandes max par créneau', t: 'number', req: 1, d: 6 }, { k: 'actif', l: 'Actif', t: 'checkbox', d: true }], cols: [['Créneau', r => esc(r.libelle)], ['Max', r => r.max], ['Actif', r => badge(r.actif ? 'actif' : 'suspendu')]] }, b);
    await param(user, { cle: 'commission', titre: 'Commission Pi-Shop', aide: 'Part retenue sur chaque vente livrée ; le reste est crédité au portefeuille du vendeur.', max: 50, def: 10 });
    await param(user, { cle: 'part_livreur', titre: 'Part du livreur', aide: 'Pourcentage des frais de livraison reversé au livreur pour chaque commande livrée.', max: 100, def: 100 });
    const m = M(); const p = document.createElement('div'); p.id = 'pref'; m.append(p);
    p.innerHTML = '<div class=card><a class=btn href="#" id=pf>Préférences et déconnexion</a></div>';
    $('#pf').onclick = e => { e.preventDefault(); settings(); };
  }
};
