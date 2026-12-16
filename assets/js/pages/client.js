// Espace client : tableau de bord, profil, adresses, favoris, notifications, commandes, suivi, paramètres.
import { $, R, db, esc, fcfa, fd, toast, badge, qs, pcard, avatar } from '../core.js';
import { tbl, stats, crud, editor, orderHtml, bindOrder, tlHtml, settings, notifPage } from '../ui.js';
const M = () => $('#main');
const OPEN = ['attente', 'confirmee', 'preparation', 'livraison'];
const mine = u => db.list('commandes', { client_id: u.id });

export const pages = {
  async dashboard({ user }) {
    const [o, f, n] = await Promise.all([mine(user), db.list('favoris', { user_id: user.id }), db.list('notifications', { user_id: user.id })]);
    M().innerHTML = `<h1>Bonjour ${esc(user.nom)}</h1>${stats([['Commandes en cours', o.filter(x => OPEN.includes(x.statut)).length], ['Commandes totales', o.length], ['Favoris', f.length], ['Notifications non lues', n.filter(x => !x.lu).length]])}<h2>Dernières commandes</h2>${tbl(['Commande', 'Date', 'Total', 'Statut'], o.slice(0, 5).map(x => [`<a href="commande-detail.html?id=${esc(x.id)}">${esc(x.ref)}</a>`, fd(x.cree_le), fcfa(x.total), badge(x.statut)]))}<p><a class=btn href="${R}boutique/catalogue.html">Continuer mes achats</a></p>`;
  },
  profil({ user }) {
    M().innerHTML = `<h1>Mon profil</h1><div class=card><div class=bar><span>${avatar(user)}</span></div><p><b>${esc(user.nom)}</b><br>📞 ${esc(user.tel || '—')}<br>✉️ ${esc(user.email || '—')}<br><small class=mu>Inscrit le ${fd(user.cree_le)}</small></p><a class=btn href="modifier-profil.html">Modifier mon profil</a></div>`;
  },
  modifier({ user }) {
    editor('Modifier mon profil', [{ table: 'profils', id: user.id, data: user, fields: [{ k: 'nom', l: 'Nom complet', req: 1 }, { k: 'tel', l: 'Téléphone de contact', t: 'tel' }] }]);
  },
  async adresses({ user }) {
    const zones = await db.list('zones', { actif: true }), z = Object.fromEntries(zones.map(x => [x.id, x.libelle]));
    crud({
      title: 'Mes adresses', table: 'adresses', base: { user_id: user.id }, rows: () => db.list('adresses', { user_id: user.id }),
      fields: [{ k: 'libelle', l: 'Nom (Maison, Bureau…)', req: 1 }, { k: 'zone', l: 'Zone', t: 'select', opts: zones.map(x => [x.id, x.libelle]) }, { k: 'adresse', l: 'Adresse / repère', t: 'textarea', req: 1 }, { k: 'lat', l: 'Latitude GPS (optionnel)', t: 'number' }, { k: 'lng', l: 'Longitude GPS (optionnel)', t: 'number' }],
      cols: [['Nom', r => esc(r.libelle)], ['Zone', r => esc(z[r.zone] || '')], ['Adresse', r => esc(r.adresse)]]
    });
  },
  async favoris({ user }) {
    const [f, p] = await Promise.all([db.list('favoris', { user_id: user.id }), db.list('produits', { actif: true })]);
    const l = f.map(x => ({ f: x, p: p.find(y => y.id === x.produit_id) })).filter(x => x.p);
    M().innerHTML = `<h1>Mes favoris</h1><div class=grid>${l.map(x => pcard(x.p).replace('</div></article>', `<button class="btn s o" data-r="${esc(x.f.id)}">Retirer</button></div></article>`)).join('') || '<p class="card mu">Aucun favori pour le moment.</p>'}</div>`;
    M().onclick = async e => { const b = e.target.closest('[data-r]'); if (b) { await db.del('favoris', b.dataset.r); pages.favoris({ user }); } };
  },
  notifications: ({ user }) => notifPage(user),
  async commandes({ user }) {
    const o = await mine(user);
    M().innerHTML = `<h1>Mes commandes</h1>${tbl(['Commande', 'Date', 'Total', 'Statut', ''], o.map(x => [esc(x.ref), fd(x.cree_le), fcfa(x.total), badge(x.statut), `<a class="btn s" href="commande-detail.html?id=${esc(x.id)}">Détails</a>`]))}`;
  },
  async detail({ user }) {
    const id = qs('id');
    const load = async () => {
      const o = (await mine(user)).find(x => x.id === id);          // relu à chaque fois : le téléphone de la commande peut avoir changé
      if (!o) { M().innerHTML = '<div class=card>Commande introuvable. <a href="commandes.html">Mes commandes</a></div>'; return; }
      const f = await db.track(o.ref, o.tel);
      if (!f) { M().innerHTML = '<div class=card>Détail indisponible pour le moment. <a href="commandes.html">Mes commandes</a></div>'; return; }
      M().innerHTML = `<p><a href="commandes.html">← Mes commandes</a></p>${orderHtml(f)}`;
      bindOrder(f, o.tel, load);
    };
    load();
  },
  facture: () => import('../modules/facture.js').then(m => m.facturePage()),
  async paiements({ user }) {
    const draw = async () => {
      const o = new Map((await mine(user)).map(x => [x.id, x])), p = (await db.list('paiements')).filter(x => o.has(x.commande_id));
      const proof = x => x.statut === 'paye' ? `<a class="btn s" href="recu.html?id=${esc(x.id)}">Voir le reçu</a>`
        : x.type !== 'acompte' ? '—'
        : x.statut === 'echec' ? `<small>Refusé${x.motif_refus ? ' : ' + esc(x.motif_refus) : ''}</small><br><button class="btn s" data-p="${esc(x.id)}">Renvoyer la preuve</button>`
        : x.preuve ? '<small>Preuve envoyée, en cours de vérification</small>' : `<button class="btn s" data-p="${esc(x.id)}">Envoyer la preuve</button>`;
      M().innerHTML = `<h1>Mes paiements et reçus</h1>${tbl(['Commande', 'Type', 'Montant', 'Moyen', 'Statut', 'Reçu / preuve'], p.map(x => [esc(o.get(x.commande_id).ref), x.type === 'acompte' ? `Acompte${o.get(x.commande_id).taux_acompte ? ` (${o.get(x.commande_id).taux_acompte} %)` : ''}` : 'Solde (livraison)', fcfa(x.montant), esc(x.moyen || ''), badge(x.statut), proof(x)]))}`;
      M().onclick = e => { const b = e.target.closest('[data-p]'); if (b) import('../modules/preuve.js').then(m => m.proofDialog(b.dataset.p, draw)); };
    };
    await draw();
  },
  async recu({ user }) {
    const o = await mine(user), p = (await db.list('paiements')).find(x => x.id === qs('id')), c = p && o.find(x => x.id === p.commande_id);
    if (!c || p.statut !== 'paye') { M().innerHTML = '<div class=card>Reçu indisponible. <a href="paiements.html">Mes paiements</a></div>'; return; }
    M().innerHTML = `<div class=card><h1>Reçu ${esc(p.recu)}</h1><p><b>Pi-Shop</b><br>Commande : ${esc(c.ref)}<br>Client : ${esc(c.nom)} (${esc(c.tel)})<br>Paiement : ${p.type === 'acompte' ? `Acompte${c.taux_acompte ? ` (${c.taux_acompte} %)` : ''}` : 'Solde à la livraison'}<br>Moyen : ${esc(p.moyen || '—')}<br>Référence : ${esc(p.ref_tx || '—')}<br>Date : ${fd(p.cree_le)}</p><div class="line t"><span>Montant payé</span><b>${fcfa(p.montant)}</b></div><div class="ac np"><button class=btn type=button id=pr>Imprimer / enregistrer en PDF</button><a class="btn o" href="paiements.html">← Mes paiements</a></div></div>`;
    $('#pr').onclick = () => print();
  },
  async suivi({ user }) {
    const o = (await mine(user)).filter(x => OPEN.includes(x.statut));
    M().innerHTML = `<h1>Suivi de mes commandes</h1>${o.map(x => `<div class=card><div class=bar><b>${esc(x.ref)}</b>${badge(x.statut)}</div>${tlHtml(x)}<p>📅 ${fd(x.date_creneau)} · ${fcfa(x.total)}</p><a class="btn s" href="commande-detail.html?id=${esc(x.id)}">Ouvrir</a></div>`).join('') || '<p class="card mu">Aucune commande en cours.</p>'}`;
  },
  parametres({ user }) {
    settings(`<div class=card><a class=btn href="modifier-profil.html">Modifier mon profil</a></div>`);
  }
};
