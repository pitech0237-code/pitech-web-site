// Espace public : catalogue, panier, créneau, acompte (10 à 50 %), commande WhatsApp, suivi.
import { $, R, C, db, cart, esc, fcfa, fd, qs, wa, toast, pcard, OPTS, optTxt, badge, clampPct, pctOptions, intl as pn } from '../core.js';
import { tbl, field, orderHtml, bindOrder, slotPicker, waText } from '../ui.js';
const M = () => $('#main');
const DK = 'pishop_draft';
const draft = () => { try { return JSON.parse(localStorage[DK] || '{}'); } catch { return {}; } };
const refs = () => { try { return JSON.parse(localStorage.pishop_refs || '[]'); } catch { return []; } };
const addRef = (ref, tel) => localStorage.pishop_refs = JSON.stringify([{ ref, tel }, ...refs().filter(r => r.ref !== ref)].slice(0, 30));
// Met à jour le titre, la description et les balises sociales d'une page dynamique (fiche produit)
const seo = ({ title, desc, image, data }) => {
  document.title = title;
  const m = (sel, v) => { const e = document.querySelector(sel); if (e && v) e.setAttribute('content', v); };
  m('meta[name=description]', desc); m('meta[property="og:title"]', title); m('meta[name="twitter:title"]', title); m('meta[property="og:description"]', desc); m('meta[name="twitter:description"]', desc);
  if (image) { m('meta[property="og:image"]', image); m('meta[name="twitter:image"]', image); }
  const url = location.origin + location.pathname + location.search, c = document.querySelector('link[rel=canonical]'); if (c) c.href = url; m('meta[property="og:url"]', url);
  if (data) { let j = document.getElementById('ld'); if (!j) { j = document.createElement('script'); j.type = 'application/ld+json'; j.id = 'ld'; document.head.append(j); } j.textContent = JSON.stringify(data); }
};
const empty = () => { M().innerHTML = `<div class=card><h1>Votre panier est vide</h1><a class=btn href="${R}boutique/catalogue.html">Voir le catalogue</a></div>`; };

// Liste filtrable (catalogue et recherche) : filtres en GET, aucun rechargement de données inutile
async function listing(title) {
  const [cats, prods] = await Promise.all([db.list('categories', { actif: true }), db.list('produits', { actif: true })]);
  const f = { q: (qs('q') || '').toLowerCase(), cat: qs('cat') || '', lieu: qs('lieu') || '', max: +qs('max') || Infinity };
  const lieux = [...new Set(prods.map(p => p.lieu))];
  const res = prods.filter(p => (!f.q || (p.titre + ' ' + p.lieu).toLowerCase().includes(f.q)) && (!f.cat || p.categorie === f.cat) && (!f.lieu || p.lieu === f.lieu) && (p.prix_promo || p.prix) <= f.max);
  M().innerHTML = `<h1>${title}</h1><form class="card filters" method=get><label class=fl>Recherche<input name=q value="${esc(qs('q') || '')}" placeholder="Ex. sneakers"></label><label class=fl>Catégorie<select name=cat><option value="">Toutes</option>${cats.map(c => `<option value="${esc(c.slug)}"${c.slug === f.cat ? ' selected' : ''}>${esc(c.nom)}</option>`).join('')}</select></label><label class=fl>Quartier<select name=lieu><option value="">Tous</option>${lieux.map(l => `<option${l === f.lieu ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label class=fl>Prix max<input name=max type=number min=0 value="${qs('max') || ''}"></label><button class=btn>Filtrer</button></form><p class=mu>${res.length} article${res.length > 1 ? 's' : ''}</p><div class=grid>${res.map(pcard).join('') || '<p class="card mu">Aucun article ne correspond. Essayez un autre quartier ou un budget plus large.</p>'}</div>`;
}

// Formulaire livraison + créneau + GPS, partagé par « Paiement » et « Commande WhatsApp »
async function checkout(user, label, go) {
  if (!cart.get().length) return empty();
  const [zones, adr] = await Promise.all([db.list('zones', { actif: true }), user ? db.list('adresses', { user_id: user.id }) : []]);
  const d = { nom: user?.nom || '', tel: user?.tel || '', zone: localStorage.pishop_zone || zones[0]?.id, adresse: '', ...draft() };
  M().innerHTML = `<h1>Livraison et créneau</h1><form id=ck class=card>${field({ k: 'nom', l: 'Nom complet', req: 1 }, d.nom)}${field({ k: 'tel', l: 'Téléphone WhatsApp', t: 'tel', req: 1, ph: '6XXXXXXXX' }, d.tel)}
${adr.length ? `<label class=fl>Mes adresses<select id=ad><option value="">—</option>${adr.map(a => `<option value="${esc(a.id)}">${esc(a.libelle)}</option>`).join('')}</select></label>` : ''}
${field({ k: 'zone', l: 'Zone de livraison', t: 'select', opts: zones.map(z => [z.id, `${z.libelle} (${fcfa(z.frais)})`]) }, d.zone)}${field({ k: 'taux', l: `Acompte à la commande (${C.DEPOSIT.MIN} % à ${C.DEPOSIT.MAX} %)`, t: 'select', opts: pctOptions() }, clampPct(d.taux))}<p id=dp class=mu aria-live=polite></p>${field({ k: 'adresse', l: 'Adresse / point de repère', t: 'textarea', req: 1 }, d.adresse)}
<button type=button class="btn o" id=gps>📍 Partager ma position GPS</button> <small id=gs class=mu>${d.lat ? 'Position enregistrée ✔' : ''}</small>
<h3>Créneau de livraison</h3><div id=sp></div><button class=btn>${label}</button></form>`;
  if (!zones.length) { M().innerHTML = '<div class=card><h1>Livraison indisponible</h1><p>Aucune zone de livraison n’est configurée pour le moment. Contactez-nous sur WhatsApp.</p></div>'; return; }
  const dep = () => { const z = zones.find(x => x.id === $('#f-zone').value), t = cart.totals(z?.frais || 0, $('#f-taux').value); $('#dp').textContent = `Total ${fcfa(t.total)} · acompte ${fcfa(t.deposit)} maintenant, solde ${fcfa(t.balance)} à la livraison.`; };
  $('#f-zone').onchange = dep; $('#f-taux').onchange = dep; dep();
  let pos = { lat: d.lat, lng: d.lng };
  await slotPicker($('#sp'), { date: d.date, sel: d.creneau_id });
  $('#gps').onclick = () => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { pos = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }; $('#gs').textContent = 'Position enregistrée ✔'; }, () => toast('Position refusée ou indisponible'), { enableHighAccuracy: true, timeout: 15000 }) : toast('GPS non supporté par ce navigateur');
  const ad = $('#ad'); if (ad) ad.onchange = () => { const a = adr.find(x => x.id === ad.value); if (a) { $('#f-adresse').value = a.adresse; if (a.zone) $('#f-zone').value = a.zone; pos = { lat: a.lat, lng: a.lng }; $('#gs').textContent = a.lat ? 'Position enregistrée ✔' : ''; } };
  $('#ck').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    if (!f.creneau?.value) return toast('Choisissez un créneau');
    if (pn(f.tel.value).length < 11) return toast('Numéro de téléphone invalide');
    const v = { nom: f.nom.value.trim(), tel: f.tel.value.trim(), zone: f.zone.value, adresse: f.adresse.value.trim(), date: f.date.value, creneau_id: f.creneau.value, taux: clampPct(f.taux.value), ...pos };
    localStorage.pishop_zone = v.zone; localStorage[DK] = JSON.stringify(v);
    const b = $('button:last-child', f); b.disabled = true;
    try { await go(v); } catch (x) { toast(x.message); b.disabled = false; }
  };
}
const items = () => cart.get().map(x => ({ id: x.id, qte: x.qte, options: x.options, note: x.note }));

export const pages = {
  async accueil() {
    const [c, p] = await Promise.all([db.list('categories', { actif: true }), db.list('produits', { actif: true })]);
    M().innerHTML = `<section class=hero><h1>Achetez malin, livré chez vous</h1><p>Acompte de ${C.DEPOSIT.MIN} à ${C.DEPOSIT.MAX} % à la commande, le solde à la livraison. Choisissez votre créneau.</p><form action="${R}boutique/recherche.html"><input name=q placeholder="Rechercher un article" aria-label="Recherche"><button class=btn>Chercher</button></form></section><div class=chips>${c.map(x => `<a class=chip href="${R}boutique/catalogue.html?cat=${encodeURIComponent(x.slug)}">${esc(x.nom)}</a>`).join('')}</div><h2>Nouveautés</h2><div class=grid>${p.slice(0, 8).map(pcard).join('') || '<p class="card mu">Aucun produit pour le moment.</p>'}</div><p><a class=btn href="${R}boutique/catalogue.html">Tout le catalogue</a></p>`;
  },
  catalogue: () => listing('Catalogue'),
  recherche: () => listing('Recherche'),
  async categories() {
    const [c, p] = await Promise.all([db.list('categories', { actif: true }), db.list('produits', { actif: true })]);
    M().innerHTML = `<h1>Catégories</h1><div class=grid>${c.map(x => `<a class="card ch" href="${R}boutique/catalogue.html?cat=${encodeURIComponent(x.slug)}">${esc(x.nom)}<br><small class=mu>${p.filter(y => y.categorie === x.slug).length} article(s)</small></a>`).join('') || '<p class="card mu">Aucune catégorie.</p>'}</div>`;
  },
  async produit({ user }) {
    const p = await db.get('produits', qs('id'));
    if (!p || !p.actif) { M().innerHTML = `<div class=card><h1>Produit introuvable</h1><a class=btn href="${R}boutique/catalogue.html">Catalogue</a></div>`; return; }
    const opts = OPTS[p.categorie] || [], fav = user ? (await db.list('favoris', { user_id: user.id, produit_id: p.id }))[0] : null, pr = p.prix_promo || p.prix;
    M().innerHTML = `<div class=card><img src="${esc(p.image || R + 'assets/images/produit.svg')}" alt="${esc(p.titre)}" width=320 height=320 style="max-height:320px;width:auto;margin:auto"><h1>${esc(p.titre)}</h1><p><b>${fcfa(pr)}</b> ${p.prix_promo ? `<s class=mu>${fcfa(p.prix)}</s>` : ''}<br><small class=mu>📍 ${esc(p.lieu)} · ${p.stock > 0 ? 'En stock : ' + p.stock : 'Rupture de stock'}</small></p><p>${esc(p.description || '')}</p>
<form id=pf>${opts.map(([k, l, vals, req]) => `<label class=fl>${l}<select name="${k}"${req ? ' required' : ''}><option value="">${req ? 'Choisir…' : 'Aucune préférence'}</option>${vals.map(v => `<option>${v}</option>`).join('')}</select></label>`).join('')}<label class=fl>Quantité<input type=number name=q value=1 min=1 max=${Math.max(1, p.stock)}></label><div class=ac><button class=btn${p.stock > 0 ? '' : ' disabled'}>Ajouter au panier</button><a class="btn o" id=fv href="${user ? '#' : R + 'connexion.html?role=client'}">${fav ? '♥ Retirer des favoris' : '♡ Favori'}</a><a class="btn wa" href="${wa(C.WHATSAPP, `Bonjour, je suis intéressé par : ${p.titre} (${fcfa(pr)})`)}">Question sur WhatsApp</a></div></form></div>`;
    seo({ title: `${p.titre} – Pi-Shop`, desc: `${p.titre} à ${fcfa(pr)} sur Pi-Shop${p.lieu ? ' · ' + p.lieu : ''}. Livraison sur créneau, acompte de ${C.DEPOSIT.MIN} à ${C.DEPOSIT.MAX} %.`, image: p.image && /^https?:/.test(p.image) ? p.image : '', data: { '@context': 'https://schema.org', '@type': 'Product', name: p.titre, description: p.description || p.titre, ...(p.image && /^https?:/.test(p.image) ? { image: p.image } : {}), offers: { '@type': 'Offer', priceCurrency: 'XAF', price: pr, availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } } });
    $('#pf').onsubmit = e => { e.preventDefault(); if (p.stock < 1) return toast('Article en rupture de stock'); const f = e.target, o = {}; opts.forEach(([k]) => { if (f[k].value) o[k] = f[k].value; }); cart.add(p, o, Math.min(+f.q.value || 1, p.stock)); toast('Ajouté au panier ✔'); };
    if (user) $('#fv').onclick = async e => { e.preventDefault(); const cur = (await db.list('favoris', { user_id: user.id, produit_id: p.id }))[0]; cur ? await db.del('favoris', cur.id) : await db.add('favoris', { user_id: user.id, produit_id: p.id }); pages.produit({ user }); };
  },
  async panier() {
    if (!cart.get().length) return empty();
    const zones = await db.list('zones', { actif: true });
    const draw = () => {
      const zid = localStorage.pishop_zone || zones[0]?.id, z = zones.find(x => x.id === zid) || zones[0], t = cart.totals(z?.frais || 0), l = cart.get();
      if (!l.length) return empty();
      M().innerHTML = `<h1>Panier</h1><div class=card>${l.map(x => `<div class=line><div><b>${esc(x.titre)}</b><br><small class=mu>${esc(optTxt(x.options))}</small><br><input data-n="${esc(x.k)}" value="${esc(x.note)}" placeholder="Note pour le vendeur (optionnel)" aria-label="Note"></div><div style="text-align:right"><input type=number data-q="${esc(x.k)}" value=${x.qte} min=1 max=99 style="width:4.5rem" aria-label="Quantité"><br>${fcfa(x.prix * x.qte)}<br><button class="btn s o" data-d="${esc(x.k)}">Retirer</button></div></div>`).join('')}</div>
<div class=card><label class=fl>Zone de livraison<select id=zn>${zones.map(x => `<option value="${esc(x.id)}"${x.id === z?.id ? ' selected' : ''}>${esc(x.libelle)} (${fcfa(x.frais)})</option>`).join('')}</select></label>
<div class=line><span>Sous-total</span><span>${fcfa(t.sub)}</span></div><div class=line><span>Livraison</span><span>${fcfa(t.fee)}</span></div><div class="line t"><span>Total</span><span>${fcfa(t.total)}</span></div>
<div class=line><span>Acompte à la commande (${C.DEPOSIT.MIN} % à ${C.DEPOSIT.MAX} %, au choix à l’étape suivante)</span><b>${fcfa(Math.ceil(t.total * C.DEPOSIT.MIN / 100))} à ${fcfa(Math.ceil(t.total * C.DEPOSIT.MAX / 100))}</b></div><div class=line><span>Le solde est payé à la livraison</span><span></span></div>
<div class=ac><a class=btn href="${R}boutique/creneau.html">Choisir mon créneau et payer</a><a class="btn wa" href="${R}boutique/commande-whatsapp.html">Commander via WhatsApp</a><a class="btn o" href="${R}boutique/catalogue.html">Continuer mes achats</a></div></div>`;
      $('#zn').onchange = e => { localStorage.pishop_zone = e.target.value; draw(); };
      M().querySelectorAll('[data-q]').forEach(i => i.onchange = () => { cart.upd(i.dataset.q, { qte: i.value }); draw(); });
      M().querySelectorAll('[data-n]').forEach(i => i.onchange = () => cart.upd(i.dataset.n, { note: i.value }));
      M().querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cart.del(b.dataset.d); draw(); });
    };
    draw();
  },
  creneau: ({ user }) => checkout(user, 'Continuer vers le paiement', async () => { location.href = 'paiement.html'; }),
  whatsapp: ({ user }) => checkout(user, 'Enregistrer et envoyer sur WhatsApp', async v => {
    const r = await db.create({ ...v, client_id: user?.id, items: items(), mode: 'whatsapp', moyen: 'WhatsApp' });
    cart.clear(); addRef(r.ref, r.tel); location.href = `confirmation.html?ref=${encodeURIComponent(r.ref)}&tel=${encodeURIComponent(r.tel)}&wa=1`;
  }),
  async paiement({ user }) {
    const d = draft(); if (!cart.get().length || !d.creneau_id) { location.replace('creneau.html'); return; }
    const zones = await db.list('zones'), z = zones.find(x => x.id === d.zone); if (!z) { location.replace('creneau.html'); return; }
    const t = cart.totals(z.frais, d.taux), cr = (await db.list('creneaux')).find(x => x.id === d.creneau_id);
    M().innerHTML = `<h1>Paiement de l’acompte</h1><div class=card><h3>Récapitulatif</h3>${cart.get().map(x => `<div class=line><span>${x.qte}× ${esc(x.titre)} <small class=mu>${esc(optTxt(x.options))}</small></span><span>${fcfa(x.prix * x.qte)}</span></div>`).join('')}<div class=line><span>Livraison</span><span>${fcfa(t.fee)}</span></div><div class="line t"><span>Total</span><span>${fcfa(t.total)}</span></div><p class=mu>📅 ${fd(d.date)} · ${esc(cr?.libelle || '')}<br>📍 ${esc(z.libelle)} – ${esc(d.adresse)}</p></div>
<form id=pf class=card><div class=line><b>Acompte (${t.pct} %) à payer maintenant</b><b>${fcfa(t.deposit)}</b></div><div class=line><span>Solde à la livraison</span><span>${fcfa(t.balance)}</span></div><p><a href="${R}boutique/creneau.html">Modifier l’acompte, le créneau ou l’adresse</a></p>
${field({ k: 'moyen', l: 'Moyen de paiement', t: 'select', opts: Object.keys(C.PAY) })}<p id=num class=mu></p>${field({ k: 'payeur', l: 'Numéro qui envoie l’argent', t: 'tel', req: 1 }, d.tel)}${field({ k: 'ref_tx', l: 'Référence de la transaction', req: 1, ph: 'Ex. MP240101.1234.A12345' })}<button class=btn>Confirmer ma commande</button></form>`;
    const num = () => { $('#num').innerHTML = `Envoyez <b>${fcfa(t.deposit)}</b> au <b>${esc(C.PAY[$('#f-moyen').value])}</b> puis saisissez la référence reçue par SMS. Votre commande est validée après vérification du paiement.`; };
    $('#f-moyen').onchange = num; num();
    $('#pf').onsubmit = async e => {
      e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true;
      try { const r = await db.create({ ...d, client_id: user?.id, items: items(), taux: t.pct, mode: 'web', moyen: f.moyen.value, payeur: f.payeur.value.trim(), ref_tx: f.ref_tx.value.trim() }); cart.clear(); addRef(r.ref, r.tel); location.href = `confirmation.html?ref=${encodeURIComponent(r.ref)}&tel=${encodeURIComponent(r.tel)}`; }
      catch (x) { toast(x.message); b.disabled = false; }
    };
  },
  async confirmation() {
    const ref = qs('ref'), tel = qs('tel'), o = ref && await db.track(ref, tel);
    if (!o) { M().innerHTML = `<div class=card><h1>Commande introuvable</h1><a class=btn href="${R}boutique/suivi.html">Suivre une commande</a></div>`; return; }
    const draw = async () => { const f = await db.track(ref, tel); M().innerHTML = `<div class=card><h1>✅ Commande enregistrée</h1><p>Numéro <b>${esc(f.ref)}</b>. ${f.mode === 'whatsapp' ? 'Envoyez-la maintenant sur WhatsApp pour qu’elle soit traitée.' : 'Nous vérifions votre acompte puis confirmons votre commande.'}</p><div class="ac np"><a class="btn wa" href="${wa(C.WHATSAPP, waText(f))}">Envoyer ma commande sur WhatsApp</a><button class="btn o" type=button id=pr>Imprimer le reçu</button><a class="btn o" href="suivi.html?ref=${encodeURIComponent(f.ref)}&tel=${encodeURIComponent(tel)}">Suivre</a></div></div>` + orderHtml(f); bindOrder(f, tel, draw); $('#pr').onclick = () => print(); };
    draw();
  },
  async suivi() {
    const last = refs()[0] || {};
    M().innerHTML = `<h1>Suivi de commande</h1><form id=sf class="card np">${field({ k: 'ref', l: 'Numéro de commande', req: 1, ph: 'CMD-20260101-1234' }, qs('ref') || last.ref)}${field({ k: 'tel', l: 'Téléphone utilisé', t: 'tel', req: 1 }, qs('tel') || last.tel)}<button class=btn>Suivre</button></form><div id=sr></div>`;
    const go = async () => {
      const f = $('#sf'); let o; try { o = await db.track(f.ref.value, f.tel.value); } catch (x) { return toast(x.message); }
      if (!o) { $('#sr').innerHTML = '<p class="card mu">Aucune commande ne correspond à ce numéro et ce téléphone.</p>'; return; }
      $('#sr').innerHTML = orderHtml(o); bindOrder(o, f.tel.value, go);
    };
    $('#sf').onsubmit = e => { e.preventDefault(); go(); };
    if (qs('ref') && qs('tel')) go();
  },
  async historique({ user }) {
    const map = new Map();
    if (user) (await db.list('commandes', { client_id: user.id })).forEach(o => map.set(o.ref, o));
    await Promise.all(refs().filter(r => !map.has(r.ref)).map(async r => { try { const o = await db.track(r.ref, r.tel); if (o) map.set(o.ref, o); } catch { } }));
    const l = [...map.values()].sort((a, b) => b.cree_le.localeCompare(a.cree_le));
    M().innerHTML = `<h1>Historique de mes commandes</h1>${tbl(['Commande', 'Date', 'Total', 'Statut', ''], l.map(o => [esc(o.ref), fd(o.cree_le), fcfa(o.total), badge(o.statut), `<a class="btn s" href="suivi.html?ref=${encodeURIComponent(o.ref)}&tel=${encodeURIComponent(o.tel)}">Détails</a>`]))}`;
  }
};
