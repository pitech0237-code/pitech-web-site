// Composants réutilisables : tableaux, statistiques, formulaires, CRUD générique, fiche commande, créneaux.
import { $, R, C, db, auth, esc, fcfa, fd, toast, badge, ST, optTxt, wa, intl, enableNotifs, notifSupported } from './core.js';

export const tbl = (heads, rows) => rows.length ? `<div class=tw><table class=tb><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="card mu">Aucune donnée pour le moment.</p>';
export const stats = a => `<div class=grid>${a.map(([l, v]) => `<div class="card st"><small>${l}</small><b>${v}</b></div>`).join('')}</div>`;
export const bars = (labels, vals, fmt = fcfa) => { const m = Math.max(...vals, 1); return `<div class=bars role=img aria-label="Graphique : ${labels.map((l, i) => `${l} ${fmt(vals[i])}`).join(', ')}">${vals.map((v, i) => `<div style="height:${Math.max(2, v / m * 100)}%" title="${fmt(v)}"><small>${labels[i]}</small></div>`).join('')}</div><div style="height:1.6rem"></div>`; };
export const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const last7 = () => [...Array(7)].map((_, i) => localDay(new Date(Date.now() - (6 - i) * 864e5)));

/* ---------- Formulaires ---------- */
// Champ : { k:clé, l:libellé, t:type, opts:[valeur|[valeur,libellé]], req, ph, d:défaut }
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
  if (f.t === 'number') return [f.k, raw === '' ? (f.req ? 0 : null) : f.dec ? +raw : Math.round(+raw)];
  return [f.k, raw.trim()];
}));

// Formulaire d'édition multi-tables : groups = [{ table, id, fields, data }]
export function editor(title, groups) {
  $('#main').innerHTML = `<h1>${title}</h1><form id=ed class=card>${groups.flatMap(g => g.fields.map(f => field(f, g.data[f.k]))).join('')}<button class=btn>Enregistrer</button></form>`;
  $('#ed').onsubmit = async e => { e.preventDefault(); try { for (const g of groups) await db.set(g.table, g.id, readForm(e.target, g.fields)); toast('Enregistré ✔'); } catch (x) { toast(x.message); } };
}

/* ---------- CRUD générique ----------
 c = { title, table, rows(), cols:[[titre, fn(row)]], fields?, base?, acts?(row)->[[clé,libellé,href?]], on:{clé:fn(row)}, del?, addHref? } */
export async function crud(c, el = $('#main')) {
  const canDel = c.del === true || (c.fields && c.del !== false);
  const draw = async () => {
    const rows = await c.rows();
    el.innerHTML = `<div class=bar><h2>${c.title}</h2>${c.fields ? '<button class=btn id=add>+ Ajouter</button>' : c.addHref ? `<a class=btn href="${c.addHref}">+ Ajouter</a>` : ''}</div>` +
      tbl(c.cols.map(x => x[0]).concat(['']), rows.map(r => c.cols.map(x => x[1](r)).concat([`<div class=ac>${[...(c.acts ? c.acts(r) : []), ...(c.fields ? [['edit', 'Modifier']] : []), ...(canDel ? [['del', 'Supprimer']] : [])].map(([k, l, h]) => h ? `<a class="btn s o" href="${h}">${l}</a>` : `<button class="btn s o" data-a="${k}" data-i="${esc(r.id)}">${l}</button>`).join('')}</div>`])));
    el.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'add') return dlg();
      const r = rows.find(x => x.id === b.dataset.i), k = b.dataset.a; if (!r) return;
      try {
        if (k === 'edit') return dlg(r);
        if (k === 'del') { if (confirm('Supprimer cet élément ?')) { await db.del(c.table, r.id); toast('Supprimé'); draw(); } return; }
        await c.on[k](r); draw();
      } catch (x) { toast(x.message); }
    };
  };
  const dlg = r => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form class=fm><h2>${r ? 'Modifier' : 'Ajouter'}</h2>${c.fields.map(f => field(f, r?.[f.k])).join('')}<div class=ac><button class=btn>Enregistrer</button><button type=button class="btn o" id=x>Annuler</button></div></form>`;
    document.body.append(d); d.showModal(); d.onclose = () => d.remove(); $('#x', d).onclick = () => d.remove(); $('input,select,textarea', d)?.focus();
    $('form', d).onsubmit = async e => { e.preventDefault(); try { const v = readForm(e.target, c.fields); r ? await db.set(c.table, r.id, v) : await db.add(c.table, { ...(c.base || {}), ...v }); toast('Enregistré ✔'); d.remove(); draw(); } catch (x) { toast(x.message); } };
  };
  await draw();
}

/* ---------- Commande : frise de suivi, fiche, message WhatsApp ---------- */
export const STEPS = ['attente', 'confirmee', 'preparation', 'livraison', 'livree'];
export const tlHtml = o => o.statut === 'annulee' ? '' : `<ol class=tl>${STEPS.map((s, i) => `<li class="${i <= STEPS.indexOf(o.statut) ? 'on' : ''}">${ST[s]}</li>`).join('')}</ol>`;

export const waText = o => ['*NOUVELLE COMMANDE PI-SHOP*', `N° : ${o.ref}`, '', `Client : ${o.nom} (${o.tel})`, `Zone : ${o.zone}`, `Adresse : ${o.adresse}`,
  ...(o.lat ? [`Position GPS : https://maps.google.com/?q=${o.lat},${o.lng}`] : []), `Créneau : ${o.date_creneau} ${o.creneau?.libelle || ''}`, '', '*Produits*',
  ...o.lignes.map(l => `• ${l.qte}x ${l.titre}${optTxt(l.options) ? ` (${optTxt(l.options)})` : ''} : ${fcfa(l.prix * l.qte)}${l.note ? `\n  Note : ${l.note}` : ''}`), '',
  `Sous-total : ${fcfa(o.sous_total)}`, `Livraison : ${fcfa(o.livraison)}`, `*Total : ${fcfa(o.total)}*`, `Acompte${o.taux_acompte ? ` (${o.taux_acompte} %)` : ''} : ${fcfa(o.acompte)}`, `Solde à la livraison : ${fcfa(o.solde)}`].join('\n');

export const orderHtml = o => `<div class=card><div class=bar><h2>${esc(o.ref)}</h2>${badge(o.statut)}</div>${tlHtml(o)}
<p>📅 ${fd(o.date_creneau)} · ${esc(o.creneau?.libelle || '')}<br>📍 ${esc(o.zone)} – ${esc(o.adresse)}${o.lat ? ` <a href="https://maps.google.com/?q=${o.lat},${o.lng}" target=_blank rel=noopener>(carte)</a>` : ''}</p>
${tbl(['Article', 'Qté', 'Prix'], o.lignes.map(l => [esc(l.titre) + (optTxt(l.options) ? `<br><small>${esc(optTxt(l.options))}</small>` : ''), l.qte, fcfa(l.prix * l.qte)]))}
<p>Sous-total ${fcfa(o.sous_total)} · Livraison ${fcfa(o.livraison)}<br><b>Total ${fcfa(o.total)}</b></p>
${tbl(['Paiement', 'Montant', 'Statut', 'Reçu'], o.paiements.map(p => [p.type === 'acompte' ? `Acompte${o.taux_acompte ? ` (${o.taux_acompte} %)` : ''}` : 'Solde (à la livraison)', fcfa(p.montant), badge(p.statut), p.statut === 'paye' ? esc(p.recu) : '—']))}
${o.livreur ? `<p>🛵 Livreur : ${esc(o.livreur.nom)} <a class="btn s" href="tel:+${intl(o.livreur.tel)}">Appeler</a> <a class="btn s wa" href="${wa(o.livreur.tel, 'Bonjour, commande ' + o.ref)}">WhatsApp</a></p>` : ''}
${o.statut === 'attente' ? '<details><summary>Modifier le créneau (avant validation)</summary><form id=slf class=np><div id=slp></div><button class=btn>Changer le créneau</button></form></details>' : ''}</div>`;

// Active la modification du créneau d'une commande encore « en attente »
export function bindOrder(o, tel, reload) {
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
export function settings(extra = '') {
  $('#main').innerHTML = `<h1>Paramètres</h1><div class=card><label class=fl>Thème<select id=tm><option value=light>Clair</option><option value=dark>Sombre</option></select></label><label class=fl><input type=checkbox id=nt ${localStorage.pishop_notif !== '0' ? 'checked' : ''}> Recevoir les notifications</label>${notifSupported() ? `<p class=mu id=ns>Navigateur : ${Notification.permission === 'granted' ? 'autorisées ✔' : Notification.permission === 'denied' ? 'bloquées (réglages du navigateur)' : 'non activées'}</p><button type=button class="btn s o" id=ne>Activer les notifications du navigateur</button>` : ''}</div>${extra}<div class=card><button class="btn o" id=lg>Se déconnecter</button></div>`;
  $('#tm').value = document.documentElement.dataset.theme;
  $('#tm').onchange = e => { localStorage.theme = e.target.value; document.documentElement.dataset.theme = e.target.value; };
  $('#nt').onchange = e => { localStorage.pishop_notif = e.target.checked ? '1' : '0'; };
  const ne = $('#ne'); if (ne) ne.onclick = async () => { try { await enableNotifs(); $('#nt').checked = true; $('#ns').textContent = 'Navigateur : autorisées ✔'; toast('Notifications activées ✔'); } catch (x) { toast(x.message); } };
  $('#lg').onclick = async () => { await auth.logout(); location.href = R; };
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
