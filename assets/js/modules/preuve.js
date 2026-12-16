// Preuve de paiement : le client joint une capture ou un PDF de son transfert (stockage privé), l'administrateur la vérifie.
import { $, db, toast } from '../core.js';
import { uploadProof } from '../db.js';

/** Ouvre le formulaire d'envoi de preuve pour un paiement ; done() est appelée après l'envoi. */
export function proofDialog(paiementId, done) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form class=fm><h2>Preuve de paiement</h2><p class=mu>Joignez la capture d’écran ou le PDF de votre transfert (2 Mo maximum).</p>
<label class=fl>Capture ou PDF<input type=file name=f accept="image/*,application/pdf" required></label>
<label class=fl>Référence de la transaction<input name=ref maxlength=60 autocomplete=off></label><label class=fl>Nom ou numéro de l’expéditeur<input name=payeur maxlength=80 autocomplete=off></label>
<div class=ac><button class=btn id=ok>Envoyer</button><button type=button class="btn o" id=x>Annuler</button></div></form>`;
  document.body.append(d); d.showModal(); d.onclose = () => d.remove(); $('#x', d).onclick = () => d.close();
  $('form', d).onsubmit = async e => {
    e.preventDefault(); const f = e.target; $('#ok', d).disabled = true;
    try {
      const path = await uploadProof(f.f.files[0]);
      await db.rpc('joindre_preuve', { p_paiement: paiementId, p_chemin: path, p_ref_tx: f.ref.value, p_payeur: f.payeur.value });
      toast('Preuve envoyée ✔ Nous vérifions votre paiement'); d.close(); done();
    } catch (x) { toast(x.message); $('#ok', d).disabled = false; }
  };
}
