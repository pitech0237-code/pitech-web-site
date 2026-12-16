// Authentification par rôle : WhatsApp / SMS / e-mail (code), mot de passe, inscription, mot de passe oublié.
import { $, R, C, auth, qs, toast } from '../core.js';
import { ident } from '../db.js';
import { field } from '../ui.js';
const M = () => $('#main');
// Mot de passe : 8 caractères au moins, avec au moins une lettre et un chiffre
const pwdOk = p => { if (p.length < 8 || !/[a-zA-Z]/.test(p) || !/\d/.test(p)) throw new Error('Mot de passe trop faible : 8 caractères minimum, avec des lettres et des chiffres'); };
const ROLES = { client: 'Client', vendeur: 'Vendeur', livreur: 'Livreur', admin: 'Administrateur' };
// Bouton Google : clients uniquement, actif seulement avec Supabase (les comptes vendeur / livreur passent par l'inscription validée)
const google = role => role === 'client' && C.GOOGLE_LOGIN ? '<button type=button class="btn o" id=gg style="width:100%;margin:.4rem 0">Continuer avec Google</button>' : '';
const bindGoogle = () => { const g = $('#gg'); if (g) g.onclick = async () => { try { await auth.google(qs('next')); } catch (x) { toast(x.message); } }; };

// Sélecteur de profil en haut du formulaire (comme sur les maquettes)
const seg = (list, role, page) => `<nav class=seg aria-label="Profil">${list.map(k => `<a href="${page}.html?role=${k}${qs('next') ? '&next=' + encodeURIComponent(qs('next')) : ''}"${k === role ? ' class=on aria-current=true' : ''}>${k === 'admin' ? 'Admin' : ROLES[k]}</a>`).join('')}</nav>`;

// Vérifie statut et rôle puis redirige vers l'espace (ou la page demandée via ?next=)
async function done(u, role) {
  if (u.statut === 'suspendu') { await auth.logout(); throw new Error('Compte suspendu. Contactez le support.'); }
  if (role && u.role !== role) { await auth.logout(); throw new Error(`Ce compte est un compte ${ROLES[u.role]}. Choisissez le bon profil.`); }
  const n = qs('next'); location.href = n && /^\/[^/\\]/.test(n) ? n : `${R}${u.role}/dashboard.html`;
}

export const pages = {
  async connexion({ user }) {
    let role = qs('role');
    // Retour de Google (ou session déjà ouverte) : on va directement dans l'espace
    if (user && !role) return void location.replace(`${R}${user.role}/dashboard.html`);
    if (user && user.role === role) { try { return await done(user, role); } catch (x) { toast(x.message); } }
    if (!ROLES[role]) role = 'client';
    let mode = 'password', sent = false, val = '';
    const draw = () => {
      M().innerHTML = `<h1>Connexion</h1>${seg(Object.keys(ROLES), role, 'connexion')}<div class="tabs seg2">${[['password', 'Mot de passe'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS'], ['email', 'E-mail']].map(([k, l]) => `<a href="#" data-m="${k}" class="${k === mode ? 'on' : ''}">${l}</a>`).join('')}</div>
${google(role)}<form id=lf class=card>${field({ k: 'ident', l: mode === 'email' ? 'Adresse e-mail' : mode === 'password' ? 'Téléphone ou e-mail' : 'Numéro de téléphone', t: mode === 'email' ? 'email' : 'text', req: 1, ph: mode === 'email' ? 'vous@exemple.com' : '6XXXXXXXX' }, val)}${mode === 'password' ? field({ k: 'pwd', l: 'Mot de passe', t: 'password', req: 1 }) : sent ? field({ k: 'code', l: 'Code reçu', req: 1, ph: '123456' }) : ''}<button class=btn>${mode === 'password' ? 'Se connecter' : sent ? 'Valider le code' : 'Recevoir le code'}</button></form>
<p><a href="mot-de-passe-oublie.html">Mot de passe oublié ?</a> · ${role === 'admin' ? '' : `<a href="inscription.html?role=${role}">Créer un compte</a>`}</p>`;
      bindGoogle();
      M().querySelectorAll('[data-m]').forEach(a => a.onclick = e => { e.preventDefault(); mode = a.dataset.m; sent = false; draw(); });
      $('#lf').onsubmit = async e => {
        e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true;
        try {
          const id = ident(f.ident.value);
          if (mode === 'password') return await done(await auth.password(id, f.pwd.value), role);
          if (!sent) { await auth.requestCode(id, mode); sent = true; val = f.ident.value; draw(); toast('Code envoyé'); return; }
          await done(await auth.verify(id, mode, f.code.value.trim()), role);
        } catch (x) { toast(x.message); b.disabled = false; }
      };
    };
    draw();
  },
  async inscription() {
    const role = ['client', 'vendeur', 'livreur'].includes(qs('role')) ? qs('role') : 'client';
    let id = null;
    M().innerHTML = `<h1>Créer un compte</h1>${seg(['client', 'vendeur', 'livreur'], role, 'inscription')}${role !== 'client' ? '<p class=mu>Votre compte sera activé après validation par l’équipe Pi-Shop.</p>' : ''}${google(role)}<form id=sf class=card>${field({ k: 'nom', l: role === 'vendeur' ? 'Nom de la boutique' : 'Nom complet', req: 1 })}${field({ k: 'ident', l: 'Téléphone (WhatsApp) ou e-mail', req: 1, ph: '6XXXXXXXX' })}${field({ k: 'pwd', l: 'Mot de passe (8 caractères min., lettres et chiffres)', t: 'password', req: 1 })}<button class=btn>Créer mon compte</button></form><p>Déjà inscrit ? <a href="connexion.html?role=${role}">Se connecter</a></p>`;
    bindGoogle();
    $('#sf').onsubmit = async e => {
      e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true;
      try {
        if (!id) {
          pwdOk(f.pwd.value);
          id = ident(f.ident.value); await auth.signup({ nom: f.nom.value.trim(), id, pwd: f.pwd.value, role });
          // Étape 2 : validation par code
          $('#sf').innerHTML = `<p>Un code de validation a été envoyé.</p>${field({ k: 'code', l: 'Code de validation', req: 1, ph: '123456' })}<button class=btn>Valider mon compte</button>`;
          return;
        }
        await done(await auth.verify(id, 'signup', f.code.value.trim()), role);
      } catch (x) { toast(x.message); b.disabled = false; }
    };
  },
  async oubli() {
    let id = null;
    const step0 = () => `<h1>Mot de passe oublié</h1><form id=of class=card>${field({ k: 'ident', l: 'Téléphone ou e-mail du compte', req: 1 })}<button class=btn>Recevoir un code</button></form><p><a href="connexion.html">Retour à la connexion</a></p>`;
    M().innerHTML = step0();
    $('#of').onsubmit = async e => {
      e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true;
      try {
        if (!id) {
          id = ident(f.ident.value); await auth.requestCode(id, id.email ? 'email' : 'sms');
          f.innerHTML = `${field({ k: 'code', l: 'Code reçu', req: 1 })}${field({ k: 'pwd', l: 'Nouveau mot de passe (8 caractères min., lettres et chiffres)', t: 'password', req: 1 })}<button class=btn>Changer mon mot de passe</button>`; b.disabled = false; toast('Code envoyé'); return;
        }
        pwdOk(f.pwd.value);
        await auth.verify(id, id.email ? 'email' : 'sms', f.code.value.trim()); await auth.setPassword(f.pwd.value); await auth.logout();
        toast('Mot de passe modifié ✔'); setTimeout(() => location.href = 'connexion.html', 900);
      } catch (x) { toast(x.message); b.disabled = false; }
    };
  }
};
