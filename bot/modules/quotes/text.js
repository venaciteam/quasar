// ═══════════════════════════════════════════════════════════════
//  Citations — lecture d'un message
//
//  Du texte brut de Discord à ce que l'image affichera, et à qui a prononcé la phrase.
//
//  ─── Qui est cité ───
//    • aucune mention, ou une mention au milieu : la personne qui a écrit le message ;
//    • une mention au début ou à la fin          : la personne mentionnée.
//  Aux deux bouts à la fois, celle de la fin l'emporte (« @Lou t'es où ? - @Mochi »),
//  sauf si le début se lit comme une réplique (« @Mochi : j'aime bien @Lou »).
//  Prêter une phrase à la mauvaise personne est la pire erreur de ce module.
//
//  Fonction pure, sans appel réseau : tout vient du message reçu.
// ═══════════════════════════════════════════════════════════════

const cards = require('../../../dashboard/js/cards.js');

const MENTION = '<@!?(\\d{17,20})>';
// Les `*` et `_` d'une mention mise en forme partent avec elle, pas ceux qui ferment la phrase.
const FIN = new RegExp(`(?:[\\s(\\[\\-–—~:,|]|(?<=\\s)[*_]+)*[*_]*${MENTION}[\\s)\\].*_]*$`);
const DEBUT = new RegExp(`^[\\s*_]*${MENTION}[\\s*_]*([:,\\-–—]?)\\s*`);

const EMOJIS_MAX = 40;
// Au-delà, l'image devient une liste : les retours à la ligne redeviennent des espaces.
const LIGNES_MAX = 8;

const segments = new Intl.Segmenter('fr');
const longueur = texte => [...segments.segment(texte)].length;

const REFUS = {
    long: n => `Cette citation fait ${n} caractères, l'image en accepte ${cards.TEXTE_MAX} au plus. Le message reste en place : une version plus courte peut être envoyée.`,
    masque: () => 'Cette citation contient un passage masqué, que l\'image révélerait. Le message reste en place.',
};

/**
 * Caractères qu'une image ne doit pas recevoir tels quels : zone à usage privé (elle
 * désigne les émojis personnalisés dans cards.js), marques qui inversent le sens de
 * lecture, caractères invisibles, et accents empilés à l'infini.
 */
function nettoyer(texte) {
    return texte
        .replace(/[\uE000-\uF8FF\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
        .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ')
        .replace(/(\p{M}{4})\p{M}+/gu, '$1')
        // Pseudos décorés (𝓛𝓸𝓾, Ｌｏｕ, Ⓛⓞⓤ) : ramenés aux lettres ordinaires, que toutes
        // les polices savent dessiner.
        .replace(/[\u{1D400}-\u{1D7FF}\uFF01-\uFF5E\u24B6-\u24E9]/gu, c => c.normalize('NFKC'));
}

/** Retire la mise en forme Discord. Les caractères échappés (`\*`) sont préservés. */
function sansMiseEnForme(texte) {
    return texte
        .replace(/\\([\\*_~`|>#[\]()-])/g, (_, c) => String.fromCharCode(0xF000 + c.charCodeAt(0)))
        .replace(/```(?:[\w+-]*\n)?([\s\S]*?)```/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/\[([^\]\n]+)\]\(<?https?:\/\/[^)\s]+\)/g, '$1')
        .replace(/^(?:>>> |> |-# |#{1,3} )/gm, '')
        .replace(/(\*{1,3}|~~|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
        // `_mot_` seulement : le tiret bas fait partie de beaucoup de noms.
        .replace(/(^|[^\p{L}\p{N}_])_(?=\S)([^_\n]*\S)_(?![\p{L}\p{N}_])/gu, '$1$2')
        .replace(/[\uF020-\uF07F]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xF000));
}

function dateCourte(secondes, timeZone) {
    const date = new Date(Number(secondes) * 1000);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone });
}

/**
 * @param {import('discord.js').Message} message
 * @param {string} [timeZone]
 * @returns {null | { refus: string } | { texte: string, alternatif: string, citeId: string, emojiUrls: string[] }}
 *          null quand le message n'est pas une citation (rien d'écrit, un simple lien…).
 */
function lireCitation(message, timeZone = 'Europe/Paris') {
    let brut = nettoyer(message.content || '').trim();
    let citeId = message.author.id;

    const debut = DEBUT.exec(brut);
    const fin = FIN.exec(brut);
    if (debut && (!fin || debut[2] === ':')) {
        citeId = debut[1];
        brut = brut.slice(debut[0].length);
    } else if (fin) {
        citeId = fin[1];
        brut = brut.slice(0, fin.index);
    }

    // Rien d'autre que des mentions, des adresses ou de la ponctuation.
    const restant = brut.replace(/<(?:@[!&]?|#)\d+>|https?:\/\/\S+/g, '');
    if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(restant)) return null;
    if (/\|\|[\s\S]+?\|\|/.test(brut)) return { refus: REFUS.masque() };

    const { mentions, guild } = message;
    const nomDe = id => mentions?.members?.get(id)?.displayName || mentions?.users?.get(id)?.displayName
        || guild?.members?.cache?.get(id)?.displayName || 'membre';

    // Émojis personnalisés : un caractère privé chacun, remplacé par son image au dessin.
    const emojiUrls = [];
    const emojiNoms = [];
    const rangs = new Map();
    const emoji = (tel, nom, id) => {
        if (!rangs.has(id)) {
            if (emojiUrls.length >= EMOJIS_MAX) return `:${nom}:`;
            rangs.set(id, emojiUrls.length);
            emojiNoms.push(nom);
            emojiUrls.push(`https://cdn.discordapp.com/emojis/${id}.png?size=96`);
        }
        return String.fromCharCode(0xE000 + rangs.get(id));
    };

    // La mise en forme part AVANT que les noms n'arrivent : un pseudo « _Lou_ » reste entier.
    let texte = sansMiseEnForme(brut)
        .replace(/<a?:(\w{2,32}):(\d{17,20})>/g, emoji)
        .replace(/<@!?(\d{17,20})>/g, (_, id) => `@${nettoyer(nomDe(id))}`)
        .replace(/<@&(\d{17,20})>/g, (_, id) => `@${nettoyer(guild?.roles?.cache?.get(id)?.name || 'rôle')}`)
        .replace(/<#(\d{17,20})>/g, (_, id) => `#${nettoyer(guild?.channels?.cache?.get(id)?.name || 'salon')}`)
        .replace(/<\/([^:>]+):\d{17,20}>/g, '/$1')
        .replace(/<t:(-?\d{1,13})(?::[a-zA-Z])?>/g, (_, s) => dateCourte(s, timeZone))
        .replace(/[^\S\n]+/g, ' ')
        .replace(/ ?\n[\s]*/g, '\n')
        .trim();
    if (texte.split('\n').length > LIGNES_MAX) texte = texte.replace(/\n/g, ' ');

    const taille = longueur(texte);
    if (!taille) return null;
    if (taille > cards.TEXTE_MAX) return { refus: REFUS.long(taille) };

    return {
        texte,
        alternatif: texte.replace(/[\uE000-\uE0FF]/g, c => `:${emojiNoms[c.charCodeAt(0) - 0xE000]}:`),
        citeId,
        emojiUrls,
    };
}

module.exports = { lireCitation, nettoyer };
