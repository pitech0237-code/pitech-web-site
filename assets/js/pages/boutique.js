// Espace public : accueil (nouveautés, promotions, meilleures ventes, recommandations), catalogue, panier, créneau, acompte (10 à 50 %), commande WhatsApp, suivi.
import { $, R, C, db, cart, esc, fcfa, fd, qs, wa, toast, pcard, stars, OPTS, optTxt, badge, clampPct, pctOptions, intl as pn } from '../core.js';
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

const PAGE = 24;
const NONE = t => `<p class="card mu">${t}</p>`;
const grid = l => `<div class="grid pgrid">${l.map(pcard).join('')}</div>`;
// Slugs d'une catégorie et de ses sous-catégories
const slugsOf = (cats, slug) => { const c = cats.find(x => x.slug === slug); return c ? [c.slug, ...cats.filter(x => x.parent_id === c.id).map(x => x.slug)] : [slug]; };
const catOptions = (cats, sel) => cats.filter(c => !c.parent_id).map(c => `<option value="${esc(c.slug)}"${c.slug === sel ? ' selected' : ''}>${esc(c.nom)}</option>${cats.filter(k => k.parent_id === c.id).map(k => `<option value="${esc(k.slug)}"${k.slug === sel ? ' selected' : ''}>— ${esc(k.nom)}</option>`).join('')}`).join('');
const SORTS = { new: ['cree_le', 0, 'Nouveautés'], ventes: ['ventes', 0, 'Meilleures ventes'], note: ['note_moyenne', 0, 'Mieux notés'], prix_asc: ['prix_actuel', 1, 'Prix croissant'], prix_desc: ['prix_actuel', 0, 'Prix décroissant'] };
// Section chargée seulement quand elle approche de l'écran (économie de données)
const lazy = (id, title, fetch, href) => {
  const box = document.createElement('section'); box.id = id; box.className = 'sec'; M().append(box);
  new IntersectionObserver(async (en, ob) => {
    if (!en[0].isIntersecting) return; ob.disconnect();
    try { const l = await fetch(); if (l.length) box.innerHTML = `<h2>${title}</h2>${grid(l)}${href ? `<p><a class="btn o" href="${R}boutique/${href}">Voir tout</a></p>` : ''}`; } catch { }
    box.style.minHeight = '0';
  }, { rootMargin: '300px' }).observe(box);
};

// Catalogue et recherche : filtres exécutés côté serveur, 24 produits par page, « Voir plus » à la demande
async function listing(title) {
  const [cats, marques] = await Promise.all([db.view('categories', { eq: { actif: true }, order: 'position', asc: true }), db.view('marques', { order: 'nom', asc: true })]);
  const f = { q: qs('q') || '', cat: qs('cat') || '', marque: qs('marque') || '', tri: qs('tri') || 'new', max: +qs('max') || 0, dispo: qs('dispo') === '1' };
  const src = f.tri === 'promo' ? 'v_promotions' : 'v_produits', [order, asc] = SORTS[f.tri] || SORTS.new;
  const query = from => ({ q: f.q, order, asc: !!asc, limit: PAGE, from, lte: f.max, eq: { ...(f.marque && { marque_id: f.marque }), ...(f.dispo && { disponible: true }) }, in: f.cat ? { categorie: slugsOf(cats, f.cat) } : {} });
  M().innerHTML = `<h1>${f.tri === 'promo' ? 'Promotions' : title}</h1><form class="card filters" method=get><label class=fl>Recherche<input name=q value="${esc(f.q)}" placeholder="Ex. sneakers"></label><label class=fl>Catégorie<select name=cat><option value="">Toutes</option>${catOptions(cats, f.cat)}</select></label><label class=fl>Marque<select name=marque><option value="">Toutes</option>${marques.map(m => `<option value="${esc(m.id)}"${m.id === f.marque ? ' selected' : ''}>${esc(m.nom)}</option>`).join('')}</select></label><label class=fl>Trier par<select name=tri>${Object.entries(SORTS).map(([k, s]) => `<option value="${k}"${k === f.tri ? ' selected' : ''}>${s[2]}</option>`).join('')}<option value=promo${f.tri === 'promo' ? ' selected' : ''}>Promotions</option></select></label><label class=fl>Prix max<input name=max type=number min=0 value="${f.max || ''}"></label><label class=fl><input type=checkbox name=dispo value=1${f.dispo ? ' checked' : ''}> En stock seulement</label><button class=btn>Filtrer</button></form><h2 class=sr>Résultats</h2><div id=pl class="grid pgrid"></div><button class="btn o more" id=mr type=button hidden>Voir plus</button>`;
  let from = 0; const box = $('#pl'), more = $('#mr');
  const load = async () => {
    more.disabled = true; const l = await db.view(src, query(from)); from += l.length;
    box.insertAdjacentHTML('beforeend', l.map(pcard).join(''));
    if (!from) box.outerHTML = NONE('Aucun article ne correspond. Essayez une autre catégorie ou un budget plus large.');
    more.hidden = l.length < PAGE; more.disabled = false;
  };
  more.onclick = () => load().catch(x => { toast(x.message); more.disabled = false; });
  await load();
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
  $('#gps').onclick = () => {
    if (!navigator.geolocation) return toast('GPS non supporté par ce navigateur');
    const ok = p => { pos = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }; $('#gs').textContent = 'Position enregistrée ✔'; };
    const ko = e => toast(e.code === 1 ? 'Position refusée : autorisez la localisation' : e.code === 3 ? 'GPS trop lent, réessayez dehors' : 'Position introuvable, activez la localisation');
    $('#gs').textContent = 'Recherche de la position…';
    // GPS précis d'abord ; s'il échoue, position approchée par le réseau
    navigator.geolocation.getCurrentPosition(ok, e => e.code === 1 ? ko(e) : navigator.geolocation.getCurrentPosition(ok, x => { $('#gs').textContent = ''; ko(x); }, { timeout: 30000, maximumAge: 600000 }), { enableHighAccuracy: true, timeout: 12000 });
  };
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
const contact = async id => id ? await db.rpc('contact_vendeur', { p_vendeur: id }).catch(() => null) : null;
const items = () => cart.sel().map(x => ({ id: x.id, variante_id: x.variante_id, qte: x.qte, options: x.options, note: x.note }));

export const pages = {
  async accueil({ user }) {
    const [cats, nouv] = await Promise.all([db.view('categories', { eq: { actif: true }, order: 'position', asc: true }), db.view('v_nouveautes', { limit: 8 })]);
    M().innerHTML = `<section class=hero><h1>Achetez malin, livré chez vous</h1><p>Acompte de ${C.DEPOSIT.MIN} à ${C.DEPOSIT.MAX} % à la commande, le solde à la livraison. Choisissez votre créneau.</p><form action="${R}boutique/recherche.html"><input name=q placeholder="Rechercher un article" aria-label="Recherche"><button class=btn>Chercher</button></form></section><div class=trust>${[['M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z', 'Créneau garanti'], ['M3 6h18v12H3zM3 10h18', `Acompte ${C.DEPOSIT.MIN}–${C.DEPOSIT.MAX} %`], ['M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6', 'Solde à la porte']].map(([d, t]) => `<p><svg viewBox="0 0 24 24" aria-hidden=true><path d="${d}"/></svg>${t}</p>`).join('')}</div><div class=chips><a class="chip on" href="${R}boutique/catalogue.html">Tous</a>${cats.filter(x => !x.parent_id).map(x => `<a class=chip href="${R}boutique/catalogue.html?cat=${encodeURIComponent(x.slug)}">${esc(x.nom)}</a>`).join('')}</div><div class=sh><h2>Nouveautés</h2><a href="${R}boutique/catalogue.html">Tout voir</a></div>${nouv.length ? grid(nouv) : NONE('Aucun produit pour le moment.')}<p><a class=btn href="${R}boutique/catalogue.html">Tout le catalogue</a></p>`;
    lazy('s-pr', 'Promotions', () => db.view('v_promotions', { limit: 8 }), 'catalogue.html?tri=promo');
    lazy('s-mv', 'Meilleures ventes', () => db.view('v_meilleures_ventes', { limit: 8 }), 'catalogue.html?tri=ventes');
    lazy('s-rc', 'Recommandé pour vous', () => db.recos(8));
    if (user) lazy('s-hv', 'Vus récemment', async () => {
      const h = await db.view('historique_vues', { order: 'vu_le', limit: 8 }); if (!h.length) return [];
      const ids = h.map(x => x.produit_id), l = await db.view('v_produits', { in: { id: ids } });
      return ids.map(i => l.find(p => p.id === i)).filter(Boolean);
    });
  },
  catalogue: () => listing('Catalogue'),
  recherche: () => listing('Recherche'),
  async categories() {
    const c = await db.view('categories', { eq: { actif: true }, order: 'position', asc: true });
    const link = x => `<a href="${R}boutique/catalogue.html?cat=${encodeURIComponent(x.slug)}">${esc(x.nom)}</a>`;
    M().innerHTML = `<h1>Catégories</h1><div class=grid>${c.filter(x => !x.parent_id).map(x => `<div class="card ch"><b>${link(x)}</b><br>${c.filter(k => k.parent_id === x.id).map(k => `<small>${link(k)}</small>`).join(' · ')}</div>`).join('') || NONE('Aucune catégorie.')}</div>`;
  },
  async produit({ user }) {
    const id = qs('id'), [p, avis] = await Promise.all([id ? db.detail(id) : null, id ? db.avis(id).catch(() => []) : []]);
    if (!p) { M().innerHTML = `<div class=card><h1>Produit introuvable</h1><a class=btn href="${R}boutique/catalogue.html">Catalogue</a></div>`; return; }
    if (user) db.seen(p.id);
    const imgs = p.images.length ? p.images : [{ url: p.image || R + 'assets/images/produit.svg', alt: p.titre }];
    const vs = p.variantes, colors = [...new Set(vs.map(v => v.couleur).filter(Boolean))], sizes = [...new Set(vs.map(v => v.taille).filter(Boolean))];
    const opts = vs.length ? [] : OPTS[p.categorie] || [];
    const fav = user ? (await db.list('favoris', { user_id: user.id, produit_id: p.id }))[0] : null;
    const sel = (k, l, vals) => `<fieldset class=opt><legend>${l}</legend><div>${vals.map(v => `<label><input type=radio name="${k}" value="${esc(v)}" required><span>${esc(v)}</span></label>`).join('')}</div></fieldset>`;
    const rate = user?.role === 'client' ? `<form id=rf class=card><h3>Votre avis</h3><label class=fl>Note<select name=note>${[5, 4, 3, 2, 1].map(n => `<option value=${n}>${stars(n)} (${n}/5)</option>`).join('')}</select></label><label class=fl>Commentaire<textarea name=c maxlength=1000 rows=3></textarea></label><button class="btn s">Publier mon avis</button></form>` : `<p class=mu>Connectez-vous avec un compte client pour donner votre avis après livraison.</p>`;
    M().innerHTML = `<div class=pd><div class=gal><div class=vg tabindex=0 role=region aria-label="Photos du produit : faites défiler">${imgs.map((i, n) => `<img crossorigin=anonymous src="${esc(i.url)}" alt="${esc(i.alt || p.titre)} – photo ${n + 1}" width=600 height=600 ${n ? 'loading=lazy' : 'fetchpriority=high'} decoding=async>`).join('')}</div>${imgs.length > 1 ? `<p class=mu><small>↔ ${imgs.length} photos : faites glisser</small></p>` : ''}</div>
<div class=card><small class=mu>${esc([p.marque, p.boutique].filter(Boolean).join(' · '))}</small><h1>${esc(p.titre)}</h1><p class=pp><span id=px>${fcfa(p.prix_actuel)}</span> ${p.ancien_prix ? `<s>${fcfa(p.ancien_prix)}</s>` : ''}</p>
<p><small class=mu>${p.nb_avis ? `<span aria-label="Note ${p.note_moyenne} sur 5">★ ${p.note_moyenne} (${p.nb_avis} avis)</span> · ` : ''}${p.ventes ? `${p.ventes} vendu${p.ventes > 1 ? 's' : ''} · ` : ''}${p.disponible ? 'En stock' + (p.stock <= 5 ? ` : plus que ${p.stock}` : '') : 'Rupture de stock'}${p.lieu ? ' · 📍 ' + esc(p.lieu) : ''}</small></p>
<p>${esc(p.description || '')}</p>${p.poids_g || p.dimensions ? `<p class=mu><small>${p.poids_g ? 'Poids : ' + p.poids_g + ' g' : ''}${p.poids_g && p.dimensions ? ' · ' : ''}${p.dimensions ? 'Dimensions : ' + esc(p.dimensions) : ''}</small></p>` : ''}
<form id=pf>${colors.length ? sel('couleur', 'Couleur', colors) : ''}${sizes.length ? sel('taille', 'Taille', sizes) : ''}${opts.map(([k, l, vals, req]) => `<label class=fl>${l}<select name="${k}"${req ? ' required' : ''}><option value="">${req ? 'Choisir…' : 'Aucune préférence'}</option>${vals.map(v => `<option>${v}</option>`).join('')}</select></label>`).join('')}<p id=vm class=mu aria-live=polite></p><label class=fl>Quantité<input type=number name=q value=1 min=1 max=${Math.max(1, Math.min(p.stock, 99))}></label><div class=ac><button class=btn id=ab${p.disponible ? '' : ' disabled'}>Ajouter au panier</button><a class="btn o" id=fv href="${user ? '#' : R + 'connexion.html?role=client'}">${fav ? '♥ Retirer des favoris' : '♡ Favori'}</a><a class="btn wa" href="${wa(C.WHATSAPP, `Bonjour, je suis intéressé par : ${p.titre} (${fcfa(p.prix_actuel)})`)}">Question sur WhatsApp</a></div></form></div></div>
<h2>Avis</h2>${avis.map(a => `<div class=card><b>${esc(a.auteur)}</b> <span aria-label="${a.note} sur 5">${stars(a.note)}</span> <small class=mu>${fd(a.cree_le)}</small>${a.commentaire ? `<p>${esc(a.commentaire)}</p>` : ''}</div>`).join('') || '<p class=mu>Aucun avis pour le moment.</p>'}${rate}`;
    const img = p.image && /^https?:/.test(p.image) ? p.image : imgs[0].url && /^https?:/.test(imgs[0].url) ? imgs[0].url : '';
    seo({ title: `${p.titre} – Pi-Shop`, desc: `${p.titre} à ${fcfa(p.prix_actuel)} sur Pi-Shop${p.lieu ? ' · ' + p.lieu : ''}. Livraison sur créneau, acompte de ${C.DEPOSIT.MIN} à ${C.DEPOSIT.MAX} %.`, image: img, data: { '@context': 'https://schema.org', '@type': 'Product', name: p.titre, description: p.description || p.titre, ...(img ? { image: img } : {}), ...(p.marque ? { brand: { '@type': 'Brand', name: p.marque } } : {}), ...(p.nb_avis ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.note_moyenne, reviewCount: p.nb_avis } } : {}), offers: { '@type': 'Offer', priceCurrency: 'XAF', price: p.prix_actuel, availability: p.disponible ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } } });
    const f = $('#pf'), cur = () => vs.find(v => (v.couleur || '') === (f.couleur?.value || '') && (v.taille || '') === (f.taille?.value || ''));
    // Variante choisie : prix, disponibilité et quantité maximale mis à jour
    const sync = () => {
      if (!vs.length) return; const v = cur(), ok = !!v?.stock;
      $('#px').textContent = fcfa(p.prix_actuel + (v?.supplement || 0)); $('#ab').disabled = !ok;
      $('#vm').textContent = v ? (ok ? `${v.stock} disponible${v.stock > 1 ? 's' : ''}` : 'Cette variante est en rupture de stock') : (f.couleur?.value || f.taille?.value ? 'Combinaison indisponible' : '');
      f.q.max = Math.max(1, Math.min(v?.stock || 1, 99));
    };
    f.onchange = sync; sync();
    f.onsubmit = e => {
      e.preventDefault(); if (!p.disponible) return toast('Article en rupture de stock');
      const v = vs.length ? cur() : null; if (vs.length && !v?.stock) return toast('Choisissez une variante disponible');
      const o = vs.length ? { ...(v.couleur && { couleur: v.couleur }), ...(v.taille && { taille: v.taille }) } : {}; opts.forEach(([k]) => { if (f[k].value) o[k] = f[k].value; });
      cart.add(p, o, Math.min(+f.q.value || 1, v?.stock || p.stock), v); toast('Ajouté au panier ✔');
    };
    if (user) $('#fv').onclick = async e => { e.preventDefault(); const c = (await db.list('favoris', { user_id: user.id, produit_id: p.id }))[0]; c ? await db.del('favoris', c.id) : await db.add('favoris', { user_id: user.id, produit_id: p.id }); pages.produit({ user }); };
    const rf = $('#rf'); if (rf) rf.onsubmit = async e => {
      e.preventDefault();
      try { await db.rate({ produit_id: p.id, user_id: user.id, note: +rf.note.value, commentaire: rf.c.value.trim() || null }); toast('Merci pour votre avis ✔'); pages.produit({ user }); }
      catch (x) { toast(/row-level|policy/i.test(x.message) ? 'Vous pourrez noter ce produit après la livraison de votre commande.' : x.message); }
    };
  },
  async panier() {
    if (!cart.get().length) return empty();
    const zones = await db.list('zones', { actif: true });
    const draw = () => {
      const zid = localStorage.pishop_zone || zones[0]?.id, z = zones.find(x => x.id === zid) || zones[0], t = cart.totals(z?.frais || 0), l = cart.get(), shops = [...new Set(l.map(x => String(x.vendeur_id)))];
      if (!l.length) return empty();
      M().innerHTML = `<h1>Panier</h1><div class=card>${l.map(x => `<div class=line><div><b>${esc(x.titre)}</b><br><small class=mu>${esc(optTxt(x.options))}</small><br><input data-n="${esc(x.k)}" value="${esc(x.note)}" placeholder="Note pour le vendeur (optionnel)" aria-label="Note"></div><div style="text-align:right"><input type=number data-q="${esc(x.k)}" value=${x.qte} min=1 max=99 style="width:4.5rem" aria-label="Quantité"><br>${fcfa(x.prix * x.qte)}<br><button class="btn s o" data-d="${esc(x.k)}">Retirer</button></div></div>`).join('')}</div>
${shops.length > 1 ? `<div class=card><label class=fl>Une commande par boutique. Commander d’abord :<select id=bq>${shops.map((s, i) => `<option value="${esc(s)}"${s === cart.shop() ? ' selected' : ''}>Boutique ${i + 1} : ${esc(l.filter(x => String(x.vendeur_id) === s).map(x => x.titre).join(', '))}</option>`).join('')}</select></label><p class=mu>Les autres articles restent dans le panier.</p></div>` : ''}<div class=card><label class=fl>Zone de livraison<select id=zn>${zones.map(x => `<option value="${esc(x.id)}"${x.id === z?.id ? ' selected' : ''}>${esc(x.libelle)} (${fcfa(x.frais)})</option>`).join('')}</select></label>
<div class=line><span>Sous-total</span><span>${fcfa(t.sub)}</span></div><div class=line><span>Livraison</span><span>${fcfa(t.fee)}</span></div><div class="line t"><span>Total</span><span>${fcfa(t.total)}</span></div>
<div class=line><span>Acompte à la commande (${C.DEPOSIT.MIN} % à ${C.DEPOSIT.MAX} %, au choix à l’étape suivante)</span><b>${fcfa(Math.ceil(t.total * C.DEPOSIT.MIN / 100))} à ${fcfa(Math.ceil(t.total * C.DEPOSIT.MAX / 100))}</b></div><div class=line><span>Le solde est payé à la livraison</span><span></span></div>
<div class=ac><a class=btn href="${R}boutique/creneau.html">Choisir mon créneau et payer</a><a class="btn wa" href="${R}boutique/commande-whatsapp.html">Commander via WhatsApp</a><a class="btn o" href="${R}boutique/catalogue.html">Continuer mes achats</a></div></div>`;
      if ($('#bq')) $('#bq').onchange = e => { localStorage.pishop_vendeur = e.target.value; draw(); };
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
    cart.done(); addRef(r.ref, r.tel); location.href = `confirmation.html?ref=${encodeURIComponent(r.ref)}&tel=${encodeURIComponent(r.tel)}&wa=1`;
  }),
  async paiement({ user }) {
    const d = draft(); if (!cart.get().length || !d.creneau_id) { location.replace('creneau.html'); return; }
    const zones = await db.list('zones'), z = zones.find(x => x.id === d.zone); if (!z) { location.replace('creneau.html'); return; }
    const t = cart.totals(z.frais, d.taux), cr = (await db.list('creneaux')).find(x => x.id === d.creneau_id);
    const shop = await contact(cart.sel()[0]?.vendeur_id), moyens = Object.entries({ 'MTN MoMo': shop?.momo, 'Orange Money': shop?.orange }).filter(([, n]) => n), nums = Object.fromEntries(moyens);
    if (!moyens.length) { M().innerHTML = `<div class=card><h1>Paiement indisponible</h1><p>Cette boutique n’a pas encore renseigné son numéro de paiement.</p><a class=btn href="${R}boutique/commande-whatsapp.html">Commander via WhatsApp</a></div>`; return; }
    M().innerHTML = `<h1>Paiement de l’acompte</h1><div class=card><h3>Récapitulatif</h3>${cart.sel().map(x => `<div class=line><span>${x.qte}× ${esc(x.titre)} <small class=mu>${esc(optTxt(x.options))}</small></span><span>${fcfa(x.prix * x.qte)}</span></div>`).join('')}<div class=line><span>Livraison</span><span>${fcfa(t.fee)}</span></div><div class="line t"><span>Total</span><span>${fcfa(t.total)}</span></div><p class=mu>📅 ${fd(d.date)} · ${esc(cr?.libelle || '')}<br>📍 ${esc(z.libelle)} – ${esc(d.adresse)}</p></div>
<form id=pf class=card><div class=line><b>Acompte (${t.pct} %) à payer maintenant</b><b>${fcfa(t.deposit)}</b></div><div class=line><span>Solde à la livraison</span><span>${fcfa(t.balance)}</span></div><p><a href="${R}boutique/creneau.html">Modifier l’acompte, le créneau ou l’adresse</a></p>
${field({ k: 'moyen', l: 'Moyen de paiement', t: 'select', opts: moyens.map(([k]) => k) })}<p id=num class=mu></p>${field({ k: 'payeur', l: 'Numéro qui envoie l’argent', t: 'tel', req: 1 }, d.tel)}${field({ k: 'ref_tx', l: 'Référence de la transaction', req: 1, ph: 'Ex. MP240101.1234.A12345' })}<button class=btn>Confirmer ma commande</button></form>`;
    const num = () => { $('#num').innerHTML = `Envoyez <b>${fcfa(t.deposit)}</b> au <b>${esc(nums[$('#f-moyen').value])}</b> (${esc(shop.boutique)}) puis saisissez la référence reçue par SMS. Votre commande est validée après vérification du paiement.`; };
    $('#f-moyen').onchange = num; num();
    $('#pf').onsubmit = async e => {
      e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true;
      try { const r = await db.create({ ...d, client_id: user?.id, items: items(), taux: t.pct, mode: 'web', moyen: f.moyen.value, payeur: f.payeur.value.trim(), ref_tx: f.ref_tx.value.trim() }); cart.done(); addRef(r.ref, r.tel); location.href = `confirmation.html?ref=${encodeURIComponent(r.ref)}&tel=${encodeURIComponent(r.tel)}`; }
      catch (x) { toast(x.message); b.disabled = false; }
    };
  },
  async confirmation() {
    const ref = qs('ref'), tel = qs('tel'), o = ref && await db.track(ref, tel);
    if (!o) { M().innerHTML = `<div class=card><h1>Commande introuvable</h1><a class=btn href="${R}boutique/suivi.html">Suivre une commande</a></div>`; return; }
    const shop = await contact(o.lignes?.[0]?.vendeur_id), msg = f => (shop?.message ? shop.message + '\n\n' : '') + waText(f);
    const draw = async () => { const f = await db.track(ref, tel); M().innerHTML = `<div class=card><h1>✅ Commande enregistrée</h1><p>Numéro <b>${esc(f.ref)}</b>. ${f.mode === 'whatsapp' ? 'Envoyez-la maintenant sur WhatsApp pour qu’elle soit traitée.' : 'La boutique vérifie votre acompte puis confirme votre commande.'}</p><div class="ac np"><a class="btn wa" href="${wa(shop?.whatsapp || C.WHATSAPP, msg(f))}">Envoyer ma commande sur WhatsApp</a><button class="btn o" type=button id=pr>Imprimer le reçu</button><a class="btn o" href="suivi.html?ref=${encodeURIComponent(f.ref)}&tel=${encodeURIComponent(tel)}">Suivre</a></div></div>` + orderHtml(f); bindOrder(f, tel, draw); $('#pr').onclick = () => print(); };
    draw();
  },
  facture: () => import('../modules/facture.js').then(m => m.facturePage()),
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
