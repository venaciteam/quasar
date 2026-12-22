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
//
//  ─── Le texte vient de n'importe qui, et le processus est partagé ───
//  Une expression régulière qui revient sur ses pas (`[…]*` suivi d'autre chose, à une
//  position libre) peut occuper le bot plusieurs secondes sur un message fabriqué
//  exprès, et avec lui tous les autres serveurs. D'où trois précautions : les espaces
//  sont réduits d'abord, la longueur est contrôlée AVANT toute analyse, et ce qui
//  précède la mention finale se lit sur les derniers caractères seulement.
// ═══════════════════════════════════════════════════════════════

const cards = require('../../../dashboard/js/cards.js');

const EMOJIS_MAX = 40;
// Au-delà, l'image devient une liste : les retours à la ligne redeviennent des espaces.
const LIGNES_MAX = 8;

// Au-delà, hors codes d'émojis et de mentions, aucune citation ne peut tenir : l'analyse
// n'est même pas tentée.
const ANALYSE_MAX = 1500;

const segments = new Intl.Segmenter('fr');
const longueur = texte => [...segments.segment(texte)].length;

// Une date dans les premiers mots, puis deux-points : « 12/03/2025 : », « 12 mars : »,
// « mars 2025 : ». Lue sur un début de message borné.
const MOIS = 'janv(?:ier)?|f[ée]vr?(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|ao[ûu]t|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|d[ée]c(?:embre)?';
const DATE_EN_TETE = new RegExp(`^[^:\\n]{0,60}?(?:\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?|\\d{1,2}(?:er)? (?:${MOIS})\\b|(?:${MOIS})\\.? \\d{4})[^:\\n]{0,40}:`, 'i');

const REFUS = {
    long: n => `Cette citation fait ${n} caractères, l'image en accepte ${cards.TEXTE_MAX} au plus. Le message reste en place : une version plus courte peut être envoyée.`,
    absent: () => 'La personne mentionnée n\'a pas accès à ce salon : elle ne pourrait pas retirer sa citation. Le message reste en place.',
    // Habitude d'avant : « Mochi, 12/03/2025 : la phrase ». Transformé tel quel, le message
    // serait signé par la personne qui l'écrit, avec le nom et la date dans la phrase.
    ancien: () => 'Plus besoin d\'écrire le nom ni la date : la phrase suffit, avec la mention de la personne à la fin. Le message reste en place, il peut être renvoyé ainsi.',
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

/**
 * Mention au début : `@Mochi phrase`, `@Mochi : phrase`, `**@Mochi** - phrase`.
 * @returns {null | { id: string, replique: boolean, reste: string }}
 */
function mentionAuDebut(brut) {
    const m = /^([*_]{0,3})<@!?(\d{17,20})>/.exec(brut);
    if (!m) return null;
    const [tout, style, id] = m;
    let reste = brut.slice(tout.length);
    // `**@Mochi** phrase` : le style n'entourait que la mention. Sinon, il porte sur la suite.
    const referme = style && reste.startsWith(style);
    if (referme) reste = reste.slice(style.length);
    // Les deux-points d'une réplique, pas ceux d'un smiley (`:(`, `:D`).
    const separateur = /^\s*(:(?=[\s"«“]|\p{L}{2})|,|[-–—]{1,3}(?=\s))\s*/u.exec(reste);
    reste = (separateur ? reste.slice(separateur[0].length) : reste).trimStart();
    return { id, replique: separateur?.[1] === ':', reste: (referme ? '' : style) + reste };
}

/**
 * Mention à la fin : `phrase @Mochi`, `phrase - @Mochi`, `phrase (@Mochi)`.
 * @returns {null | { id: string, reste: string }}
 */
function mentionALaFin(brut) {
    const debut = brut.lastIndexOf('<@');
    const m = debut > 0 && /^<@!?(\d{17,20})>([\s)\].*_]{0,8})$/.exec(brut.slice(debut));
    if (!m) return null;
    const [, id, suite] = m;
    let reste = brut.slice(0, debut).trimEnd();

    // `**@Mochi**` : le style part avec la mention. `**phrase @Mochi**` : il ferme la phrase.
    const style = /[*_]+/.exec(suite)?.[0];
    if (style) reste = reste.endsWith(style) && brut.startsWith(style, debut - style.length) ? reste.slice(0, -style.length).trimEnd() : reste + style;
    if (/[)\]]/.test(suite) && /[([]$/.test(reste)) reste = reste.slice(0, -1).trimEnd();

    // Un tiret, une virgule, deux-points qui introduisent la signature. Les derniers
    // caractères suffisent, et `:(` ou `~~barré~~` ne sont pas des séparateurs.
    const separateur = /(?:[-–—]{1,3}|,|\s[~|]|(?<=[\p{L}\p{N}\s]):)$/u.exec(reste.slice(-8));
    if (separateur) reste = reste.slice(0, -separateur[0].length).trimEnd();
    return { id, reste };
}

const IMBRICATIONS_MAX = 6;

/** Retire la mise en forme Discord. Les caractères échappés (`\*`) sont préservés. */
function sansMiseEnForme(texte) {
    let t = texte
        .replace(/\\([\\*_~`|>#[\]()-])/g, (_, c) => String.fromCharCode(0xF000 + c.charCodeAt(0)))
        .replace(/```(?:[\w+-]*\n)?([\s\S]*?)```/g, '$1')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/^(?:>>> |> |-# |#{1,3} )/gm, '');
    // Un passage par niveau : `__**souligné et gras**__` en a deux.
    for (let i = 0, avant; i < IMBRICATIONS_MAX && t !== avant; i++) {
        avant = t;
        t = t
            .replace(/(\*{1,3}|~~|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
            // `_mot_` seulement : le tiret bas fait partie de beaucoup de noms.
            .replace(/(^|[^\p{L}\p{N}_])_(?=\S)([^_\n]*\S)_(?![\p{L}\p{N}_])/gu, '$1$2');
    }
    return t.replace(/[\uF020-\uF07F]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xF000));
}

function dateCourte(secondes, timeZone) {
    const date = new Date(Number(secondes) * 1000);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone });
}

/** Mentions, salons, dates : le texte que Discord affiche à la place de leur code. */
function codesEnTexte(texte, { nomDe, guild, timeZone }) {
    return texte
        .replace(/<@!?(\d{17,20})>/g, (_, id) => `@${nettoyer(nomDe(id))}`)
        .replace(/<@&(\d{17,20})>/g, (_, id) => `@${nettoyer(guild?.roles?.cache?.get(id)?.name || 'rôle')}`)
        .replace(/<#(\d{17,20})>/g, (_, id) => `#${nettoyer(guild?.channels?.cache?.get(id)?.name || 'salon')}`)
        .replace(/<\/([^:>]+):\d{17,20}>/g, '/$1')
        .replace(/<t:(-?\d{1,13})(?::[a-zA-Z])?>/g, (_, s) => dateCourte(s, timeZone));
}

/**
 * @param {import('discord.js').Message} message
 * @param {string} [timeZone]
 * @returns {null | { refus: string } | { texte: string, alternatif: string, citeId: string, emojiUrls: string[] }}
 *          null quand le message n'est pas une citation (rien d'écrit, un lien…).
 */
function lireCitation(message, timeZone = 'Europe/Paris') {
    let brut = nettoyer(message.content || '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();

    // Il faut au moins une lettre ou un chiffre : des mentions, des émojis ou de la
    // ponctuation seuls commentent une citation, ils n'en sont pas une.
    const sansCodes = brut.replace(/<(?:@[!&]?|#|\/[^:<>]{1,100}:|a?:\w{2,32}:)\d{1,20}>/g, '');
    if (!/[\p{L}\p{N}]/u.test(sansCodes)) return null;
    // Une image ne se clique pas : transformer un message qui contient un lien le perdrait.
    if (/https?:\/\/\S/i.test(brut)) return null;
    if (sansCodes.length > ANALYSE_MAX) {
        const signes = longueur(sansCodes);
        if (signes > cards.TEXTE_MAX) return { refus: REFUS.long(signes) };
    }
    // Avant de toucher à la mention : `||secret|| @Mochi` est un passage masqué complet.
    if (/\|\|[^|]/.test(brut) && brut.indexOf('||') !== brut.lastIndexOf('||')) return { refus: REFUS.masque() };

    if (DATE_EN_TETE.test(brut.slice(0, 120).replace(/[*_~`]/g, ''))) return { refus: REFUS.ancien() };

    let citeId = message.author.id;
    const debut = mentionAuDebut(brut);
    const fin = mentionALaFin(brut);
    if (debut && (!fin || debut.replique)) {
        citeId = debut.id;
        brut = debut.reste;
    } else if (fin) {
        citeId = fin.id;
        brut = fin.reste;
    }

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
        .replace(/<a?:(\w{2,32}):(\d{17,20})>/g, emoji);
    texte = codesEnTexte(texte, { nomDe, guild, timeZone }).trim();
    if (texte.split('\n').length > LIGNES_MAX) texte = texte.replace(/\n/g, ' ');

    const taille = longueur(texte);
    if (!/[^\s\p{P}]/u.test(texte)) return null;
    if (taille > cards.TEXTE_MAX) return { refus: REFUS.long(taille) };

    return {
        texte,
        alternatif: texte.replace(/[\uE000-\uE0FF]/g, c => `:${emojiNoms[c.charCodeAt(0) - 0xE000]}:`),
        citeId,
        emojiUrls,
    };
}

/** Une phrase saisie dans une commande, telle qu'une image doit l'écrire. */
function enClair(texte, guild, timeZone) {
    const sansEmoji = sansMiseEnForme(nettoyer(texte)).replace(/<a?:(\w{2,32}):\d{17,20}>/g, ':$1:');
    const nomDe = id => guild?.members?.cache?.get(id)?.displayName || 'membre';
    return codesEnTexte(sansEmoji, { nomDe, guild, timeZone }).replace(/\s+/g, ' ').trim();
}

module.exports = { lireCitation, enClair, nettoyer, REFUS };
