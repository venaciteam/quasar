// SOCLE COMMUN DES VITRINES VENACITY — ne rien modifier ici (voir socle/styles.css).
// Menu, bouton de téléchargement, thème, onglets, vues de la démonstration, titres révélés, scène à
// séquences, fenêtres flottantes, préférence de mouvement. Chaque partie ne s'active que si la page
// la contient. Ce qui est propre à un logiciel va dans page.js, chargé ensuite, qui dispose de
// window.vitrine : { systeme, mouvementReduit(), auChangementDeMouvement(fonction) }.
(() => {
'use strict';
document.documentElement.classList.add('has-js');

/* ---- Menu de navigation (téléphone) ---- */
const menuButton = document.querySelector('.menu-toggle');
const menu = document.querySelector('#nav-links');
function closeMenu() {
  menu.classList.remove('is-open');
  menuButton.setAttribute('aria-expanded', 'false');
}
menuButton.addEventListener('click', () => {
  const open = menu.classList.toggle('is-open');
  menuButton.setAttribute('aria-expanded', String(open));
});
menu.addEventListener('click', event => {
  if (event.target.closest('a')) closeMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('is-open')) {
    closeMenu();
    menuButton.focus();
  }
});

/* ---- Système de la personne ---- */
// Un iPad se présente comme un Mac : le tactile les distingue. Système inconnu : null.
const systeme = (() => {
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/.test(ua) || navigator.maxTouchPoints > 1 && /Mac/.test(ua)) return 'ios';
  if (/mac/i.test(platform) || /Macintosh|Mac OS X/.test(ua)) return 'macos';
  if (/win/i.test(platform) || /Windows/.test(ua)) return 'windows';
  if (/CrOS/.test(ua)) return null;
  if (/linux/i.test(platform) || /Linux/.test(ua)) return 'linux';
  return null;
})();

/* ---- Téléchargement ---- */
// Un seul bouton, qui propose le fichier du système détecté, et une flèche qui déroule tous les
// systèmes. Un système à venir n'a pas d'adresse dans le menu : le bouton garde alors le premier
// système de la liste, jamais un lien mort.
(() => {
  const groups = [...document.querySelectorAll('[data-split-download]')];
  const close = (group, focus) => {
    group.classList.remove('is-open');
    const toggle = group.querySelector('.split-toggle');
    toggle.setAttribute('aria-expanded', 'false');
    if (focus) toggle.focus();
  };
  for (const group of groups) {
    const main = group.querySelector('.split-main');
    const toggle = group.querySelector('.split-toggle');
    const choice = systeme && group.querySelector(`.split-menu a[href][data-os="${systeme}"]`);
    if (choice) {
      main.href = choice.href;
      main.querySelector('[data-os-label]').textContent = choice.dataset.label;
      choice.setAttribute('aria-current', 'true');
    }
    toggle.addEventListener('click', () => {
      const open = !group.classList.contains('is-open');
      groups.forEach(g => g !== group && close(g));
      group.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      if (open) group.querySelector('.split-menu a[href]')?.focus();
    });
    group.addEventListener('keydown', event => {
      if (event.key === 'Escape' && group.classList.contains('is-open')) {
        event.stopPropagation();
        close(group, true);
      }
    });
  }
  document.addEventListener('click', event => {
    for (const group of groups) if (!group.contains(event.target)) close(group);
  });
})();

/* ---- Commande à copier (installation d'un service chez soi) ---- */
for (const button of document.querySelectorAll('[data-copier]')) {
  if (!navigator.clipboard) break;
  const label = button.textContent;
  let retour = 0;
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(document.getElementById(button.dataset.copier).textContent.trim()); } catch { return; }
    button.textContent = 'Copié';
    button.classList.add('is-done');
    clearTimeout(retour);
    retour = setTimeout(() => { button.textContent = label; button.classList.remove('is-done'); }, 2000);
  });
  button.setAttribute('aria-live', 'polite');
  button.hidden = false;
}

/* ---- Raccourcis : <kbd data-mac="⌘E">Ctrl+E</kbd> s'affiche en ⌘E sur Mac ---- */
if (['macos', 'ios'].includes(systeme)) {
  for (const element of document.querySelectorAll('[data-mac]')) element.textContent = element.dataset.mac;
}

/* ---- Thème : selon le système, clair ou sombre ---- */
// Préférence de visite : rien n'est stocké. « Selon le système » laisse faire le CSS.
const themePicker = document.querySelector('#theme-picker');
if (themePicker) {
  const metas = [...document.querySelectorAll('meta[name="theme-color"][media]')];
  const fonds = metas.map(meta => meta.content);
  const fond = theme => fonds[metas.findIndex(meta => meta.media.includes(theme))];
  themePicker.addEventListener('click', event => {
    const choice = event.target.closest('[data-theme-choice]')?.dataset.themeChoice;
    if (!choice) return;
    if (choice === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = choice;
    // La barre du navigateur suit le fond de la page.
    metas.forEach((meta, index) => { meta.content = choice === 'system' ? fonds[index] : fond(choice); });
    for (const button of themePicker.querySelectorAll('[data-theme-choice]')) button.setAttribute('aria-pressed', String(button.dataset.themeChoice === choice));
  });
  // Sans JavaScript, ces boutons n'auraient aucun effet : ils n'apparaissent qu'ici.
  themePicker.hidden = false;
}

/* ---- Captures à onglets ---- */
for (const list of document.querySelectorAll('.shot-tabs[role=tablist]')) {
  const tabs = [...list.querySelectorAll('[role=tab]')];
  const selectTab = (tab, focus) => {
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute('aria-selected', String(selected));
      other.tabIndex = selected ? 0 : -1;
      document.getElementById(other.getAttribute('aria-controls')).classList.toggle('is-active', selected);
    }
    if (focus) tab.focus();
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab, false));
    tab.addEventListener('keydown', event => {
      const moves = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: tabs.length - 1 - index };
      if (!(event.key in moves)) return;
      event.preventDefault();
      selectTab(tabs[(index + moves[event.key] + tabs.length) % tabs.length], true);
    });
  });
}

/* ---- Démonstration : des boutons, une vue par bouton ---- */
// Le comportement de départ. Une démonstration plus riche se construit dans page.js.
for (const demo of document.querySelectorAll('[data-demo]')) {
  const buttons = [...demo.querySelectorAll('[data-demo-choix]')];
  const vues = [...demo.querySelectorAll('[data-demo-vue]')];
  const etat = demo.querySelector('[data-demo-etat]');
  const choisir = choix => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.demoChoix === choix));
    for (const vue of vues) {
      const active = vue.dataset.demoVue === choix;
      vue.classList.toggle('est-active', active);
      // La vue cachée sort de l'arbre d'accessibilité et de l'ordre du clavier.
      vue.inert = !active;
      if (active && etat) etat.textContent = vue.dataset.demoTexte || '';
    }
  };
  for (const button of buttons) button.addEventListener('click', () => choisir(button.dataset.demoChoix));
  const commandes = demo.querySelector('.demo-commandes');
  if (commandes) commandes.hidden = false;
  if (buttons.length) choisir(buttons[0].dataset.demoChoix);
}

/* ---- Révélations ---- */
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const cinematicViewport = matchMedia('(min-width: 901px) and (min-height: 640px)');
let manualReducedMotion = false;
const motionIsReduced = () => reducedMotion.matches || manualReducedMotion;
// Le texte reste dans le DOM et lisible sans JavaScript : seul ce script masque des éléments.
const entryAnimations = new Set();
function animateEntry(element, keyframes, delay = 0, duration = 850) {
  if (motionIsReduced() || !element.animate) return;
  const animation = element.animate(keyframes, {
    duration, delay, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards',
  });
  entryAnimations.add(animation);
  const discard = () => entryAnimations.delete(animation);
  animation.addEventListener('finish', discard, { once: true });
  animation.addEventListener('cancel', discard, { once: true });
}
function titleLines(title) {
  const lines = [...title.querySelectorAll(':scope > .title-line > span')];
  if (lines.length) return lines;
  // Respecter les retours de ligne et les accents de couleur de la composition existante.
  const fragments = [];
  let fragment = document.createDocumentFragment();
  for (const node of [...title.childNodes]) {
    if (node.nodeName === 'BR') {
      fragments.push(fragment);
      fragment = document.createDocumentFragment();
      node.remove();
    } else {
      fragment.append(node);
    }
  }
  fragments.push(fragment);
  return fragments.map(content => {
    const line = document.createElement('span');
    line.className = 'title-line';
    const inner = document.createElement('span');
    inner.append(content);
    line.append(inner);
    title.append(line);
    return inner;
  });
}
function revealTitle(title) {
  if (motionIsReduced()) return;
  titleLines(title).forEach((line, index) => animateEntry(line, [
    { transform: 'translateY(110%) rotate(2deg)', opacity: 0 },
    { transform: 'translateY(0) rotate(0deg)', opacity: 1 },
  ], index * 110, 1050));
}
function revealBlock(element) {
  animateEntry(element, [
    { opacity: 0, transform: 'translateY(28px)' },
    { opacity: 1, transform: 'translateY(0)' },
  ]);
}
// Rejouer à chaque arrivée par le bas, jamais pendant la remontée. Seuls les éléments passés sous
// l'écran s'arment, et ils y attendent invisibles : sinon leur bord s'afficherait avant l'animation.
function playOnArrival(elements, threshold, play) {
  const armed = new Set();
  const arm = element => {
    armed.add(element);
    element.classList.add('is-waiting');
  };
  const arrivalObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !armed.delete(entry.target)) continue;
      entry.target.classList.remove('is-waiting');
      play(entry.target);
    }
  }, { threshold });
  // La zone couvre tout ce qui est au-dessus : un saut vers le haut qui fait passer un élément de
  // dessus à dessous en sort aussi. La marge du bas dépasse le décalage d'entrée, pour qu'une
  // révélation au bord de l'écran ne se réarme pas elle-même.
  const belowObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) arm(entry.target);
    }
  }, { rootMargin: '99999px 0px 64px 0px' });
  for (const element of elements) {
    if (element.getBoundingClientRect().bottom >= 0) arm(element);
    arrivalObserver.observe(element);
    belowObserver.observe(element);
  }
}
playOnArrival(document.querySelectorAll('[data-title-reveal]'), .15, revealTitle);
playOnArrival(document.querySelectorAll('[data-reveal]'), .08, revealBlock);
const heroPanes = [...document.querySelectorAll('.hero-pane')];
// Entrée sans rotation supplémentaire : la position finale (profondeur comprise) est gardée
// pendant toute l'animation, sinon WebKit réordonne les fenêtres à la fin de l'entrée.
[heroPanes[1], heroPanes[0], heroPanes[2]].filter(Boolean).forEach((pane, index) => {
  const rest = getComputedStyle(pane).transform;
  const base = rest === 'none' ? '' : ` ${rest}`;
  animateEntry(pane, [
    { opacity: 0, transform: `translateY(70px) scale(.92)${base}` },
    { opacity: 1, transform: rest },
  ], 180 + index * 130, 1200);
});

/* ---- Scène : séquence complète à l'arrivée, inverse à la remontée ---- */
const story = document.querySelector('.mode-story');
// Part de la scène à voir avant qu'elle s'ouvre. Une scène très haute s'ouvre plus tôt : data-seuil=".5".
const seuil = Number(story?.dataset.seuil) || .82;
const chapters = story ? [...story.querySelectorAll('[data-chapter]')] : [];
const readingProgress = document.querySelector('.reading-progress span');
const hero = document.querySelector('.hero-stack');
const clamp = value => Math.min(1, Math.max(0, value));
let scrollFrame = 0;
let lastScrollY = scrollY;
let direction = 1;
let directionAnchor = scrollY;
let wheelDirection = 0;
let wheelAt = 0;
let desiredOpen = false;
let sceneOpen = false;
let sequenceRunning = false;
let sceneEnabled = false;
const sequenceTimers = new Set();

function setChapter(chapter) {
  chapters.forEach((element, index) => element.classList.toggle('is-active', index === chapter));
}
function afterSequenceDelay(callback, delay) {
  const timer = setTimeout(() => { sequenceTimers.delete(timer); callback(); }, delay);
  sequenceTimers.add(timer);
}
function clearSequence() {
  sequenceTimers.forEach(clearTimeout);
  sequenceTimers.clear();
  sequenceRunning = false;
}
function setScene(open) {
  story.style.setProperty('--spread', open ? '1' : '0');
  story.style.setProperty('--shared', open ? '1' : '0');
}
function settleScene(open) {
  if (!story) return;
  clearSequence();
  desiredOpen = sceneOpen = open;
  story.classList.add('is-instant');
  story.dataset.phase = open ? 'open' : 'closed';
  setScene(open);
  setChapter(open ? 2 : 0);
  // Figer l'état de départ avant de réactiver les transitions CSS.
  story.getBoundingClientRect();
  story.classList.remove('is-instant');
}
function playSequence(open) {
  desiredOpen = open;
  if (sequenceRunning || sceneOpen === open) return;
  sequenceRunning = true;
  story.dataset.phase = open ? 'opening' : 'closing';
  setChapter(open ? 0 : 2);
  setScene(open);
  afterSequenceDelay(() => setChapter(1), open ? 280 : 160);
  afterSequenceDelay(() => setChapter(open ? 2 : 0), open ? 900 : 740);
  // Ne pas couper une chorégraphie si le visiteur change de sens au milieu.
  afterSequenceDelay(() => {
    sceneOpen = open;
    sequenceRunning = false;
    story.dataset.phase = open ? 'open' : 'closed';
    if (desiredOpen !== open) playSequence(desiredOpen);
  }, 1300);
}
function renderScroll() {
  scrollFrame = 0;
  const y = scrollY;
  const totalHeight = document.documentElement.scrollHeight - innerHeight;
  readingProgress.style.transform = `scaleX(${totalHeight > 0 ? clamp(y / totalHeight) : 0})`;
  const delta = y - lastScrollY;
  lastScrollY = y;
  if (!story) return;
  // Conserver le sens du geste pendant son inertie.
  if (performance.now() - wheelAt < 1200 && wheelDirection) {
    direction = wheelDirection;
    directionAnchor = y;
  } else if (Math.abs(y - directionAnchor) > 28) {
    direction = Math.sign(y - directionAnchor);
    directionAnchor = y;
  }
  const enabled = cinematicViewport.matches && !motionIsReduced();
  const bounds = story.getBoundingClientRect();
  if (enabled !== sceneEnabled) {
    sceneEnabled = enabled;
    settleScene(!enabled || bounds.bottom < 100);
  }
  if (!enabled) return;
  const visible = Math.min(innerHeight - 20, bounds.bottom) - Math.max(90, bounds.top);
  // Une scène plus haute que l'écran ne sera jamais visible en entier : elle s'ouvre quand elle le remplit.
  const framed = visible / Math.min(bounds.height, innerHeight - 110) > seuil;
  if (bounds.top > innerHeight) {
    if (desiredOpen) playSequence(false);
  } else if (bounds.bottom < 0) {
    // Un saut de navigation au-delà de la scène laisse un état cohérent au retour.
    if (!desiredOpen) playSequence(true);
  } else if (framed && (delta !== 0 || !sceneOpen)) {
    playSequence(direction > 0);
  }
}
function scheduleScroll() {
  if (!scrollFrame) scrollFrame = requestAnimationFrame(renderScroll);
}
// Observer le sens du geste sans modifier le défilement du navigateur.
window.addEventListener('wheel', event => {
  if (Math.abs(event.deltaY) < 3 || event.ctrlKey) return;
  wheelDirection = Math.sign(event.deltaY);
  wheelAt = performance.now();
}, { passive: true });
window.addEventListener('pointerdown', () => { wheelDirection = 0; directionAnchor = scrollY; }, { passive: true });
window.addEventListener('keydown', event => {
  if (['ArrowUp', 'PageUp', 'Home'].includes(event.key)) direction = -1;
  else if (['ArrowDown', 'PageDown', 'End', ' '].includes(event.key)) direction = event.shiftKey ? -1 : 1;
  else return;
  wheelDirection = 0;
  directionAnchor = scrollY;
});
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', scheduleScroll, { passive: true });
window.addEventListener('pageshow', scheduleScroll);
cinematicViewport.addEventListener('change', scheduleScroll);

// Le flottement ne tourne que lorsque les fenêtres sont visibles et l'onglet actif.
let heroVisible = false;
function syncHeroMotion() {
  hero?.classList.toggle('is-floating', heroVisible && !document.hidden && !motionIsReduced());
}
if (hero) new IntersectionObserver(([entry]) => {
  heroVisible = entry.isIntersecting;
  syncHeroMotion();
}).observe(hero);
const motionToggle = document.querySelector('#motion-toggle');
const suiveurs = new Set();
window.vitrine = Object.freeze({ systeme, mouvementReduit: motionIsReduced, auChangementDeMouvement: suivre => { suiveurs.add(suivre); suivre(motionIsReduced()); } });
function syncMotionPreference() {
  const reduce = motionIsReduced();
  document.documentElement.classList.toggle('reduce-motion', reduce);
  if (reduce) {
    for (const animation of entryAnimations) animation.cancel();
    settleScene(true);
  }
  motionToggle.setAttribute('aria-pressed', String(reduce));
  motionToggle.textContent = reduce ? 'Animations réduites' : 'Animations actives';
  motionToggle.disabled = reducedMotion.matches;
  suiveurs.forEach(suivre => suivre(reduce));
  syncHeroMotion();
  scheduleScroll();
}
motionToggle.addEventListener('click', () => {
  manualReducedMotion = !manualReducedMotion;
  syncMotionPreference();
});
reducedMotion.addEventListener('change', syncMotionPreference);
document.addEventListener('visibilitychange', () => {
  syncHeroMotion();
  if (document.hidden && sequenceRunning) settleScene(desiredOpen);
  if (!document.hidden) scheduleScroll();
});
window.addEventListener('pagehide', () => {
  settleScene(desiredOpen);
  cancelAnimationFrame(scrollFrame);
  scrollFrame = 0;
});
motionToggle.hidden = false;
document.documentElement.classList.add('motion-ready');
syncMotionPreference();
renderScroll();
})();
