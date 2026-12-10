// Point d'entrée commun à toutes les pages (voir data-area / data-page sur <body>).
import { boot, B, $, esc } from './core.js';
const ctx = await boot();
if (ctx) {
  try {
    const m = await import(`./pages/${B.area}.js`);
    if (!m.pages[B.page]) throw new Error('Page inconnue');
    await m.pages[B.page](ctx);
  } catch (e) {
    console.error(e);
    $('#main').innerHTML = `<div class=card><h1>Oups</h1><p>${esc(e.message)}</p><a class=btn href="${B.root}index.html">Accueil</a></div>`;
  }
}
