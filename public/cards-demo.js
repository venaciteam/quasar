// Vitrine Quasar — section « En images » : essayer une citation, une arrivée, un départ.
//
// L'image est dessinée par dashboard/js/cards.js, le moteur dont se sert le bot : la
// vitrine ne peut pas promettre un rendu que Discord ne montrerait pas. La phrase tapée
// ne quitte pas le navigateur.
//
// Rien n'est chargé avant l'approche de la section (moteur, photos, polices). Sans
// JavaScript, ou si le moteur ne répond pas, une vraie image du bot reste affichée et
// les réglages restent masqués.
(function () {
  'use strict';
  var section = document.getElementById('images');
  if (!section || !('IntersectionObserver' in window) || !window.FontFace) return;
  var version = section.dataset.version;
  var $ = function (role) { return section.querySelector('[data-card="' + role + '"]'); };

  var TYPES = {
    citation: { salon: 'citations', photo: 'lumen', nom: 'Lumen', texte: 'Je ne suis pas en retard, c’est la réunion qui est en avance.' },
    welcome: { salon: 'bienvenue', photo: 'nova', nom: 'nova', texte: 'Bienvenue, faites comme chez vous !' },
    leave: { salon: 'départs', photo: 'nova', nom: 'nova', texte: 'Bonne route !' },
  };
  // « Hanken Grotesk » est déjà là : c'est la police de la page.
  var POLICES = [
    ['Cormorant Garamond', 'cormorant-garamond-latin-600-italic', '600', 'italic'],
    ['Playfair Display', 'playfair-display-latin-700-normal', '700', 'normal'],
    ['Playfair Display', 'playfair-display-latin-900-normal', '900', 'normal'],
    ['Caveat', 'caveat-latin-700-normal', '700', 'normal'],
    ['VT323', 'vt323-latin-400-normal', '400', 'normal'],
    ['Sofia Sans Extra Condensed', 'sofia-sans-extra-condensed-latin-800-normal', '800', 'normal'],
    ['Sofia Sans Extra Condensed', 'sofia-sans-extra-condensed-latin-900-normal', '900', 'normal'],
  ];

  function charger(tag, attributs) {
    return new Promise(function (resolve, reject) {
      var e = document.createElement(tag);
      e.onload = function () { resolve(e); };
      e.onerror = reject;
      Object.keys(attributs).forEach(function (k) { e[k] = attributs[k]; });
      if (tag === 'script') document.head.append(e);
    });
  }
  function police(p) {
    return new FontFace(p[0], 'url("/cards/fonts/' + p[1] + '.woff2")', { weight: p[2], style: p[3] }).load()
      .then(function (f) { document.fonts.add(f); }, function () {}); // absente : la police suivante de la liste sert
  }

  var arrivee = new IntersectionObserver(function (entrees) {
    if (!entrees.some(function (e) { return e.isIntersecting; })) return;
    arrivee.disconnect();
    Promise.all([
      charger('script', { src: '/cards/cards.js?v=' + version }),
      charger('img', { src: '/img/lumen.webp?v=' + version }),
      charger('img', { src: '/img/nova.webp?v=' + version }),
      Promise.all(POLICES.map(police)),
      document.fonts.load('700 40px "Hanken Grotesk"'),
    ]).then(function (r) { armer({ lumen: r[1], nova: r[2] }); }, function () {});
  }, { rootMargin: '700px 0px' });
  arrivee.observe(section);

  function armer(photos) {
    var moteur = window.QuasarCards;
    var date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
    var toile = $('canvas'), saisie = $('texte'), styles = $('styles'), couleurs = $('couleurs'), types = $('types');
    var etat = { type: 'citation', style: 'nebuleuse', accent: '' };
    var textes = {};
    var plusTard = 0;

    Object.keys(moteur.STYLES).forEach(function (cle) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.valeur = cle;
      var vignette = document.createElement('canvas');
      vignette.setAttribute('aria-hidden', 'true');
      b.append(vignette, moteur.STYLES[cle].nom);
      styles.append(b);
    });

    function contenu() {
      var t = TYPES[etat.type];
      var texte = (textes[etat.type] === undefined ? t.texte : textes[etat.type]).trim() || t.texte;
      var c = etat.type === 'citation'
        ? { texte: moteur.entreGuillemets(texte), nom: t.nom, serveur: 'Le Repaire', date: date, detail: date, legende: 'Le Repaire', rubrique: 'Citation' }
        : moteur.contenuAccueil(etat.type, { texte: texte, nom: t.nom, serveur: 'Le Repaire', membres: 128, date: date });
      c.photo = photos[t.photo];
      return c;
    }
    function presser(groupe, valeur) {
      Array.prototype.forEach.call(groupe.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.valeur === valeur)); });
    }
    function dessiner() {
      var c = contenu();
      var accent = etat.accent || moteur.STYLES[etat.style].accent;
      moteur.dessiner(toile, c, { style: etat.style, accent: accent });
      toile.setAttribute('aria-label', c.texte + ' ' + c.nom + ', ' + c.detail);
      presser(styles, etat.style);
      presser(couleurs, accent);
      // Les vignettes attendent une pause : l'image, elle, suit la saisie.
      clearTimeout(plusTard);
      plusTard = setTimeout(function () {
        Array.prototype.forEach.call(styles.children, function (b) {
          moteur.dessiner(b.firstChild, c, { style: b.dataset.valeur, accent: b.dataset.valeur === etat.style ? accent : '', echelle: 0.3 });
        });
      }, 160);
    }
    function changerType(type) {
      etat.type = type;
      presser(types, type);
      $('salon').textContent = TYPES[type].salon;
      ['citation', 'welcome'].forEach(function (t) { $('ligne-' + t).hidden = t !== type; });
      $('retirer').hidden = type !== 'citation';
      saisie.maxLength = type === 'citation' ? moteur.TEXTE_MAX : moteur.ACCUEIL_TEXTE_MAX;
      saisie.value = textes[type] === undefined ? TYPES[type].texte : textes[type];
      dessiner();
    }
    function auClic(groupe, action) {
      groupe.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (b) action(b.dataset.valeur);
      });
    }
    auClic(types, changerType);
    auClic(styles, function (v) { etat.style = v; etat.accent = ''; dessiner(); });
    auClic(couleurs, function (v) { etat.accent = v; dessiner(); });
    saisie.addEventListener('input', function () { textes[etat.type] = saisie.value; dessiner(); });

    changerType('citation');
    $('attente').remove();
    toile.hidden = false;
    section.classList.add('is-live');
  }
})();
