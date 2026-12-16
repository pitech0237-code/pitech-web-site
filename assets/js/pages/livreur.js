// Espace livreur : livraisons du jour, carte, navigation Google Maps, partage de position, historique, revenus, profil.
import { $, db, esc, fcfa, fd, toast, badge, qs, wa, intl } from '../core.js';
import { tbl, stats, editor, settings, notifPage, localDay } from '../ui.js';
import { eta, etaTxt, tournee, gmapsRoute, here, sharing, startSharing, stopSharing, syncSharing } from '../modules/livraison.js';
const M = () => $('#main');
const ACTIVE = ['confirmee', 'preparation', 'livraison'];
const mine = u => db.list('commandes', { livreur_id: u.id });
const slots = async () => Object.fromEntries((await db.list('creneaux')).map(s => [s.id, s]));
const debuts = sl => Object.fromEntries(Object.values(sl).map(s => [s.id, s.debut]));
// Carte OpenStreetMap chargée uniquement à la demande (économie de données)
const osm = (la, ln) => `https://www.openstreetmap.org/export/embed.html?bbox=${ln - .01},${la - .01},${ln + .01},${la + .01}&layer=mapnik&marker=${la},${ln}`;
const pt = o => o.lat != null ? { lat: o.lat, lng: o.lng } : null;
// Distance et durée estimées depuis la position du livreur (me), si on connaît les deux
const how = (me, o, veh) => me && pt(o) ? `📏 ${etaTxt(eta(me, pt(o), veh))} <small class=mu>(estimation)</small>` : '';
const locate = async cb => { try { cb(await here()); } catch (x) { toast(x.message); } };

export const pages = {
  async dashboard({ user }) {
    const o = await mine(user), a = o.filter(x => ACTIVE.includes(x.statut)), today = localDay();
    syncSharing(user, o);
    M().innerHTML = `<h1>Bonjour ${esc(user.nom)}</h1>${stats([['À livrer', a.length], ['À livrer aujourd’hui', a.filter(x => x.date_creneau === today).length], ['Livrées', o.filter(x => x.statut === 'livree').length], ['Solde à encaisser', fcfa(a.reduce((s, x) => s + x.solde, 0))]])}<div class=ac><a class=btn href="livraisons.html">Mes livraisons</a><a class="btn o" href="carte.html">Carte</a><a class="btn o" href="revenus.html">Revenus</a></div>`;
  },
  async livraisons({ user }) {
    const [sl, lv] = await Promise.all([slots(), db.get('livreurs', user.id)]); let me = null;
    const draw = async () => {
      const [all, ls] = await Promise.all([mine(user), db.list('lignes_commande')]), o = tournee(all.filter(x => ACTIVE.includes(x.statut)), debuts(sl));
      syncSharing(user, all);
      const head = o.length ? `<div class=card><div class=ac><button class="btn s o" data-a=loc>📍 Ma position</button><a class="btn s" href="${gmapsRoute(o, me)}" target=_blank rel=noopener>Tournée dans Google Maps</a>${sharing() ? '<button class="btn s o" data-a=stop>⏹ Arrêter le partage de position</button>' : ''}</div>${sharing() ? '<small class=mu>🛰️ Votre position est partagée avec les clients en cours de livraison.</small>' : ''}</div>` : '';
      M().innerHTML = `<h1>Livraisons à effectuer</h1>${head}` + (o.map(x => `<div class=card><div class=bar><b>${esc(x.ref)}</b>${badge(x.statut)}</div><p>👤 ${esc(x.nom)}<br>📍 ${esc(x.zone)} – ${esc(x.adresse)}${x.lat != null ? '<br>🛰️ Position GPS reçue' : ''}<br>📦 ${ls.filter(l => l.commande_id === x.id).map(l => `${l.qte}× ${esc(l.titre)}`).join(', ')}<br>🕒 ${fd(x.date_creneau)} · ${esc(sl[x.creneau_id]?.libelle || '')}<br>${how(me, x, lv?.vehicule) ? how(me, x, lv?.vehicule) + '<br>' : ''}💰 Solde à encaisser : <b>${fcfa(x.solde)}</b></p>
<div class=ac><a class="btn s" href="tel:+${intl(x.tel)}">Appeler</a><a class="btn s wa" href="${wa(x.tel, 'Bonjour, je suis votre livreur Pi-Shop pour la commande ' + x.ref)}">WhatsApp</a><a class="btn s o" href="navigation.html?id=${esc(x.id)}">Navigation</a>${x.statut !== 'livraison' ? `<button class="btn s" data-a=go data-i="${esc(x.id)}">Je pars</button>` : `<button class="btn s" data-a=done data-i="${esc(x.id)}">Livrée – solde encaissé</button>`}</div></div>`).join('') || '<p class="card mu">Aucune livraison assignée pour le moment.</p>');
    };
    M().onclick = async e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'loc') return locate(p => { me = p; draw(); });
      if (b.dataset.a === 'stop') { stopSharing(); return draw(); }
      try {
        await db.setStatus(b.dataset.i, b.dataset.a === 'go' ? 'livraison' : 'livree');
        if (b.dataset.a === 'go') { startSharing(user); toast('Bonne route ! Votre position est partagée avec le client 🛵'); } else toast('Livraison terminée ✔');
        draw();
      } catch (x) { toast(x.message); }
    };
    draw();
  },
  async carte({ user }) {
    const [all, sl, lv] = await Promise.all([mine(user), slots(), db.get('livreurs', user.id)]), o = tournee(all.filter(x => ACTIVE.includes(x.statut)), debuts(sl)); let me = null;
    syncSharing(user, all);
    M().innerHTML = `<h1>Carte des livraisons</h1>${o.length ? `<div class=card><label class=fl>Livraison<select id=cs>${o.map(x => `<option value="${esc(x.id)}">${esc(x.ref)} – ${esc(x.nom)}</option>`).join('')}</select></label><div id=mp></div><p id=ei></p><div id=ml class=ac></div></div>` : '<p class="card mu">Aucune livraison à afficher.</p>'}`;
    if (!o.length) return;
    const show = () => {
      const x = o.find(y => y.id === $('#cs').value);
      $('#mp').innerHTML = x.lat != null ? `<iframe loading=lazy title="Carte" src="${osm(x.lat, x.lng)}"></iframe>` : '<p class=mu>Le client n’a pas partagé sa position GPS : utilisez l’adresse.</p>';
      $('#ei').innerHTML = how(me, x, lv?.vehicule);
      $('#ml').innerHTML = `<button class="btn s o" id=lc>📍 Ma position</button><a class="btn s" href="${gmapsRoute([x], me)}" target=_blank rel=noopener>Itinéraire Google Maps</a><a class="btn s o" href="navigation.html?id=${esc(x.id)}">Détails</a><a class="btn s o" href="${gmapsRoute(o, me)}" target=_blank rel=noopener>Toute la tournée</a>`;
      $('#lc').onclick = () => locate(p => { me = p; show(); });
    };
    $('#cs').onchange = show; show();
  },
  async navigation({ user }) {
    const [all, lv] = await Promise.all([mine(user), db.get('livreurs', user.id)]), x = all.find(o => o.id === qs('id')); let me = null;
    if (!x) { M().innerHTML = '<div class=card>Livraison introuvable. <a href="livraisons.html">Mes livraisons</a></div>'; return; }
    syncSharing(user, all);
    const draw = () => {
      M().innerHTML = `<h1>Navigation – ${esc(x.ref)}</h1><div class=card><p>👤 ${esc(x.nom)}<br>📍 ${esc(x.zone)} – ${esc(x.adresse)}<br>${x.lat != null ? `🛰️ ${x.lat}, ${x.lng}` : 'Pas de position GPS : suivez l’adresse.'}${how(me, x, lv?.vehicule) ? '<br>' + how(me, x, lv?.vehicule) : ''}</p><div class=ac><a class=btn href="${gmapsRoute([x], me)}" target=_blank rel=noopener>Ouvrir l’itinéraire Google Maps</a><button class="btn o" id=lc>📍 Temps estimé</button>${x.lat != null ? `<a class="btn o" href="geo:${x.lat},${x.lng}?q=${x.lat},${x.lng}">Application GPS</a><a class="btn o" href="https://waze.com/ul?ll=${x.lat},${x.lng}&navigate=yes" target=_blank rel=noopener>Waze</a>` : ''}<a class="btn s" href="tel:+${intl(x.tel)}">Appeler</a><a class="btn s wa" href="${wa(x.tel, 'Bonjour, je suis votre livreur Pi-Shop, je suis en route.')}">WhatsApp</a></div></div>${x.lat != null ? `<iframe loading=lazy title="Carte" src="${osm(x.lat, x.lng)}"></iframe>` : ''}<p><a href="livraisons.html">← Retour aux livraisons</a></p>`;
      $('#lc').onclick = () => locate(p => { me = p; draw(); });
    };
    draw();
  },
  async historique({ user }) {
    const o = (await mine(user)).filter(x => x.statut === 'livree');
    M().innerHTML = `<h1>Historique</h1>${stats([['Livraisons effectuées', o.length], ['Soldes encaissés', fcfa(o.reduce((s, x) => s + x.solde, 0))]])}${tbl(['Commande', 'Date', 'Client', 'Zone', 'Solde'], o.map(x => [esc(x.ref), fd(x.date_creneau), esc(x.nom), esc(x.zone), fcfa(x.solde)]))}`;
  },
  // Revenus : part du livreur (réglée par l'administrateur) sur les frais de livraison des commandes livrées
  async revenus({ user }) {
    const [o, part] = await Promise.all([mine(user), db.param('part_livreur', 100)]), done = o.filter(x => x.statut === 'livree');
    const gain = l => fcfa(Math.round(l.reduce((s, x) => s + x.livraison, 0) * part / 100)), from = n => localDay(new Date(Date.now() - n * 864e5));
    M().innerHTML = `<h1>Revenus</h1>${stats([['Aujourd’hui', gain(done.filter(x => x.date_creneau === localDay()))], ['7 derniers jours', gain(done.filter(x => x.date_creneau >= from(6)))], ['30 derniers jours', gain(done.filter(x => x.date_creneau >= from(29)))], ['Total', gain(done)]])}<p class=mu>Votre part : ${part} % des frais de livraison de chaque commande livrée.</p>${tbl(['Commande', 'Date', 'Zone', 'Frais de livraison', 'Votre part'], done.slice(0, 50).map(x => [esc(x.ref), fd(x.date_creneau), esc(x.zone), fcfa(x.livraison), gain([x])]))}`;
  },
  async profil({ user }) {
    const l = await db.get('livreurs', user.id);
    editor('Mon profil livreur', [{ table: 'profils', id: user.id, data: user, fields: [{ k: 'nom', l: 'Nom complet', req: 1 }, { k: 'tel', l: 'Téléphone', t: 'tel', req: 1 }] }, { table: 'livreurs', id: user.id, data: l || {}, fields: [{ k: 'zone', l: 'Zone de travail' }, { k: 'vehicule', l: 'Véhicule (moto, vélo, voiture…)' }] }]);
  },
  notifications: ({ user }) => notifPage(user),
  parametres() { settings(); }
};
