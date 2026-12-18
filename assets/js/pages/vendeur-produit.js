// Formulaire produit vendeur (chargé à la demande) : informations, prix, photos multiples en WebP, variantes couleur / taille.
import { $, $$, db, esc, toast } from '../core.js';
import { field, readForm } from '../ui.js';
import { upload, unlink } from '../db.js';

const MAX_PHOTOS = 6;
const M = () => $('#main');
const uid = () => crypto.randomUUID();

// Boutiques du vendeur ; la première est créée automatiquement avec le nom donné à l'inscription
async function boutiquesOf(user) {
  const l = await db.list('boutiques', { vendeur_id: user.id });
  if (l.length) return l;
  const v = await db.get('vendeurs', user.id), b = { id: uid(), vendeur_id: user.id, nom: v?.boutique || 'Ma boutique' };
  await db.add('boutiques', b); return [b];
}
const catOpts = cats => [['', 'Aucune'], ...cats.filter(c => !c.parent_id).flatMap(c => [[c.slug, c.nom], ...cats.filter(k => k.parent_id === c.id).map(k => [k.slug, '— ' + k.nom])])];

/* ---------- Photos ---------- */
const photoHtml = (list) => list.map((p, i) => `<figure class=ph><img src="${esc(p.url)}" alt="Photo ${i + 1}" width=96 height=96 loading=lazy><figcaption>${i ? `<button type=button class="btn s o" data-first="${i}">Principale</button>` : '<small>Principale</small>'} <button type=button class="btn s o" data-rm="${i}" aria-label="Retirer la photo ${i + 1}">✕</button></figcaption></figure>`).join('');

/* ---------- Variantes ---------- */
const rowHtml = r => `<tr data-id="${esc(r.id || '')}"><td><input name=couleur value="${esc(r.couleur || '')}" aria-label="Couleur" maxlength=30></td><td><input name=taille value="${esc(r.taille || '')}" aria-label="Taille" maxlength=30></td><td><input name=supplement type=number min=0 step=1 value="${r.supplement || 0}" aria-label="Supplément de prix" style="width:6rem"></td><td><input name=stock type=number min=0 step=1 value="${r.stock || 0}" aria-label="Stock" style="width:5rem"></td><td><button type=button class="btn s o" data-del aria-label="Retirer la variante">✕</button></td></tr>`;
const readRows = () => $$('#vr tr').map(tr => ({ id: tr.dataset.id || null, couleur: tr.querySelector('[name=couleur]').value.trim(), taille: tr.querySelector('[name=taille]').value.trim(), supplement: Math.max(0, Math.round(+tr.querySelector('[name=supplement]').value) || 0), stock: Math.max(0, Math.round(+tr.querySelector('[name=stock]').value) || 0) }));

// Vérifie les variantes saisies ; retourne un message d'erreur ou ''
const checkRows = rows => {
  const seen = new Set();
  for (const r of rows) {
    if (!r.couleur && !r.taille) return 'Chaque variante doit avoir une couleur ou une taille';
    const k = `${r.couleur.toLowerCase()}|${r.taille.toLowerCase()}`;
    if (seen.has(k)) return `Variante en double : ${[r.couleur, r.taille].filter(Boolean).join(' ')}`;
    seen.add(k);
  }
  return '';
};

/* ---------- Listes à cocher ---------- */
const COULEURS = ['Noir', 'Blanc', 'Gris', 'Beige', 'Marron', 'Bleu', 'Vert', 'Jaune', 'Rouge', 'Rose'];
const TAILLES = { vetement: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], chaussure: ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'] };
const union = (a, b) => [...new Set([...a, ...b.filter(Boolean)])];
const boxes = (name, list, on) => list.map(x => `<label style="display:inline-flex;gap:.3rem;align-items:center;margin:.3rem .8rem .3rem 0"><input type=checkbox name="${name}" value="${esc(x)}"${on.includes(x) ? ' checked' : ''}>${esc(x)}</label>`).join('');
const checked = name => $$(`input[name="${name}"]:checked`).map(i => i.value);
const key = r => `${r.couleur.toLowerCase()}|${r.taille.toLowerCase()}`;
// Lignes de stock correspondant aux cases cochées : les saisies existantes sont conservées, comme les variantes ajoutées à la main
function combine(rows, colors, sizes, knownColors, knownSizes) {
  const old = new Map(rows.map(r => [key(r), r])), out = [];
  if (colors.length || sizes.length) for (const couleur of colors.length ? colors : ['']) for (const taille of sizes.length ? sizes : ['']) {
    const r = { couleur, taille }; out.push(old.get(key(r)) || { ...r, stock: 1, supplement: 0 });
  }
  return [...out, ...rows.filter(r => (r.couleur && !knownColors.includes(r.couleur)) || (r.taille && !knownSizes.includes(r.taille)))];
}

/* ---------- Enregistrement ---------- */
async function saveImages(pid, photos, alt, before) {
  const keep = new Set(photos.map(p => p.id).filter(Boolean)), gone = before.filter(i => !keep.has(i.id));
  await db.delMany('produit_images', gone.map(i => i.id));
  await db.upsert('produit_images', photos.map((p, n) => ({ id: p.id || uid(), produit_id: pid, url: p.url, vignette: p.vignette || null, alt, position: n })));
  for (const i of gone) await unlink(i.url, i.vignette).catch(() => { });
}
async function saveVariants(pid, rows, before) {
  const keep = new Set(rows.map(r => r.id).filter(Boolean));
  await db.delMany('variantes', before.filter(v => !keep.has(v.id)).map(v => v.id));
  await db.upsert('variantes', rows.map(r => ({ id: r.id || uid(), produit_id: pid, couleur: r.couleur || null, taille: r.taille || null, supplement: r.supplement, stock: r.stock })));
}

export async function productForm(user, id) {
  const [cats, marques, boutiques, p, imgs, vars] = await Promise.all([
    db.view('categories', { eq: { actif: true }, order: 'position', asc: true }), db.view('marques', { order: 'nom', asc: true }), boutiquesOf(user),
    id ? db.get('produits', id) : null,
    id ? db.view('produit_images', { eq: { produit_id: id }, order: 'position', asc: true }) : [],
    id ? db.view('variantes', { eq: { produit_id: id }, order: 'cree_le', asc: true }) : []]);
  if (id && (!p || p.vendeur_id !== user.id)) { M().innerHTML = '<div class=card>Produit introuvable. <a href="produits.html">Mes produits</a></div>'; return; }
  const F = [{ k: 'titre', l: 'Titre', req: 1 }, { k: 'categorie', l: 'Catégorie ou sous-catégorie', t: 'select', opts: catOpts(cats) },
    ...(marques.length ? [{ k: 'marque_id', l: 'Marque', t: 'select', opts: [['', 'Aucune'], ...marques.map(m => [m.id, m.nom])] }] : []),
    { k: 'boutique_id', l: 'Boutique', t: 'select', opts: boutiques.map(b => [b.id, b.nom]) },
    { k: 'description', l: 'Description complète', t: 'textarea' }, { k: 'prix', l: 'Prix (FCFA)', t: 'number', req: 1 }, { k: 'prix_promo', l: 'Prix promo (optionnel, inférieur au prix)', t: 'number' },
    { k: 'stock', l: 'Stock', t: 'number', req: 1, d: 0 }, { k: 'lieu', l: 'Quartier / lieu', req: 1 },
    { k: 'poids_g', l: 'Poids en grammes (optionnel)', t: 'number' }, { k: 'dimensions', l: 'Dimensions (ex. 30 x 20 x 10 cm)' },
    { k: 'actif', l: 'Visible dans la boutique', t: 'checkbox', d: true }];
  let photos = imgs.map(i => ({ id: i.id, url: i.url, vignette: i.vignette }));
  if (!photos.length && p?.image) photos = [{ url: p.image }];
  M().innerHTML = `<h1>${id ? 'Modifier' : 'Ajouter'} un produit</h1><form id=pf class=card>${F.map(f => field(f, p?.[f.k] ?? (f.k === 'boutique_id' ? boutiques[0].id : undefined))).join('')}
<h2>Photos <small class=mu>(${MAX_PHOTOS} maximum, réduites et converties en WebP)</small></h2><div class=phs id=ph></div><label class="btn s o">+ Photo<input type=file id=im accept="image/*" multiple hidden></label>
<h2>Variantes <small class=mu>(couleur / taille)</small></h2><p class=mu>Cochez les couleurs et les tailles disponibles, puis indiquez le stock de chaque ligne. Le stock total est la somme des lignes.</p>
<fieldset><legend>Couleurs</legend><div id=cks></div></fieldset>
<label class=fl>Type de tailles<select id=tt><option value="">Aucune</option><option value=vetement>Vêtement</option><option value=chaussure>Chaussure</option></select></label><fieldset id=tkf><legend>Tailles en stock</legend><div id=tks></div></fieldset>
<div class=tw><table class=tb id=vt><thead><tr><th>Couleur</th><th>Taille</th><th>Supplément (FCFA)</th><th>Stock</th><th></th></tr></thead><tbody id=vr>${vars.map(rowHtml).join('')}</tbody></table></div><button type=button class="btn o s" id=av>+ Ajouter une variante</button>
<p><button class=btn id=sv>Enregistrer</button> <a class="btn o" href="produits.html">Annuler</a></p></form>`;
  const drawPhotos = () => { $('#ph').innerHTML = photoHtml(photos); };
  // Le champ « Stock » n'a plus de sens dès qu'il y a des variantes
  const toggleStock = () => { const has = $$('#vr tr').length > 0; $('#f-stock').closest('label').hidden = has; $('#f-stock').required = !has; $('#vt').hidden = !has; };
  drawPhotos(); toggleStock();
  // Listes à cocher : le type de tailles est proposé d'après la catégorie
  const sizeType = slug => { let c = cats.find(x => x.slug === slug); if (c?.parent_id) c = cats.find(x => x.id === c.parent_id) || c; return c?.slug === 'mode' ? 'vetement' : c?.slug === 'chaussures' ? 'chaussure' : ''; };
  const colorList = union(COULEURS, vars.map(x => x.couleur));
  const sizeList = () => TAILLES[$('#tt').value] || [];
  const drawSizes = () => { const on = readRows().map(r => r.taille); $('#tks').innerHTML = boxes('tk', sizeList(), on); $('#tkf').hidden = !sizeList().length; };
  $('#cks').innerHTML = boxes('ck', colorList, vars.map(x => x.couleur));
  const first = vars.find(x => x.taille)?.taille;
  $('#tt').value = first ? (TAILLES.chaussure.includes(first) ? 'chaussure' : 'vetement') : sizeType(p?.categorie);
  drawSizes();
  $('#tt').onchange = () => { drawSizes(); apply(); };
  $('[name=categorie]').addEventListener('change', e => { if (!readRows().some(r => r.taille)) { $('#tt').value = sizeType(e.target.value); drawSizes(); } });
  const apply = () => {
    const rows = combine(readRows(), checked('ck'), checked('tk'), colorList, [...TAILLES.vetement, ...TAILLES.chaussure]);
    $('#vr').innerHTML = rows.map(rowHtml).join(''); toggleStock();
  };
  $('#cks').onchange = apply; $('#tks').onchange = apply;
  $('#av').onclick = () => { $('#vr').insertAdjacentHTML('beforeend', rowHtml({})); toggleStock(); $('#vr tr:last-child input').focus(); };
  $('#vr').onclick = e => { const b = e.target.closest('[data-del]'); if (b) { b.closest('tr').remove(); toggleStock(); } };
  $('#ph').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rm) { const [r] = photos.splice(+b.dataset.rm, 1); if (!r.id) unlink(r.url, r.vignette).catch(() => { }); } else if (b.dataset.first) photos.unshift(...photos.splice(+b.dataset.first, 1));
    drawPhotos();
  };
  $('#im').onchange = async e => {
    const files = [...e.target.files].slice(0, MAX_PHOTOS - photos.length); e.target.value = '';
    if (!files.length) return toast(`${MAX_PHOTOS} photos au maximum`);
    $('#sv').disabled = true;
    try { for (const f of files) { photos.push(await upload(f)); drawPhotos(); } } catch (x) { toast(x.message); }
    $('#sv').disabled = false;
  };
  $('#pf').onsubmit = async e => {
    e.preventDefault(); const v = readForm(e.target, F), rows = readRows();
    if (v.prix <= 0) return toast('Indiquez un prix supérieur à 0');
    if (v.prix_promo && v.prix_promo >= v.prix) return toast('Le prix promo doit être inférieur au prix');
    const bad = checkRows(rows); if (bad) return toast(bad);
    const pid = id || uid(), payload = { ...v, prix_promo: v.prix_promo || null, categorie: v.categorie || null, marque_id: v.marque_id || null, dimensions: v.dimensions || null, image: photos[0]?.url || null, vignette: photos[0]?.vignette || null };
    if (rows.length) delete payload.stock;   // le stock vient des variantes
    $('#sv').disabled = true;
    try {
      id ? await db.set('produits', id, payload) : await db.add('produits', { ...payload, id: pid, vendeur_id: user.id });
      await saveImages(pid, photos, v.titre, imgs); await saveVariants(pid, rows, vars);
      toast('Produit enregistré ✔'); setTimeout(() => location.href = 'produits.html', 600);
    } catch (x) { toast(/duplicate|unique/i.test(x.message) ? 'Une variante existe en double' : x.message); $('#sv').disabled = false; }
  };
}
