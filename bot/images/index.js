// ═══════════════════════════════════════════════════════════════
//  Fabrication des images côté bot
//
//  Le dessin lui-même est dans dashboard/js/cards.js, partagé avec l'aperçu du
//  dashboard. Ce fichier lui apporte ce qu'un serveur n'a pas : une toile, des
//  polices, et le chargement des photos.
//
//  ─── Une instance peut ne PAS savoir fabriquer d'images ───
//  @napi-rs/canvas est un module natif, livré pour les processeurs 64 bits. Sur un
//  système sans version compatible (Alpine 32 bits d'un vieux Raspberry Pi), le
//  chargement échoue : le bot continue, `disponible()` répond faux, et l'appelant
//  envoie la même chose en message Discord classique.
//
//  ─── Une image à la fois ───
//  Le dessin est synchrone et occupe le processus quelques dizaines de
//  millisecondes. Les demandes passent en file : dix citations collées d'un coup ne
//  doivent pas geler les réponses du bot sur tous les serveurs, ni s'additionner en
//  mémoire. La limite couvre aussi les téléchargements : une vague d'arrivées ne doit
//  pas en ouvrir des centaines à la fois.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const cards = require('../../dashboard/js/cards.js');

const DOSSIER_POLICES = path.join(__dirname, '..', '..', 'dashboard', 'fonts');

// Nom de fichier → famille CSS employée par cards.js. Les sous-ensembles « latin-ext »
// (ł, ő, ş…) sont inscrits sous un nom à part : deux fichiers de même famille et de même
// graisse se remplaceraient l'un l'autre.
const FAMILLES = {
    'hanken-grotesk': 'Hanken Grotesk',
    'cormorant-garamond': 'Cormorant Garamond',
    'playfair-display': 'Playfair Display',
    caveat: 'Caveat',
    vt323: 'VT323',
    'sofia-sans-extra-condensed': 'Sofia Sans Extra Condensed',
};

const FILE_MAX = 20;
const DELAI_PHOTO_MS = 8000;
const PHOTO_MAX_OCTETS = 8 * 1024 * 1024;

let moteur; // undefined : pas encore essayé ; null : indisponible

function charger() {
    if (moteur !== undefined) return moteur;
    try {
        const canvas = require('@napi-rs/canvas');
        for (const fichier of fs.readdirSync(DOSSIER_POLICES).filter(f => f.endsWith('.woff2'))) {
            const [, base, etendu, weight, style] = /^(.+?)-latin(-ext)?-(\d+)-(\w+)\.woff2$/.exec(fichier) || [];
            if (!FAMILLES[base]) continue;
            // Sans la graisse et le style, la dernière police chargée d'une famille
            // remplacerait toutes les autres.
            canvas.GlobalFonts.registerFromPath(path.join(DOSSIER_POLICES, fichier), FAMILLES[base] + (etendu ? ' Ext' : ''), { weight, style });
        }
        cards.definirToile((l, h) => canvas.createCanvas(l, h));
        moteur = canvas;
    } catch (err) {
        console.warn(`[Quasar Images] Fabrication d'images indisponible sur ce système (${err.message.split('\n')[0]}). Les messages partiront sans image.`);
        moteur = null;
    }
    return moteur;
}

const disponible = () => charger() !== null;

// ─── Images distantes ───────────────────────────────────────────────────────

/**
 * Télécharge une image. Seul le CDN de Discord est accepté : les adresses viennent de
 * discord.js, mais une seule règle ici évite qu'un futur appelant ne transforme le bot
 * en relais de requêtes vers le réseau local de la machine.
 */
async function telecharger(url) {
    const adresse = new URL(url);
    if (adresse.protocol !== 'https:' || adresse.hostname !== 'cdn.discordapp.com') {
        throw new Error('adresse d\'image refusée');
    }
    const reponse = await fetch(adresse, { signal: AbortSignal.timeout(DELAI_PHOTO_MS), redirect: 'error' });
    if (!reponse.ok) throw new Error(`image indisponible (${reponse.status})`);
    if (Number(reponse.headers.get('content-length')) > PHOTO_MAX_OCTETS) throw new Error('image trop lourde');
    const octets = Buffer.from(await reponse.arrayBuffer());
    if (octets.length > PHOTO_MAX_OCTETS) throw new Error('image trop lourde');
    return charger().loadImage(octets);
}

/** Photo de remplacement : l'initiale sur un fond uni. Une photo absente n'annule rien. */
function photoDeSecours(nom) {
    const c = charger().createCanvas(512, 512), x = c.getContext('2d');
    x.fillStyle = '#5865f2'; x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '700 260px "Hanken Grotesk", "Hanken Grotesk Ext", sans-serif';
    x.fillText((Array.from(nom.trim())[0] || '?').toUpperCase(), 256, 348);
    return c;
}

// ─── File d'attente ─────────────────────────────────────────────────────────

let file = Promise.resolve();
let enCours = 0;

function aSonTour(travail) {
    const resultat = file.then(travail);
    file = resultat.catch(() => {});
    return resultat;
}

/**
 * Fabrique une carte.
 *
 * @param {object} contenu  cf. l'en-tête de cards.js, avec `photoUrl` et `emojiUrls`
 *                          à la place des images
 * @param {{style?: string, accent?: string}} reglages
 * @returns {Promise<{ image: Buffer, extension: string }>}
 */
async function fabriquerCarte(demande, reglages) {
    if (!disponible()) throw new Error('fabrication d\'images indisponible');
    if (enCours >= FILE_MAX) throw Object.assign(new Error('trop d\'images en attente'), { sature: true });
    enCours += 1;
    try {
        return await fabriquer(demande, reglages);
    } finally {
        enCours -= 1;
    }
}

async function fabriquer({ photoUrl, emojiUrls = [], ...contenu }, reglages) {
    const [photo, ...emojis] = await Promise.all([
        telecharger(photoUrl).catch((err) => {
            console.warn('[Quasar Images] Photo de profil remplacée :', err.message);
            return photoDeSecours(contenu.nom);
        }),
        // Un émoji supprimé du serveur laisse un blanc, rien de plus.
        ...emojiUrls.map(url => telecharger(url).catch(() => null)),
    ]);
    return aSonTour(async () => {
        const toile = moteur.createCanvas(cards.L, cards.H);
        cards.dessiner(toile, { ...contenu, photo, emojis }, reglages);
        return { image: await toile.encode('jpeg', 92), extension: 'jpg' };
    });
}

module.exports = { disponible, fabriquerCarte, cards };
