// Composants réutilisables : tableaux, statistiques, formulaires, CRUD générique, fiche commande, créneaux.
import { uploadAvatar } from './db.js';
import { $, R, C, db, auth, avatar, esc, fcfa, fd, toast, badge, ST, optTxt, wa, intl } from './core.js';

export const tbl = (heads, rows) => rows.length ? `<div class=tw><table class=tb><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td data-l="${heads[i] || ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="card mu">Aucune donnée pour le moment.</p>';
export const stats = a => `<div class=grid>${a.map(([l, v]) => `<div class="card st"><small>${l}</small><b>${v}</b></div>`).join('')}</div>`;
export const bars = (labels, vals, fmt = fcfa) => { const m = Math.max(...vals, 1); return `<div class=bars role=img aria-label="Graphique : ${labels.map((l, i) => `${l} ${fmt(vals[i])}`).join(', ')}">${vals.map((v, i) => `<div style="height:${Math.max(2, v / m * 100)}%" title="${fmt(v)}"><small>${labels[i]}</small></div>`).join('')}</div><div style="height:1.6rem"></div>`; };
export const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const last7 = () => [...Array(7)].map((_, i) => localDay(new Date(Date.now() - (6 - i) * 864e5)));

/* ---------- Formulaires ---------- */
// Champ : { k:clé, l:libellé, t:type, opts:[valeur|[valeur,libellé]], req, ph, d:défaut, nul:1 (vide = null) }
export const field = (f, v) => {
  v = v ?? f.d ?? '';
  const a = `name="${f.k}" id="f-${f.k}"${f.req ? ' required' : ''}${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}`;
  const c = f.t === 'textarea' ? `<textarea ${a} rows=3>${esc(v)}</textarea>`
    : f.t === 'select' ? `<select ${a}>${f.opts.map(o => { const [x, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(x)}"${String(x) === String(v) ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`
    : f.t === 'checkbox' ? `<input type=checkbox ${a}${v ? ' checked' : ''}>`
    : `<input type="${f.t || 'text'}" ${a} value="${esc(v)}"${f.t === 'number' ? (f.dec ? ' step=any' : ' step=1 min=0') : ''}>`;
  return `<label class=fl>${f.l}${c}</label>`;
};
// Lecture d'un formulaire : nombres entiers par défaut (colonnes integer), décimaux avec dec:1 ; un nombre facultatif vide devient null
export const readForm = (form, fields) => Object.fromEntries(fields.map(f => {
  const el = form.elements[f.k], raw = el.value;
  if (f.t === 'checkbox') return [f.k, el.checked];
  if (f.nul && raw === '') return [f.k, null];
  if (f.t === 'number') return [f.k, raw === '' ? (f.req ? 0 : null) : f.dec ? +raw : Math.round(+raw)];
  return [f.k, raw.trim()];
}));

// Formulaire d'édition multi-tables : groups = [{ table, id, fields, data }]
export function editor(title, groups) {
  const me = groups.find(g => g.table === 'profils');       // la photo de profil accompagne toujours le profil
  $('#main').innerHTML = `<h1>${title}</h1>${me ? `<div class=card><div class=bar><span id=av>${avatar(me.data)}</span><label class="btn s o">Changer la photo<input type=file id=pf accept="image/*" hidden></label></div></div>` : ''}<form id=ed class=card>${groups.flatMap(g => g.fields.map(f => field(f, g.data[f.k]))).join('')}<button class=btn>Enregistrer</button></form>`;
  $('#ed').onsubmit = async e => { e.preventDefault(); try { for (const g of groups) await db.set(g.table, g.id, readForm(e.target, g.fields)); toast('Enregistré ✔'); } catch (x) { toast(x.message); } };
  const pf = $('#pf'); if (pf) pf.onchange = async () => {
    try { me.data.photo = await uploadAvatar(pf.files[0], me.id); await db.set('profils', me.id, { photo: me.data.photo }); $('#av').innerHTML = avatar(me.data); toast('Photo mise à jour ✔'); } catch (x) { toast(x.message); }
  };
}

/* ---------- CRUD générique ----------
 c = { title, table, rows(), cols:[[titre, fn(row)]], fields? (tableau ou fonction qui le retourne), base?, acts?(row)->[[clé,libellé,href?]], on:{clé:fn(row)}, del?, addHref? } */
export async function crud(c, el) {
  const top = !el; el ||= $('#main');            // page entière : titre de niveau 1 ; section d'une page : niveau 2
  const canDel = c.del === true || (c.fields && c.del !== false);
  let rows = [];
  // Affiche la liste ; c.size = lignes par page (« Voir plus » charge la suite) ; n = nombre de lignes à recharger après une action
  const draw = async (append, n) => {
    const page = await c.rows(append ? rows.length : 0, n || c.size); rows = append ? rows.concat(page) : page;
    const more = !!c.size && page.length >= (n || c.size);
    el.innerHTML = `<div class=bar><h${top ? 1 : 2}>${c.title}</h${top ? 1 : 2}>${c.fields ? '<button class=btn data-add>+ Ajouter</button>' : c.addHref ? `<a class=btn href=\"${c.addHref}\">+ Ajouter</a>` : ''}</div>` +
      tbl(c.cols.map(x => x[0]).concat(['']), rows.map(r => c.cols.map(x => x[1](r)).concat([`<div class=ac>${[...(c.acts ? c.acts(r) : []), ...(c.fields ? [['edit', 'Modifier']] : []), ...(canDel ? [['del', 'Supprimer']] : [])].map(([k, l, h]) => h ? `<a class=\"btn s o\" href=\"${h}\">${l}</a>` : `<button class=\"btn s o\" data-a=\"${k}\" data-i=\"${esc(r.id)}\">${l}</button>`).join('')}</div>`]))) +
      (more ? '<button class="btn o more" data-more>Voir plus</button>' : '');
    const redraw = () => draw(false, rows.length);
    el.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-add')) return dlg();
      if (b.hasAttribute('data-more')) return draw(true).catch(x => toast(x.message));
      const r = rows.find(x => x.id === b.dataset.i), k = b.dataset.a; if (!r) return;
      try {
        if (k === 'edit') return dlg(r);
        if (k === 'del') { if (confirm('Supprimer cet élément ?')) { await db.del(c.table, r.id); toast('Supprimé'); redraw(); } return; }
        await c.on[k](r); redraw();
      } catch (x) { toast(x.message); }
    };
  };
  const dlg = r => {
    const fs = typeof c.fields === 'function' ? c.fields() : c.fields, d = document.createElement('dialog');
    d.innerHTML = `<form class=fm><h2>${r ? 'Modifier' : 'Ajouter'}</h2>${fs.map(f => field(f, r?.[f.k])).join('')}<div class=ac><button class=btn>Enregistrer</button><button type=button class="btn o" id=x>Annuler</button></div></form>`;
    document.body.append(d); d.showModal(); d.onclose = () => d.remove(); $('#x', d).onclick = () => d.remove(); $('input,select,textarea', d)?.focus();
    $('form', d).onsubmit = async e => { e.preventDefault(); try { const v = readForm(e.target, fs); r ? await db.set(c.table, r.id, v) : await db.add(c.table, { ...(c.base || {}), ...v }); toast('Enregistré ✔'); d.remove(); draw(false, rows.length || undefined); } catch (x) { toast(x.message); } };
  };
  await draw();
}

/* ---------- Commande : frise de suivi, fiche, message WhatsApp ---------- */
export const STEPS = ['attente', 'confirmee', 'preparation', 'livraison', 'livree'];
export const tlHtml = o => o.statut === 'annulee' ? '' : `<ol class=tl>${STEPS.map((s, i) => `<li class="${i <= STEPS.indexOf(o.statut) ? 'on' : ''}">${ST[s]}</li>`).join('')}</ol>`;

export const waText = o => ['*Commande Pi-Shop*', `N° ${o.ref}`, '',
  ...o.lignes.map(l => `- ${l.titre}${optTxt(l.options) ? ` (${optTxt(l.options)})` : ''} x${l.qte} : ${fcfa(l.prix * l.qte)}${l.note ? `\n  Note : ${l.note}` : ''}`),
  `Livraison : ${fcfa(o.livraison)}`, `*Total : ${fcfa(o.total)}*`, `Acompte : ${fcfa(o.acompte)}`, `Reste à payer : ${fcfa(o.solde)}`, '',
  `Client : ${o.nom}`, `Numéro client : ${o.tel}`, `Adresse : ${o.adresse}, ${o.zone}`,
  ...(o.lat && o.lng ? [`Position GPS : https://maps.google.com/?q=${o.lat},${o.lng}`] : []),
  `Créneau : ${String(o.date_creneau).slice(8, 10)}/${String(o.date_creneau).slice(5, 7)}, ${o.creneau?.libelle || ''}`, '',
  // Lien direct pour la boutique : connexion demandée, puis la commande s'affiche seule
  `Ouvrir la commande : ${new URL(`${o.lignes[0]?.vendeur_id ? '/vendeur' : '/admin'}/commandes.html?ref=${encodeURIComponent(o.ref)}`, location.origin).href}`].join('\n');

export const orderHtml = o => `<div class=card><div class=bar><h2>${esc(o.ref)}</h2>${badge(o.statut)}</div>${tlHtml(o)}
<p>📅 ${fd(o.date_creneau)} · ${esc(o.creneau?.libelle || '')}<br>📍 ${esc(o.zone)} – ${esc(o.adresse)}${o.lat ? ` <a href="https://maps.google.com/?q=${o.lat},${o.lng}" target=_blank rel=noopener>(carte)</a>` : ''}</p>
${tbl(['Article', 'Qté', 'Prix'], o.lignes.map(l => [esc(l.titre) + (optTxt(l.options) ? `<br><small>${esc(optTxt(l.options))}</small>` : ''), l.qte, fcfa(l.prix * l.qte)]))}
<p>Sous-total ${fcfa(o.sous_total)} · Livraison ${fcfa(o.livraison)}<br><b>Total ${fcfa(o.total)}</b></p>
${tbl(['Paiement', 'Montant', 'Statut', 'Reçu'], o.paiements.map(p => [p.type === 'acompte' ? `Acompte${o.taux_acompte ? ` (${o.taux_acompte} %)` : ''}` : 'Solde (à la livraison)', fcfa(p.montant), badge(p.statut), p.statut === 'paye' ? esc(p.recu) : '—']))}
${o.livreur ? `<p>🛵 Livreur : ${esc(o.livreur.nom)} <a class="btn s" href="tel:+${intl(o.livreur.tel)}">Appeler</a> <a class="btn s wa" href="${wa(o.livreur.tel, 'Bonjour, commande ' + o.ref)}">WhatsApp</a></p>` : ''}
${o.statut === 'livraison' && o.livreur_id ? '<div id=lv class=np></div>' : ''}
${o.statut === 'attente' ? `<details class=np><summary>Modifier la commande (avant validation)</summary><form id=mdf>${field({ k: 'nom', l: 'Nom', req: 1 }, o.nom)}${field({ k: 'tel', l: 'Téléphone', t: 'tel', req: 1 }, o.tel)}${field({ k: 'adresse', l: 'Adresse de livraison', req: 1 }, o.adresse)}<button class=btn>Enregistrer mes coordonnées</button></form><form id=slf><div id=slp></div><button class=btn>Changer le créneau</button></form></details>` : ''}
<div class="ac np">${o.statut !== 'annulee' ? `<a class="btn s o" href="facture.html?ref=${encodeURIComponent(o.ref)}&tel=${encodeURIComponent(o.tel)}">Facture</a>` : ''}${o.statut === 'attente' ? '<button class="btn s o" type=button id=cn>Annuler la commande</button>' : ''}</div></div>`;

// Mémorise le nouveau téléphone d'une commande suivie sur cet appareil (clé de suivi pour les invités)
const rememberTel = (ref, tel) => { try { localStorage.pishop_refs = JSON.stringify(JSON.parse(localStorage.pishop_refs || '[]').map(r => r.ref === ref ? { ref, tel } : r)); } catch { } };

// Active la modification des coordonnées, du créneau et l'annulation d'une commande encore « en attente »
export function bindOrder(o, tel, reload) {
  if (o.statut === 'livraison' && o.livreur_id) import('./modules/livraison.js').then(m => m.trackCourier(o, $('#lv')));   // position du livreur, chargée à la demande
  const cn = $('#cn'); if (cn) cn.onclick = async () => { if (!confirm('Annuler cette commande ?')) return; try { await db.cancel(o.ref, tel); toast('Commande annulée'); reload(); } catch (x) { toast(x.message); } };
  const mf = $('#mdf'); if (mf) mf.onsubmit = async e => {
    e.preventDefault();
    try { const r = await db.modify(o.ref, tel, { nom: mf.nom.value, tel: mf.tel.value, adresse: mf.adresse.value }); rememberTel(r.ref, r.tel); const sf = $('#sf'); if (sf?.tel) sf.tel.value = r.tel; toast('Coordonnées modifiées ✔'); reload(); } catch (x) { toast(x.message); }
  };
  const f = $('#slf'); if (!f) return;
  slotPicker($('#slp'), { date: o.date_creneau, sel: o.creneau_id });
  f.onsubmit = async e => { e.preventDefault(); try { await db.changeSlot(o.ref, tel, f.date.value, f.creneau.value); toast('Créneau modifié ✔'); reload(); } catch (x) { toast(x.message); } };
}

// Sélecteur de date + créneaux avec places restantes (max par créneau défini en base)
export async function slotPicker(el, { date, sel } = {}) {
  const slots = (await db.list('creneaux', { actif: true })).sort((a, b) => a.debut.localeCompare(b.debut)), today = localDay(), max = localDay(new Date(Date.now() + 7 * 864e5));
  el.innerHTML = `<label class=fl>Date de livraison<input type=date name=date min="${today}" max="${max}" value="${date && date >= today ? date : today}" required></label><div class=slots id=sls></div>`;
  const d = $('input[name=date]', el);
  const draw = async () => {
    const load = await db.slotLoad(d.value), h = new Date().toTimeString().slice(0, 5);
    $('#sls', el).innerHTML = slots.map(s => { const left = s.max - (load[s.id] || 0), past = d.value === today && s.fin.slice(0, 5) <= h, off = left <= 0 || past; return `<label class="sl${off ? ' off' : ''}"><span><input type=radio name=creneau value="${s.id}"${off ? ' disabled' : ''}${s.id === sel && d.value === date ? ' checked' : ''} required>${esc(s.libelle)}</span><small>${past ? 'Passé' : left <= 0 ? 'Complet' : left + ' place' + (left > 1 ? 's' : '')}</small></label>`; }).join('') || '<p class=mu>Aucun créneau disponible.</p>';
  };
  d.onchange = draw; await draw();
}

/* ---------- Paramètres (thème, notifications, déconnexion) ---------- */
export async function settings(extra = '') {
  const [user, push] = await Promise.all([auth.me().catch(() => null), import('./modules/push.js')]);
  const pr = { push: true, email: true, whatsapp: false, ...(user ? await db.get('preferences', user.id).catch(() => null) : null) }, sup = push.pushSupported();
  const box = (id, on, l, off = '') => `<label class=fl><input type=checkbox id=${id} ${on ? 'checked' : ''} ${off}> ${l}</label>`;
  $('#main').innerHTML = `<h1>Paramètres</h1><div class=card><label class=fl>Thème<select id=tm><option value=light>Clair</option><option value=dark>Sombre</option></select></label></div>${user ? `<div class=card><h2>Notifications</h2>${box('np', pr.push && localStorage.pishop_push, 'Sur cet appareil (push)', sup ? '' : 'disabled')}${sup ? '' : '<p class=mu>Le push n’est pas disponible sur cet appareil ou n’est pas encore configuré.</p>'}${box('ne', pr.email, 'Par e-mail')}${box('nw', pr.whatsapp, 'Par WhatsApp (numéro de votre profil)')}<p class=mu>Vos notifications restent toujours visibles dans l’application.</p></div>` : ''}${extra}<div class=card><button class="btn o" id=lg>Se déconnecter</button></div>`;
  $('#tm').value = document.documentElement.dataset.theme;
  $('#tm').onchange = e => { localStorage.theme = e.target.value; document.documentElement.dataset.theme = e.target.value; };
  const save = async patch => { Object.assign(pr, patch); await db.upsert('preferences', [{ id: user.id, push: pr.push, email: pr.email, whatsapp: pr.whatsapp, maj_le: new Date().toISOString() }]); toast('Préférence enregistrée ✔'); };
  const bind = (id, key) => { const el = $('#' + id); if (el) el.onchange = async () => { try { await save({ [key]: el.checked }); } catch (x) { el.checked = !el.checked; toast(x.message); } }; };
  bind('ne', 'email'); bind('nw', 'whatsapp');
  const np = $('#np'); if (np) np.onchange = async () => { try { np.checked ? await push.enablePush() : await push.disablePush(); await save({ push: np.checked }); } catch (x) { np.checked = !np.checked; toast(x.message); } };
  $('#lg').onclick = async () => { await push.disablePush(); await auth.logout(); location.href = R; };
}

/* ---------- Notifications (tous rôles) ---------- */
export async function notifPage(user) {
  const draw = async () => {
    const n = await db.list('notifications', { user_id: user.id });
    $('#main').innerHTML = `<div class=bar><h1>Notifications</h1>${n.some(x => !x.lu) ? '<button class="btn s o" id=ra>Tout marquer comme lu</button>' : ''}</div>${n.map(x => `<div class=card style="${x.lu ? '' : 'border-color:var(--pr)'}"><b>${esc(x.titre)}</b><br>${esc(x.texte)}<br><small class=mu>${fd(x.cree_le)}</small></div>`).join('') || '<p class="card mu">Aucune notification.</p>'}`;
    const b = $('#ra'); if (b) b.onclick = async () => { for (const x of n.filter(y => !y.lu)) await db.set('notifications', x.id, { lu: true }); draw(); };
  };
  draw();
}
