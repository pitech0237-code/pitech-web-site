// Espace vendeur : produits (photos, variantes), boutiques, stock, commandes, statistiques, revenus, portefeuille.
import { $, C, R, db, esc, fcfa, fd, prodCell, toast, badge, qs, log } from '../core.js';
import { proofUrl } from '../db.js';
import { tbl, stats, bars, last7, localDay, crud, field, readForm, editor, settings, notifPage } from '../ui.js';
const M = () => $('#main');
const OPEN = ['attente', 'confirmee', 'preparation', 'livraison'];
// Lignes de commande du vendeur + commandes correspondantes
const data = async u => { const [l, c] = await Promise.all([db.list('lignes_commande', { vendeur_id: u.id }), db.list('commandes')]); const ids = new Set(l.map(x => x.commande_id)); return { l, c: c.filter(x => ids.has(x.id)) }; };

// Variantes des produits du vendeur, regroupées par produit
const variantsOf = async prods => { const l = prods.length ? await db.view('variantes', { in: { produit_id: prods.map(p => p.id) } }) : []; return l.reduce((o, v) => ((o[v.produit_id] ||= []).push(v), o), {}); };
const LOW = 5;
const shots = new Map();   // photos déjà téléchargées pour le partage
// Produits du vendeur retrouvés par identifiant, pour afficher leur photo
const prodsById = async u => Object.fromEntries((await db.list('produits', { vendeur_id: u.id })).map(p => [p.id, p]));

export const pages = {
  async dashboard({ user }) {
    const [p, { c }, v] = await Promise.all([db.list('produits', { vendeur_id: user.id }), data(user), db.get('vendeurs', user.id)]);
    const vs = await variantsOf(p), low = p.filter(x => x.actif && (vs[x.id] ? vs[x.id].some(y => y.actif && y.stock < LOW) : x.stock < LOW)).length;
    const rated = p.filter(x => x.nb_avis > 0), n = rated.reduce((s, x) => s + x.nb_avis, 0), note = n ? (rated.reduce((s, x) => s + x.note_moyenne * x.nb_avis, 0) / n).toFixed(1) : '—';
    M().innerHTML = `<h1>${esc(v?.boutique || 'Ma boutique')}</h1>${stats([['Commandes en cours', c.filter(x => OPEN.includes(x.statut)).length], ['Produits actifs', p.filter(x => x.actif).length], [`Stock faible (< ${LOW})`, low], ['Articles vendus', p.reduce((s, x) => s + x.ventes, 0)], ['Note moyenne', n ? `${note} / 5 (${n} avis)` : note]])}<div class=ac><a class=btn href="produit-ajouter.html">+ Ajouter un produit</a><a class="btn o" href="commandes.html">Voir les commandes</a></div>`;
  },
  produits({ user }) {
    crud({ title: 'Mes produits', table: 'produits', del: true, addHref: 'produit-ajouter.html', rows: () => db.list('produits', { vendeur_id: user.id }), acts: r => [['m', 'Modifier', `produit-modifier.html?id=${encodeURIComponent(r.id)}`]], acts: r => r.actif === false ? [] : [['share', 'Partager']],
      // Ouvre le menu de partage du téléphone (choix du groupe WhatsApp) ; à défaut, WhatsApp direct
      on: { share: async p => {
        const url = new URL('../boutique/produit.html?id=' + encodeURIComponent(p.id), location.href).href;
        const text = `🛍️ ${p.titre}\nPrix : ${new Intl.NumberFormat('fr-FR').format(p.prix_promo || p.prix)} FCFA\nCommandez ici :`;
        if (!navigator.share) { location.href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url); return; }
        // Photo jointe si le téléphone l'accepte ; le lien va dans le texte pour ne pas être perdu
        const src = p.image || p.vignette;
        if (src && !shots.has(p.id)) {
          toast('Préparation de la photo…');
          const b = await fetch(src).then(r => r.ok ? r.blob() : null).catch(() => null);
          if (b?.type.startsWith('image/')) shots.set(p.id, new File([b], 'produit.' + (b.type.split('/')[1] || 'jpg'), { type: b.type }));
        }
        const file = shots.get(p.id), data = file && navigator.canShare?.({ files: [file] }) ? { files: [file], text: text + ' ' + url } : { title: p.titre, text, url };
        await navigator.share(data).catch(e => {
          if (e.name === 'NotAllowedError') toast('Photo prête : touchez « Partager » à nouveau.');
          else if (e.name !== 'AbortError') throw e;
        });
      } },
      cols: [['Produit', r => prodCell(r, esc(r.titre))], ['Prix', r => fcfa(r.prix_promo || r.prix)], ['Stock', r => r.stock], ['Vendus', r => r.ventes], ['Note', r => r.nb_avis ? `${r.note_moyenne} (${r.nb_avis})` : '—'], ['Visible', r => r.actif ? 'Oui' : 'Non']] });
  },
  ajouter: ({ user }) => import('./vendeur-produit.js').then(m => m.productForm(user)),
  modifier: ({ user }) => import('./vendeur-produit.js').then(m => m.productForm(user, qs('id'))),
  boutiques({ user }) {
    crud({
      title: 'Mes boutiques', table: 'boutiques', base: { vendeur_id: user.id }, rows: () => db.list('boutiques', { vendeur_id: user.id }),
      fields: [{ k: 'nom', l: 'Nom de la boutique', req: 1 }, { k: 'description', l: 'Description', t: 'textarea' }, { k: 'actif', l: 'Visible dans la boutique', t: 'checkbox', d: true }],
      cols: [['Boutique', r => esc(r.nom)], ['Description', r => esc(r.description || '')], ['Visible', r => r.actif ? 'Oui' : 'Non']]
    });
  },
  // Stock : une ligne par produit, ou par variante quand le produit en a
  async stock({ user }) {
    const draw = async () => {
      const prods = await db.list('produits', { vendeur_id: user.id }), vs = await variantsOf(prods);
      const row = (p, name, id, kind, stock) => [prodCell(p, name), `<input type=number min=0 step=1 data-s="${esc(id)}" data-k="${kind}" value="${stock}" style="width:6rem" aria-label="Stock ${esc(name)}"${stock < LOW ? ' class=low' : ''}>`, `<button class="btn s o" data-u="${esc(id)}" data-k="${kind}">Mettre à jour</button>`];
      const rows = prods.flatMap(p => vs[p.id] ? vs[p.id].map(v => row(p, `${esc(p.titre)} — ${esc([v.couleur, v.taille].filter(Boolean).join(' / '))}`, v.id, 'variantes', v.stock)) : [row(p, esc(p.titre), p.id, 'produits', p.stock)]);
      M().innerHTML = `<h1>Gestion du stock</h1>${tbl(['Produit', 'Stock', ''], rows)}`;
      M().onclick = async e => {
        const b = e.target.closest('[data-u]'); if (!b) return;
        const n = Math.max(0, Math.round(+$(`[data-s="${b.dataset.u}"]`).value) || 0);
        try { await db.set(b.dataset.k, b.dataset.u, { stock: n }); toast('Stock mis à jour ✔'); draw(); } catch (x) { toast(x.message); }
      };
    };
    await draw();
  },
  async commandes({ user }) {
    const el = M();
    let byId = {};
    crud({
      title: qs('ref') ? `Commande ${esc(qs('ref'))}` : 'Commandes à traiter', table: 'commandes',
      rows: async () => { const [{ l, c }, p, P] = await Promise.all([data(user), db.list('paiements'), prodsById(user)]); byId = P; return c.filter(o => !qs('ref') || o.ref === qs('ref')).map(o => ({ ...o, mes: l.filter(x => x.commande_id === o.id), ac: p.find(x => x.commande_id === o.id && x.type === 'acompte') })); },
      cols: [['Commande', r => esc(r.ref)], ['Date', r => fd(r.cree_le)], ['Client', r => `${esc(r.nom)}<br><small>${esc(r.tel)}</small>`], ['Mes articles', r => r.mes.map(x => prodCell(byId[x.produit_id], `${x.qte}× ${esc(x.titre)}`)).join('')], ['Acompte', r => r.ac ? `${fcfa(r.ac.montant)} ${badge(r.ac.statut)}<br><small>${esc([r.ac.moyen, r.ac.payeur, r.ac.ref_tx].filter(Boolean).join(' · '))}</small>` : '—'], ['Statut', r => badge(r.statut)]],
      acts: r => [...(r.ac?.preuve ? [['pv', 'Voir la preuve']] : []), ...(r.statut === 'attente' && r.ac?.statut === 'attente' ? [['ok', 'Argent reçu'], ['no', 'Refuser']] : []), ...(r.statut === 'confirmee' ? [['prep', 'Marquer en préparation']] : [])],
      on: {
        async pv(r) { const w = open('', '_blank'); try { w.location.href = await proofUrl(r.ac.preuve); } catch (x) { w.close(); throw x; } },
        async ok(r) { await db.rpc('valider_paiement', { p_id: r.ac.id, p_ok: true }); toast('Commande confirmée ✔'); },
        async no(r) { const m = prompt('Motif du refus (visible par le client)'); if (m === null) throw new Error('Refus annulé'); await db.rpc('valider_paiement', { p_id: r.ac.id, p_ok: false, p_motif: m }); toast('Paiement refusé'); },
        async prep(r) { await db.setStatus(r.id, 'preparation'); toast('Commande en préparation ✔'); } }
    }, el);
  },
  async statistiques({ user }) {
    const { l, c } = await data(user), days = last7(), done = new Set(c.filter(x => x.statut === 'livree').map(x => x.id));
    const byDay = days.map(d => l.filter(x => done.has(x.commande_id) && localDay(new Date(c.find(o => o.id === x.commande_id).cree_le)) === d).reduce((s, x) => s + x.prix * x.qte, 0));
    const top = {}; l.filter(x => done.has(x.commande_id)).forEach(x => top[x.titre] = (top[x.titre] || 0) + x.qte);
    M().innerHTML = `<h1>Statistiques</h1>${stats([['Commandes', c.length], ['Livrées', done.size], ['Chiffre d’affaires (livré)', fcfa(byDay.reduce((a, b) => a + b, 0))]])}<div class=card><h2>Ventes des 7 derniers jours</h2>${bars(days.map(d => d.slice(5)), byDay)}</div><h2>Meilleures ventes</h2>${tbl(['Produit', 'Quantité vendue'], Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, q]) => [esc(t), q]))}`;
  },
  async revenus({ user }) {
    const [{ l, c }, P] = await Promise.all([data(user), prodsById(user)]), done = new Map(c.filter(x => x.statut === 'livree').map(x => [x.id, x])), rows = l.filter(x => done.has(x.commande_id));
    M().innerHTML = `<h1>Revenus</h1><p class=mu>Les clients vous paient directement : Pi-Shop ne prélève rien.</p>${stats([['Ventes livrées', fcfa(rows.reduce((s, x) => s + x.prix * x.qte, 0))]])}${tbl(['Commande', 'Date', 'Article', 'Montant'], rows.map(x => [esc(done.get(x.commande_id).ref), fd(done.get(x.commande_id).cree_le), prodCell(P[x.produit_id], `${x.qte}× ${esc(x.titre)}`), fcfa(x.prix * x.qte)]))}`;
  },
  portefeuille() { location.replace('revenus.html'); },
  notifications: ({ user }) => notifPage(user),
  async parametres({ user }) {
    const v = await db.get('vendeurs', user.id);
    editor('Paramètres de la boutique', [{ table: 'profils', id: user.id, data: user, fields: [{ k: 'nom', l: 'Nom du responsable', req: 1 }, { k: 'tel', l: 'Téléphone', t: 'tel' }] }, { table: 'vendeurs', id: user.id, data: v || {}, fields: [{ k: 'boutique', l: 'Nom de la boutique', req: 1 }, { k: 'whatsapp', l: 'Numéro WhatsApp de la boutique', t: 'tel' }, { k: 'momo', l: 'Numéro MTN MoMo (paiements)', t: 'tel' }, { k: 'orange', l: 'Numéro Orange Money (paiements)', t: 'tel' }, { k: 'message_commande', l: 'Message ajouté en tête des commandes WhatsApp', t: 'textarea' }, { k: 'lieu', l: 'Quartier / lieu' }] }]);
    M().insertAdjacentHTML('beforeend', '<p><a class=btn href="#" id=th2>Préférences et déconnexion</a></p>');
    $('#th2').onclick = e => { e.preventDefault(); settings(); };
  }
};
