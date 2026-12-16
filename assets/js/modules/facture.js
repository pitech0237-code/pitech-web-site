// Facture imprimable d'une commande, avec QR code vers le suivi. Page commune au client, à l'administrateur et à la boutique.
import { $, R, C, db, esc, fcfa, fd, qs, optTxt } from '../core.js';
import { qrSvg } from './qr.js';

const payLabel = (p, o) => p.type === 'acompte' ? `Acompte${o.taux_acompte ? ` (${o.taux_acompte} %)` : ''}` : 'Solde à la livraison';

/** HTML de la facture d'une commande (objet retourné par db.track). */
export function factureHtml(o) {
  const url = new URL(`${R}boutique/suivi.html?ref=${encodeURIComponent(o.ref)}`, location.href).href;
  const paye = o.paiements.filter(p => p.statut === 'paye').reduce((s, p) => s + p.montant, 0);
  return `<article class="card inv"><header class=bar><div><h1>Facture</h1><b>${esc(C.LEGAL.nom)}</b><br>${esc(C.LEGAL.adresse)}<br>RCCM : ${esc(C.LEGAL.rccm)} · ${esc(C.LEGAL.email)}</div><figure class=qr>${qrSvg(url, 'QR code de suivi de la commande')}<figcaption><small>Scannez pour suivre la commande</small></figcaption></figure></header>
<p>Facture n° <b>${esc(o.ref)}</b> · Date : ${fd(o.cree_le)}<br>Facturé à : ${esc(o.nom)} (${esc(o.tel)})<br>Livraison : ${esc(o.zone)} – ${esc(o.adresse)}<br>Créneau : ${fd(o.date_creneau)} ${esc(o.creneau?.libelle || '')}</p>
<div class=tw><table class=tb><thead><tr><th>Article</th><th>Qté</th><th>Prix unitaire</th><th>Total</th></tr></thead><tbody>${o.lignes.map(l => `<tr><td>${esc(l.titre)}${optTxt(l.options) ? `<br><small>${esc(optTxt(l.options))}</small>` : ''}</td><td>${l.qte}</td><td>${fcfa(l.prix)}</td><td>${fcfa(l.prix * l.qte)}</td></tr>`).join('')}</tbody></table></div>
<div class="line"><span>Sous-total</span><span>${fcfa(o.sous_total)}</span></div><div class="line"><span>Livraison</span><span>${fcfa(o.livraison)}</span></div><div class="line t"><span>Total</span><b>${fcfa(o.total)}</b></div>
${o.paiements.map(p => `<div class="line"><span>${payLabel(p, o)} – ${p.statut === 'paye' ? 'payé' : 'à payer'}</span><span>${fcfa(p.montant)}</span></div>`).join('')}
<div class="line t"><span>Reste à payer</span><b>${fcfa(Math.max(0, o.total - paye))}</b></div>
<div class="ac np"><button class=btn type=button id=pr>Imprimer / enregistrer en PDF</button><button class="btn o" type=button id=bk>← Retour</button></div></article>`;
}

/** Page « facture » : charge la commande à partir de ?ref=…&tel=… et l'affiche. */
export async function facturePage() {
  let o = null; try { o = qs('ref') && qs('tel') ? await db.track(qs('ref'), qs('tel')) : null; } catch { }
  if (!o || o.statut === 'annulee') { $('#main').innerHTML = '<div class=card>Facture indisponible pour cette commande. <button class="btn o" type=button id=bk>← Retour</button></div>'; }
  else { $('#main').innerHTML = factureHtml(o); const pr = $('#pr'); if (pr) pr.onclick = () => print(); }
  $('#bk').onclick = () => history.back();
}
