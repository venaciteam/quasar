// ═══════════════════════════════════════════════════════════════
//  Moteur d'images de Quasar — les cartes (citations, arrivées, départs)
//
//  Un seul code de dessin pour deux endroits :
//    • le DASHBOARD, où il dessine l'aperçu dans le navigateur ;
//    • le BOT, où bot/images/ le charge avec un canvas côté serveur.
//  L'aperçu est donc l'image envoyée, pas une imitation qui finirait par mentir.
//
//  D'où ses contraintes : API Canvas 2D standard et rien d'autre. Ni `document`
//  en dehors de la fabrique de toiles par défaut, ni `ctx.filter` (absent de
//  Safari), ni police qui ne soit pas dans dashboard/fonts/.
//
//  `dessiner(canvas, contenu, reglages)` — contenu :
//    texte, nom, serveur, date, detail, legende, rubrique : chaînes déjà prêtes ;
//    photo   : image carrée (Image, canvas…) ;
//    emojis  : images des émojis personnalisés. Le texte les désigne par un
//              caractère de la zone à usage privé, U+E000 pour la première, etc.
// ═══════════════════════════════════════════════════════════════

(function (racine, fabrique) {
    if (typeof module === 'object' && module.exports) module.exports = fabrique();
    else racine.QuasarCards = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {

const L = 1000, H = 540;

// Au-delà, le texte deviendrait illisible sur téléphone.
const TEXTE_MAX = 300;

// ─── Couleurs ───────────────────────────────────────────────────────────────
function versHsl(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, s: s * 100, l: l * 100, clair: 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2 };
}
const teinte = (c, dh, s, l, a = 1) => `hsla(${Math.round((c.h + dh + 360) % 360)}, ${Math.round(Math.min(s, c.s < 8 ? 6 : 100))}%, ${l}%, ${a})`;

// Hasard reproductible : la même citation donne toujours la même image.
function hasard(graine) {
    let a = graine;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ─── Texte ──────────────────────────────────────────────────────────────────

// Images des émojis personnalisés de la carte en cours. Le dessin est synchrone :
// posée et retirée par `dessiner`, cette variable n'est jamais partagée entre deux.
let emojis = [];
const EMOJI = /[\uE000-\uE0FF]/;
const cote = ctx => Number(/([\d.]+)px/.exec(ctx.font)[1]) * 1.12;

// Largeur d'une lettre, mesurée une fois par police puis mise à l'échelle. Vidée à
// chaque image, comme `emojis`.
let largeurs = new Map();
function largeurLettre(ctx, lettre) {
    if (EMOJI.test(lettre)) return cote(ctx);
    const police = ctx.font, taille = Number(/([\d.]+)px/.exec(police)[1]);
    const cle = police.replace(/[\d.]+px/, '') + lettre;
    if (!largeurs.has(cle)) largeurs.set(cle, ctx.measureText(lettre).width / taille);
    return largeurs.get(cle) * taille;
}

function mesurer(ctx, texte) {
    if (!EMOJI.test(texte)) return ctx.measureText(texte).width;
    return texte.split(/([\uE000-\uE0FF])/).reduce((l, m) => l + (EMOJI.test(m) ? cote(ctx) : ctx.measureText(m).width), 0);
}

function tracer(ctx, texte, x, y) {
    if (!EMOJI.test(texte)) { ctx.fillText(texte, x, y); return; }
    const c = cote(ctx), alignement = ctx.textAlign, l = mesurer(ctx, texte);
    let ici = alignement === 'center' ? x - l / 2 : alignement === 'right' ? x - l : x;
    ctx.textAlign = 'left';
    for (const m of texte.split(/([\uE000-\uE0FF])/)) {
        if (!EMOJI.test(m)) { ctx.fillText(m, ici, y); ici += ctx.measureText(m).width; continue; }
        const image = emojis[m.charCodeAt(0) - 0xE000];
        if (image) ctx.drawImage(image, ici + c * 0.04, y - c * 0.78, c * 0.92, c * 0.92);
        ici += c;
    }
    ctx.textAlign = alignement;
}

// Découpe en caractères AFFICHÉS : un drapeau ou une famille comptent pour un seul,
// alors que Array.from les couperait en morceaux.
const segments = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('fr') : null;
const enLettres = t => (segments ? Array.from(segments.segment(t), s => s.segment) : Array.from(t));

/** Plus grand entier de [bas, haut] qui convient, par dichotomie. null si même `bas` ne convient pas. */
function plusGrand(bas, haut, convient) {
    if (!convient(bas)) return null;
    while (bas < haut) {
        const milieu = Math.ceil((bas + haut) / 2);
        if (convient(milieu)) bas = milieu; else haut = milieu - 1;
    }
    return bas;
}

function couper(ctx, texte, largeur) {
    const lignes = [];
    lignes.casse = false;
    for (const paragraphe of texte.split('\n')) {
        let ligne = '';
        for (const mot of paragraphe.split(' ')) {
            const essai = ligne ? `${ligne} ${mot}` : mot;
            if (mesurer(ctx, essai) <= largeur) { ligne = essai; continue; }
            if (ligne) lignes.push(ligne);
            ligne = mot;
            if (essai !== mot && mesurer(ctx, mot) <= largeur) continue;
            // Mot plus large que la zone (cri de joie, phrase en japonais) : coupé au
            // caractère, d'après la largeur de chacun. Mesurer des morceaux entiers à
            // chaque essai prendrait près d'une seconde sur un long texte chinois.
            lignes.casse = true;
            ligne = '';
            let pris = 0;
            for (const lettre of enLettres(mot)) {
                const l = largeurLettre(ctx, lettre);
                if (ligne && pris + l > largeur * 0.99) { lignes.push(ligne); ligne = ''; pris = 0; }
                ligne += lettre;
                pris += l;
            }
        }
        lignes.push(ligne);
    }
    return lignes;
}

const TAILLE_PLANCHER = 14;

/** Plus grande taille qui tient dans la zone, puis lignes de longueurs voisines. */
function ajuster(ctx, texte, { police, l, h, max, min, inter = 1.16 }) {
    const essayer = (taille) => {
        ctx.font = police(taille);
        const lignes = couper(ctx, texte, l);
        return { lignes, tient: lignes.length * taille * inter <= h };
    };
    // Un mot ne se coupe en deux qu'à la plus petite taille. Sous elle, il ne reste que
    // les textes sans espaces : ils rétrécissent plutôt que de déborder.
    const taille = plusGrand(min, max, t => { const e = essayer(t); return e.tient && !e.lignes.casse; })
        ?? plusGrand(TAILLE_PLANCHER, min, t => essayer(t).tient)
        ?? TAILLE_PLANCHER;
    let { lignes } = essayer(taille);
    // Puis la largeur la plus étroite qui garde ce nombre de lignes : elles s'équilibrent.
    let bas = l * 0.4, haut = l;
    while (haut - bas > 4) {
        const milieu = (bas + haut) / 2;
        const essai = couper(ctx, texte, milieu);
        if (essai.length > lignes.length || (essai.casse && !lignes.casse)) bas = milieu; else haut = milieu;
    }
    lignes = couper(ctx, texte, haut);
    return { taille, lignes, pas: taille * inter, hauteur: lignes.length * taille * inter };
}

function ecrire(ctx, bloc, x, y, police) {
    ctx.font = police(bloc.taille);
    ctx.textBaseline = 'alphabetic';
    bloc.lignes.forEach((ligne, i) => tracer(ctx, ligne, x, y + bloc.taille * 0.82 + i * bloc.pas));
}

/** Règle la police pour qu'un nom long tienne, puis le coupe s'il dépasse encore. */
function tenir(ctx, texte, police, largeur, max, min) {
    let t = max;
    do { ctx.font = police(t); t -= 1; } while (t >= min && mesurer(ctx, texte) > largeur);
    return rogner(ctx, texte, largeur);
}

function rogner(ctx, texte, largeur) {
    if (mesurer(ctx, texte) <= largeur) return texte;
    const lettres = enLettres(texte);
    while (lettres.length && mesurer(ctx, `${lettres.join('')}…`) > largeur) lettres.pop();
    return `${lettres.join('')}…`;
}

// ─── Outils ─────────────────────────────────────────────────────────────────
let toile = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; };
function couvrir(ctx, image, x, y, l, h) {
    const f = Math.max(l / image.width, h / image.height), w = l / f, v = h / f;
    ctx.drawImage(image, (image.width - w) / 2, (image.height - v) / 2, w, v, x, y, l, h);
}
function rond(ctx, image, cx, cy, r) {
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip(); couvrir(ctx, image, cx - r, cy - r, r * 2, r * 2); ctx.restore();
}
function halo(ctx, x, y, r, dedans, dehors) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, dedans); g.addColorStop(1, dehors);
    ctx.fillStyle = g; ctx.fillRect(0, 0, L, H);
}
/** Niveaux de gris de la photo, en n×m valeurs de 0 à 1. */
function gris(image, l, h) {
    const t = toile(l, h), c = t.getContext('2d', { willReadFrequently: true });
    couvrir(c, image, 0, 0, l, h);
    const d = c.getImageData(0, 0, l, h);
    const v = new Float32Array(l * h);
    for (let i = 0; i < v.length; i += 1) v[i] = (d.data[i * 4] * 0.3 + d.data[i * 4 + 1] * 0.59 + d.data[i * 4 + 2] * 0.11) / 255;
    return { v, t, c, d };
}

// Fin de chaque liste de polices : les émojis, puis les autres alphabets. Dans l'image
// Docker, Noto, DejaVu et WenQuanYi viennent des paquets du Dockerfile. Les émojis
// passent en premier : DejaVu en contient aussi, mais en noir et blanc.
const REPLI = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", "DejaVu Sans", "WenQuanYi Zen Hei"';
const G = s => `${s}"Hanken Grotesk", "Hanken Grotesk Ext", ${REPLI}, system-ui, sans-serif`;

// ─── Les styles ─────────────────────────────────────────────────────────────
const STYLE_PAR_DEFAUT = 'nebuleuse';

const STYLES = {
    nebuleuse: {
        nom: 'Nébuleuse', note: 'L’univers de Quasar, avec une photo en orbite.', accent: '#e879b9',
        dessin(ctx, c, a) {
            ctx.fillStyle = '#0b0911'; ctx.fillRect(0, 0, L, H);
            halo(ctx, 860, 30, 640, teinte(a, 0, 75, 52, 0.62), teinte(a, 0, 75, 52, 0));
            halo(ctx, 90, 560, 560, teinte(a, -65, 72, 50, 0.6), teinte(a, -65, 72, 50, 0));
            halo(ctx, 520, 620, 420, teinte(a, 35, 70, 48, 0.32), teinte(a, 35, 70, 48, 0));
            const r = hasard(7);
            for (let i = 0; i < 130; i += 1) {
                const force = 0.15 + r() * 0.65, x = r() * L, y = r() * H, rayon = 0.6 + r() ** 4 * 2.6;
                // Pas d'étoile dans la zone du texte : collée à une lettre, elle se lit
                // comme un point ou un accent.
                if (x > 405 && x < 965 && y > 50 && y < 500) continue;
                ctx.fillStyle = `rgba(255, 255, 255, ${force})`;
                ctx.beginPath(); ctx.arc(x, y, rayon, 0, 7); ctx.fill();
            }
            // L'anneau passe derrière puis devant la photo, comme autour d'une planète.
            const cx = 200, cy = H / 2, rayon = 112;
            const anneau = (debut, fin) => {
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.38);
                const g = ctx.createLinearGradient(-190, 0, 190, 0);
                g.addColorStop(0, teinte(a, -60, 90, 78)); g.addColorStop(0.5, '#fff'); g.addColorStop(1, teinte(a, 10, 90, 72));
                ctx.strokeStyle = g; ctx.lineWidth = 9; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.ellipse(0, 0, 178, 48, 0, debut, fin); ctx.stroke(); ctx.restore();
            };
            anneau(Math.PI, Math.PI * 2);
            ctx.save(); ctx.shadowColor = teinte(a, 0, 90, 70, 0.75); ctx.shadowBlur = 70; ctx.fillStyle = '#15101f';
            ctx.beginPath(); ctx.arc(cx, cy, rayon, 0, 7); ctx.fill(); ctx.restore();
            rond(ctx, c.photo, cx, cy, rayon);
            anneau(0.03, Math.PI - 0.03);
            const police = s => G(`700 ${s}px `), b = ajuster(ctx, c.texte, { police, l: 510, h: 330, max: 66, min: 34 });
            const y = (H - b.hauteur - 106) / 2;
            ctx.fillStyle = '#fff'; ecrire(ctx, b, 430, y, police);
            ctx.fillStyle = teinte(a, 0, 90, 82); tracer(ctx, tenir(ctx, c.nom, s => G(`700 ${s}px `), 510, 42, 28), 430, y + b.hauteur + 56);
            ctx.fillStyle = 'rgba(255, 255, 255, .78)'; tracer(ctx, tenir(ctx, c.detail, s => G(`500 ${s}px `), 510, 31, 24), 430, y + b.hauteur + 98);
        },
    },
    cinema: {
        nom: 'Grand écran', note: 'La photo en noir et blanc, le ton d’une bande-annonce.', accent: '#e4b363',
        dessin(ctx, c, a) {
            ctx.fillStyle = '#060606'; ctx.fillRect(0, 0, L, H);
            const g = gris(c.photo, 560, 540), r = hasard(3);
            for (let i = 0; i < g.v.length; i += 1) {
                const n = Math.max(0, Math.min(1, (g.v[i] - 0.5) * 1.18 + 0.46 + (r() - 0.5) * 0.09)) * 255;
                g.d.data[i * 4] = g.d.data[i * 4 + 1] = g.d.data[i * 4 + 2] = n;
            }
            g.c.putImageData(g.d, 0, 0); ctx.drawImage(g.t, 0, 0);
            const f = ctx.createLinearGradient(150, 0, 560, 0);
            f.addColorStop(0, 'rgba(6, 6, 6, 0)'); f.addColorStop(0.5, 'rgba(6, 6, 6, .74)'); f.addColorStop(1, '#060606');
            ctx.fillStyle = f; ctx.fillRect(0, 0, 562, H);
            const police = s => `italic 600 ${s}px "Cormorant Garamond", "Cormorant Garamond Ext", ${REPLI}, Georgia, serif`;
            const b = ajuster(ctx, c.texte, { police, l: 480, h: 330, max: 74, min: 38, inter: 1.08 });
            const x = 705, y = (H - b.hauteur - 128) / 2;
            ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ecrire(ctx, b, x, y, police);
            ctx.fillStyle = teinte(a, 0, a.s, 64); ctx.fillRect(x - 34, y + b.hauteur + 26, 68, 4);
            ctx.fillStyle = '#fff'; tracer(ctx, tenir(ctx, c.nom, s => G(`600 ${s}px `), 480, 38, 26), x, y + b.hauteur + 80);
            ctx.fillStyle = 'rgba(255, 255, 255, .76)'; tracer(ctx, tenir(ctx, c.detail, s => G(`400 ${s}px `), 480, 30, 23), x, y + b.hauteur + 118);
        },
    },
    journal: {
        nom: 'À la une', note: 'La citation fait la première page du journal du serveur.', accent: '#d7263d',
        dessin(ctx, c, a) {
            const encre = '#17171a', P = `"Playfair Display", "Playfair Display Ext", ${REPLI}, Georgia, serif`, r = hasard(11);
            ctx.fillStyle = '#f3f2ee'; ctx.fillRect(0, 0, L, H);
            for (let i = 0; i < 2600; i += 1) { ctx.fillStyle = `rgba(60, 55, 45, ${r() * 0.07})`; ctx.fillRect(r() * L, r() * H, 2, 2); }
            ctx.fillStyle = encre; ctx.textAlign = 'center';
            let t = 68; do { ctx.font = `900 ${t}px ${P}`; t -= 2; } while (mesurer(ctx, c.serveur) > 860 && t > 34);
            tracer(ctx, rogner(ctx, c.serveur, 860), L / 2, 88);
            ctx.fillRect(44, 112, 912, 5); ctx.fillRect(44, 121, 912, 1.5); ctx.fillRect(44, 160, 912, 1.5);
            ctx.font = G('600 27px '); ctx.textAlign = 'left'; tracer(ctx, c.date, 46, 150);
            ctx.textAlign = 'right'; tracer(ctx, 'Édition spéciale', 954, 150); ctx.textAlign = 'left';
            // Photo tramée : des points d'encre plus gros là où la photo est sombre.
            const px = 666, py = 184, pl = 288, ph = 264, pas = 6, g = gris(c.photo, pl / pas, ph / pas);
            ctx.fillStyle = teinte(a, 0, Math.min(a.s, 70), 88); ctx.fillRect(px, py, pl, ph); ctx.fillStyle = encre;
            for (let j = 0; j < ph / pas; j += 1) for (let i = 0; i < pl / pas; i += 1) {
                const n = Math.sqrt(1 - g.v[j * (pl / pas) + i]) * pas * 0.66;
                ctx.beginPath(); ctx.arc(px + i * pas + 3, py + j * pas + 3, n, 0, 7); ctx.fill();
            }
            ctx.fillStyle = '#f3f2ee'; ctx.fillRect(px + pl, py - 6, 8, ph + 12); ctx.fillRect(px - 8, py - 6, 8, ph + 12); ctx.fillRect(px - 8, py - 8, pl + 16, 8); ctx.fillRect(px - 8, py + ph, pl + 16, 8);
            ctx.fillStyle = encre; tracer(ctx, tenir(ctx, c.nom, s => `700 ${s}px ${P}`, pl, 36, 21), px, py + ph + 41);
            ctx.fillStyle = '#4b4a48'; tracer(ctx, tenir(ctx, c.legende, s => G(`500 ${s}px `), pl, 26, 20), px, py + ph + 73);
            ctx.font = G('800 23px '); const l = mesurer(ctx, c.rubrique) + 28;
            ctx.fillStyle = teinte(a, 0, a.s, Math.min(a.l, 44)); ctx.fillRect(46, 186, l, 38); ctx.fillStyle = '#fff'; tracer(ctx, c.rubrique, 60, 213);
            const police = s => `900 ${s}px ${P}`, b = ajuster(ctx, c.texte, { police, l: 580, h: 268, max: 72, min: 33, inter: 1.1 });
            ctx.fillStyle = encre; ecrire(ctx, b, 46, 242 + Math.max(0, (268 - b.hauteur) / 2), police);
        },
    },
    souvenir: {
        nom: 'Souvenir', note: 'Un polaroïd et un mot écrit à la main, scotchés au mur.', accent: '#f2a65a',
        dessin(ctx, c, a) {
            ctx.fillStyle = teinte(a, 0, Math.min(a.s, 62), 74); ctx.fillRect(0, 0, L, H);
            ctx.fillStyle = teinte(a, 0, Math.min(a.s, 62), 69);
            for (let j = 0; j < 14; j += 1) for (let i = 0; i < 25; i += 1) { ctx.beginPath(); ctx.arc(i * 42 + (j % 2) * 21, j * 42 + 8, 5, 0, 7); ctx.fill(); }
            const M = `"Caveat", "Caveat Ext", ${REPLI}, cursive`;
            const carte = (x, y, l, h, angle, fond, dedans) => {
                ctx.save(); ctx.translate(x + l / 2, y + h / 2); ctx.rotate(angle); ctx.translate(-l / 2, -h / 2);
                ctx.save(); ctx.shadowColor = teinte(a, 0, 60, 18, 0.42); ctx.shadowBlur = 26; ctx.shadowOffsetY = 12; ctx.fillStyle = fond; ctx.fillRect(0, 0, l, h); ctx.restore();
                dedans(); ctx.restore();
            };
            const scotch = (x, y, l, angle) => { ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.fillStyle = 'rgba(255, 252, 232, .62)'; ctx.fillRect(-l / 2, -17, l, 34); ctx.fillStyle = 'rgba(255, 255, 255, .3)'; ctx.fillRect(-l / 2, -17, l, 7); ctx.restore(); };
            carte(372, 62, 574, 410, 0.018, '#fffdf6', () => {
                ctx.fillStyle = 'rgba(92, 138, 190, .28)'; for (let y = 74; y < 400; y += 46) ctx.fillRect(0, y, 574, 2);
                ctx.fillStyle = 'rgba(214, 80, 90, .4)'; ctx.fillRect(56, 0, 2, 410);
                const police = s => `700 ${s}px ${M}`, b = ajuster(ctx, c.texte, { police, l: 468, h: 304, max: 82, min: 35, inter: 0.98 });
                ctx.fillStyle = '#23304a'; ecrire(ctx, b, 76, 22 + (304 - b.hauteur) / 2, police);
                ctx.textAlign = 'right'; ctx.fillStyle = '#4a546a'; tracer(ctx, tenir(ctx, c.detail, s => `700 ${s}px ${M}`, 480, 43, 34), 548, 389); ctx.textAlign = 'left';
            });
            scotch(660, 66, 150, -0.05);
            carte(52, 74, 288, 356, -0.085, '#fff', () => {
                couvrir(ctx, c.photo, 18, 18, 252, 252);
                const g = ctx.createLinearGradient(18, 18, 270, 270); g.addColorStop(0, 'rgba(255, 244, 214, .3)'); g.addColorStop(1, 'rgba(60, 20, 70, .16)'); ctx.fillStyle = g; ctx.fillRect(18, 18, 252, 252);
                ctx.fillStyle = '#23304a'; ctx.textAlign = 'center'; tracer(ctx, tenir(ctx, c.nom, s => `700 ${s}px ${M}`, 256, 54, 26), 144, 325); ctx.textAlign = 'left';
            });
            scotch(182, 72, 118, -0.13);
        },
    },
    aventure: {
        nom: 'Aventure', note: 'La boîte de dialogue d’un jeu de rôle des années 1990.', accent: '#5b8def',
        dessin(ctx, c, a) {
            const p = toile(250, 135), x = p.getContext('2d'), r = hasard(5);
            [[0, 26], [26, 34], [44, 44], [60, 56], [74, 68]].forEach(([y, l], i) => { x.fillStyle = teinte(a, i * 9, 62, l); x.fillRect(0, y, 250, 80); });
            x.fillStyle = teinte(a, 40, 90, 90); for (let j = -7; j <= 7; j += 1) { const d = Math.floor(Math.sqrt(58 - j * j)); x.fillRect(206 - d, 20 + j, d * 2 + 1, 1); }
            for (let i = 0; i < 34; i += 1) { x.fillStyle = `rgba(255, 255, 255, ${0.4 + r() * 0.6})`; x.fillRect(Math.floor(r() * 250), Math.floor(r() * 44), 1, 1); }
            const crete = (base, ampli, pas, couleur) => { x.fillStyle = couleur; let y = base; for (let i = 0; i < 250; i += pas) { y = Math.max(base - ampli, Math.min(base + 6, y + Math.round((r() - 0.5) * pas * 1.7))); x.fillRect(i, y, pas, 135 - y); } };
            crete(58, 26, 4, teinte(a, 20, 40, 34)); crete(74, 12, 3, teinte(a, 8, 44, 24)); crete(88, 5, 5, teinte(a, -10, 46, 15));
            for (let i = 0; i < 13; i += 1) { const sx = Math.floor(r() * 240), t = 6 + Math.floor(r() * 6); x.fillStyle = teinte(a, -10, 46, 10); for (let k = 0; k < t; k += 1) x.fillRect(sx - (k >> 1), 80 - t + k * 1.6, 1 + (k >> 1) * 2, 2); }
            ctx.imageSmoothingEnabled = false; ctx.drawImage(p, 0, 0, L, H);
            const F = `"VT323", "VT323 Ext", ${REPLI}, monospace`;
            const boite = (bx, by, l, h, fond) => { ctx.fillStyle = '#0b0d1c'; ctx.fillRect(bx, by + 4, l, h - 8); ctx.fillRect(bx + 4, by, l - 8, h); ctx.fillStyle = '#fff'; ctx.fillRect(bx + 4, by + 8, l - 8, h - 16); ctx.fillRect(bx + 8, by + 4, l - 16, h - 8); ctx.fillStyle = fond; ctx.fillRect(bx + 12, by + 12, l - 24, h - 24); };
            const by = 214, bh = 300;
            boite(28, by, 944, bh, '#171b3a');
            const m = toile(48, 48), mc = m.getContext('2d'); couvrir(mc, c.photo, 0, 0, 48, 48);
            boite(56, by + 42, 216, 216, '#000'); ctx.drawImage(m, 68, by + 54, 192, 192); ctx.imageSmoothingEnabled = true;
            const nom = tenir(ctx, c.nom, s => `400 ${s}px ${F}`, 560, 42, 34), l = mesurer(ctx, nom) + 56;
            boite(56, by - 34, l, 66, teinte(a, 0, 62, 36)); ctx.fillStyle = '#fff'; tracer(ctx, nom, 84, by + 11);
            const police = s => `400 ${s}px ${F}`, b = ajuster(ctx, c.texte, { police, l: 640, h: 200, max: 70, min: 29, inter: 0.94 });
            ctx.fillStyle = '#fff'; ecrire(ctx, b, 300, by + 38 + (208 - b.hauteur) / 2, police);
            ctx.font = `400 36px ${F}`; ctx.fillStyle = '#c3cbf5'; tracer(ctx, rogner(ctx, c.detail, 560), 300, by + bh - 28);
            ctx.fillStyle = '#fff'; [[30, 0], [22, 4], [14, 8], [6, 12]].forEach(([w, y]) => ctx.fillRect(926 - w / 2, by + bh - 44 + y, w, 4));
        },
    },
    affiche: {
        nom: 'Affiche', note: 'Une couleur, des lettres énormes. Le plus lisible sur téléphone.', accent: '#ffd23f',
        dessin(ctx, c, a) {
            const sombre = a.clair > 0.28, encre = sombre ? '#121212' : '#fff';
            ctx.fillStyle = teinte(a, 0, a.s, Math.round(a.l)); ctx.fillRect(0, 0, L, H);
            ctx.fillStyle = teinte(a, 0, a.s, Math.round(a.l + (sombre ? -9 : 9))); ctx.beginPath(); ctx.arc(842, 372, 330, 0, 7); ctx.fill();
            rond(ctx, c.photo, 842, 372, 236);
            const police = s => `900 ${s}px "Sofia Sans Extra Condensed", "Sofia Sans Extra Condensed Ext", ${REPLI}, sans-serif`;
            const b = ajuster(ctx, c.texte.toLocaleUpperCase('fr'), { police, l: 500, h: 360, max: 150, min: 36, inter: 0.92 });
            ctx.fillStyle = encre; ecrire(ctx, b, 48, 44 + Math.max(0, (360 - b.hauteur) / 2), police);
            ctx.fillRect(48, 420, 72, 7);
            tracer(ctx, tenir(ctx, c.nom, s => `800 ${s}px "Sofia Sans Extra Condensed", "Sofia Sans Extra Condensed Ext", ${REPLI}, sans-serif`, 500, 50, 32), 48, 475);
            tracer(ctx, tenir(ctx, c.detail, s => G(`600 ${s}px `), 500, 30, 24), 48, 512);
        },
    },
};

// Polices à charger avant de dessiner : dans le navigateur, un canvas n'attend pas
// une police déclarée en CSS, il dessine avec celle de repli.
const POLICES = [
    ...[400, 500, 600, 700, 800].map(g => `${g} 40px "Hanken Grotesk"`),
    'italic 600 40px "Cormorant Garamond"', '700 40px "Playfair Display"', '900 40px "Playfair Display"', '700 40px "Caveat"',
    '400 40px "VT323"', '800 40px "Sofia Sans Extra Condensed"', '900 40px "Sofia Sans Extra Condensed"',
].map(p => `${p}, ${p.replace(/^.*"(.+)"$/, '"$1 Ext"')}`);

const PAIRES = { '«': '»', '“': '”', '"': '"' };

/**
 * Pose les guillemets français. Ceux que la personne a saisis ne partent que s'ils
 * entourent toute la phrase : « Il a dit "bonjour" » garde les siens.
 */
function entreGuillemets(texte) {
    let t = texte.trim();
    const ferme = PAIRES[t[0]];
    if (ferme && t.length > 2 && t.endsWith(ferme)) {
        const dedans = t.slice(1, -1);
        if (!dedans.includes(t[0]) && !dedans.includes(ferme)) t = dedans.trim();
    }
    return `«\u00a0${t}\u00a0»`;
}

// ─── Arrivées et départs ────────────────────────────────────────────────────

const ACCUEIL_TEXTE_MAX = 150;
const ACCUEIL = {
    welcome: { texte: 'Bienvenue, installez-vous !', rubrique: 'Arrivée', legende: n => `Membre n°\u00a0${n}` },
    leave: { texte: 'Bonne route !', rubrique: 'Départ', legende: () => 'A quitté le serveur' },
};

/**
 * Contenu d'une carte d'arrivée ou de départ, à compléter par la photo. Écrit ici pour
 * que l'aperçu et le bot remplacent les variables de la même façon. Une image ne
 * mentionne personne : {user} et {username} y donnent tous deux le nom affiché.
 */
function contenuAccueil(kind, { texte, nom, serveur, membres, date }) {
    const t = ACCUEIL[kind], legende = t.legende(membres);
    const valeurs = { user: nom, username: nom, server: serveur, membercount: String(membres) };
    // Un seul passage : un pseudo qui contient « {server} » reste tel quel.
    const complet = ((texte || '').trim() || t.texte).replace(/\{(user|username|server|membercount)\}/g, (_, v) => valeurs[v]);
    return {
        texte: enLettres(complet).slice(0, TEXTE_MAX).join(''), nom, serveur, date,
        detail: `${legende} · ${date}`, legende, rubrique: t.rubrique,
    };
}

const estStyle = v => Object.prototype.hasOwnProperty.call(STYLES, v);
const estCouleur = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

function dessiner(canvas, contenu, { style, accent, echelle = 1.2 } = {}) {
    const choisi = STYLES[estStyle(style) ? style : STYLE_PAR_DEFAUT];
    canvas.width = Math.round(L * echelle); canvas.height = Math.round(H * echelle);
    const ctx = canvas.getContext('2d');
    ctx.scale(echelle, echelle);
    // Ponctuation française : jamais « ! » ou « ? » seul en début de ligne.
    const texte = contenu.texte.replace(/ +([!?:;»])/g, '\u00a0$1');
    emojis = contenu.emojis || [];
    try {
        choisi.dessin(ctx, { ...contenu, texte }, versHsl(estCouleur(accent) ? accent : choisi.accent));
    } finally {
        emojis = [];
        largeurs = new Map();
    }
}

/** Côté serveur, il n'y a pas de `document` : bot/images/ fournit sa fabrique. */
function definirToile(fabrique) { toile = fabrique; }

return { L, H, TEXTE_MAX, STYLES, STYLE_PAR_DEFAUT, POLICES, dessiner, entreGuillemets, ACCUEIL, ACCUEIL_TEXTE_MAX, contenuAccueil, estStyle, estCouleur, definirToile };
});
