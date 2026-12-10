// Espace livreur : livraisons, carte, navigation GPS, historique, profil.
import { $, db, esc, fcfa, fd, toast, badge, qs, wa, intl } from '../core.js';
import { tbl, stats, editor, settings, notifPage } from '../ui.js';
const M = () => $('#main');
const ACTIVE = ['confirmee', 'preparation', 'livraison'];
const mine = u => db.list('commandes', { livreur_id: u.id });
const slots = async () => Object.fromEntries((await db.list('creneaux')).map(s => [s.id, s.libelle]));
// Carte OpenStreetMap chargée uniquement à la demande (économie de données)
const osm = (la, ln) => `https://www.openstreetmap.org/export/embed.html?bbox=${ln - .01},${la - .01},${ln + .01},${la + .01}&layer=mapnik&marker=${la},${ln}`;
const gmaps = o => o.lat ? `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}&travelmode=driving` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.adresse + ' ' + o.zone)}`;

export const pages = {
  async dashboard({ user }) {
    const o = await mine(user), a = o.filter(x => ACTIVE.includes(x.statut));
    M().innerHTML = `<h1>Bonjour ${esc(user.nom)}</h1>${stats([['À livrer', a.length], ['Livrées', o.filter(x => x.statut === 'livree').length], ['Solde à encaisser', fcfa(a.reduce((s, x) => s + x.solde, 0))]])}<div class=ac><a class=btn href="livraisons.html">Mes livraisons</a><a class="btn o" href="carte.html">Carte</a></div>`;
  },
  async livraisons({ user }) {
    const sl = await slots();
    const draw = async () => {
      const [all, ls] = await Promise.all([mine(user), db.list('lignes_commande')]), o = all.filter(x => ACTIVE.includes(x.statut));
      M().innerHTML = `<h1>Livraisons à effectuer</h1>` + (o.map(x => `<div class=card><div class=bar><b>${esc(x.ref)}</b>${badge(x.statut)}</div><p>👤 ${esc(x.nom)}<br>📍 ${esc(x.zone)} – ${esc(x.adresse)}${x.lat ? '<br>🛰️ Position GPS reçue' : ''}<br>📦 ${ls.filter(l => l.commande_id === x.id).map(l => `${l.qte}× ${esc(l.titre)}`).join(', ')}<br>🕒 ${fd(x.date_creneau)} · ${esc(sl[x.creneau_id] || '')}<br>💰 Solde à encaisser : <b>${fcfa(x.solde)}</b></p>
<div class=ac><a class="btn s" href="tel:+${intl(x.tel)}">Appeler</a><a class="btn s wa" href="${wa(x.tel, 'Bonjour, je suis votre livreur Pi-Shop pour la commande ' + x.ref)}">WhatsApp</a><a class="btn s o" href="navigation.html?id=${esc(x.id)}">Navigation</a>${x.statut !== 'livraison' ? `<button class="btn s" data-a=go data-i="${esc(x.id)}">Je pars</button>` : `<button class="btn s" data-a=done data-i="${esc(x.id)}">Livrée – solde encaissé</button>`}</div></div>`).join('') || '<p class="card mu">Aucune livraison assignée pour le moment.</p>');
    };
    M().onclick = async e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      try { await db.setStatus(b.dataset.i, b.dataset.a === 'go' ? 'livraison' : 'livree'); toast(b.dataset.a === 'go' ? 'Bonne route ! 🛵' : 'Livraison terminée ✔'); draw(); } catch (x) { toast(x.message); }
    };
    draw();
  },
  async carte({ user }) {
    const o = (await mine(user)).filter(x => ACTIVE.includes(x.statut));
    M().innerHTML = `<h1>Carte des livraisons</h1>${o.length ? `<div class=card><label class=fl>Livraison<select id=cs>${o.map(x => `<option value="${esc(x.id)}">${esc(x.ref)} – ${esc(x.nom)}</option>`).join('')}</select></label><div id=mp></div><div id=ml class=ac></div></div>` : '<p class="card mu">Aucune livraison à afficher.</p>'}`;
    if (!o.length) return;
    const show = () => { const x = o.find(y => y.id === $('#cs').value); $('#mp').innerHTML = x.lat ? `<iframe loading=lazy title="Carte" src="${osm(x.lat, x.lng)}"></iframe>` : '<p class=mu>Le client n’a pas partagé sa position GPS : utilisez l’adresse.</p>'; $('#ml').innerHTML = `<a class="btn s" href="${gmaps(x)}" target=_blank rel=noopener>Itinéraire</a><a class="btn s o" href="navigation.html?id=${esc(x.id)}">Détails</a>`; };
    $('#cs').onchange = show; show();
  },
  async navigation({ user }) {
    const x = (await mine(user)).find(o => o.id === qs('id'));
    if (!x) { M().innerHTML = '<div class=card>Livraison introuvable. <a href="livraisons.html">Mes livraisons</a></div>'; return; }
    M().innerHTML = `<h1>Navigation – ${esc(x.ref)}</h1><div class=card><p>👤 ${esc(x.nom)}<br>📍 ${esc(x.zone)} – ${esc(x.adresse)}<br>${x.lat ? `🛰️ ${x.lat}, ${x.lng}` : 'Pas de position GPS : suivez l’adresse.'}</p><div class=ac><a class=btn href="${gmaps(x)}" target=_blank rel=noopener>Ouvrir l’itinéraire</a>${x.lat ? `<a class="btn o" href="geo:${x.lat},${x.lng}?q=${x.lat},${x.lng}">Application GPS</a><a class="btn o" href="https://waze.com/ul?ll=${x.lat},${x.lng}&navigate=yes" target=_blank rel=noopener>Waze</a>` : ''}<a class="btn s" href="tel:+${intl(x.tel)}">Appeler</a><a class="btn s wa" href="${wa(x.tel, 'Bonjour, je suis votre livreur Pi-Shop, je suis en route.')}">WhatsApp</a></div></div>${x.lat ? `<iframe loading=lazy title="Carte" src="${osm(x.lat, x.lng)}"></iframe>` : ''}<p><a href="livraisons.html">← Retour aux livraisons</a></p>`;
  },
  async historique({ user }) {
    const o = (await mine(user)).filter(x => x.statut === 'livree');
    M().innerHTML = `<h1>Historique</h1>${stats([['Livraisons effectuées', o.length], ['Soldes encaissés', fcfa(o.reduce((s, x) => s + x.solde, 0))]])}${tbl(['Commande', 'Date', 'Client', 'Zone', 'Solde'], o.map(x => [esc(x.ref), fd(x.date_creneau), esc(x.nom), esc(x.zone), fcfa(x.solde)]))}`;
  },
  async profil({ user }) {
    const l = await db.get('livreurs', user.id);
    editor('Mon profil livreur', [{ table: 'profils', id: user.id, data: user, fields: [{ k: 'nom', l: 'Nom complet', req: 1 }, { k: 'tel', l: 'Téléphone', t: 'tel', req: 1 }] }, { table: 'livreurs', id: user.id, data: l || {}, fields: [{ k: 'zone', l: 'Zone de travail' }, { k: 'vehicule', l: 'Véhicule (moto, vélo…)' }] }]);
  },
  notifications: ({ user }) => notifPage(user),
  parametres() { settings(); }
};
