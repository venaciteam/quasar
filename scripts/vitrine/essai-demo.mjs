// Essai de la démonstration « Essayez » (public/cards-demo.js), lancé par le contrôle du
// modèle des vitrines (modele-landing). Rend la liste des défauts : vide si tout va bien.
export default async ({ js, cliquer, attendre }) => {
  const defauts = [];
  const attendreQue = async (condition, delai = 8000) => {
    for (let t = 0; t < delai; t += 200) { if (await js(condition)) return true; await attendre(200); }
    return false;
  };
  const image = () => js(`document.querySelector('#essai [data-card="canvas"]').toDataURL().slice(-4000)`);

  await js(`document.querySelector('#essai').scrollIntoView({ behavior: 'instant' })`);
  if (!await attendreQue(`document.querySelector('#essai').classList.contains('is-live')`)) return ['le moteur des images ne démarre pas'];
  if (await js(`document.querySelectorAll('#essai [data-card="styles"] button').length`) !== 6) defauts.push('il n’y a pas six styles');

  let avant = await image();
  const change = async (quoi) => { await attendre(300); const apres = await image(); if (apres === avant) defauts.push(`l’image ne change pas avec ${quoi}`); avant = apres; };
  await cliquer('#essai [data-valeur="affiche"]');
  await change('le style');
  await cliquer('#essai [data-valeur="#2bb8a3"]');
  await change('la couleur');
  await js(`(() => { const c = document.querySelector('#card-texte'); c.value = 'Une autre phrase.'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await change('la phrase');
  await cliquer('#essai [data-valeur="leave"]');
  await change('le type');
  if (await js(`document.querySelector('#essai [data-card="salon"]').textContent`) !== 'départs') defauts.push('le salon ne suit pas le type d’image');
  await cliquer('#essai [data-valeur="citation"]');
  return defauts;
};
