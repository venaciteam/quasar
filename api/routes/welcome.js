const express = require('express');
const { PermissionFlagsBits } = require('discord.js');
const { requireAuth, requireGuildAdmin } = require('../middleware/auth');
const { getDb } = require('../services/database');
const { SNOWFLAKE } = require('../services/mentions');
const legal = require('../services/legalJournal');
const { cards, disponible } = require('../../bot/images');
const router = express.Router({ mergeParams: true });

// ═══════════════════════════════════════════════════════════════
//  Validation de la configuration Welcome / Leave
//
//  Cette route n'a longtemps rien vérifié du tout : ni type, ni longueur, ni
//  forme de `welcome_embed`. Tout ce qui arrivait dans le corps repartait en
//  base, puis dans le DOM du dashboard et dans un embed Discord. Deux ennuis
//  distincts, corrigés ici :
//    1. sécurité — la valeur relue par le dashboard est du texte, jamais un
//       objet arbitraire, et l'échappement côté page ne suffit pas seul ;
//    2. exploitation — un message de 12 000 caractères ou une couleur qui n'en
//       est pas une n'échouait qu'au moment de l'arrivée d'un membre, dans un
//       `catch` du bot, sans que personne ne le sache.
//
//  Un champ invalide est REFUSÉ, jamais réparé en silence : une configuration
//  discrètement tronquée serait pire qu'un refus expliqué.
// ═══════════════════════════════════════════════════════════════

// Plafonds Discord. Le message texte est posté en contenu de message (2000),
// le reste vit dans un embed.
const LIMITES = {
    message: 2000,
    title: 256,
    description: 4096,
    footer: 2048,
    url: 2048,
};

// `#c86e8e`, avec ou sans dièse : buildEmbed() retire le dièse puis lit la
// valeur en hexadécimal.
const COULEUR_HEX = /^#?[0-9a-fA-F]{6}$/;
const URL_HTTP = /^https?:\/\//i;

// Champs qu'un embed de bienvenue ou de départ peut porter — exactement ceux
// que bot/utils/welcomeMessage.js sait rendre. Une clé inconnue est refusée
// plutôt qu'ignorée : elle signale un appel qui croit configurer quelque chose.
const CHAMPS_EMBED = ['title', 'description', 'color', 'footer', 'thumbnail', 'image'];

const LIBELLES = {
    welcome_channel: 'Le salon de bienvenue',
    leave_channel: 'Le salon de départ',
    welcome_message: 'Le message de bienvenue',
    leave_message: 'Le message de départ',
    welcome_embed: "L'embed de bienvenue",
    leave_embed: "L'embed de départ",
    welcome_image: "L'image de bienvenue",
    leave_image: "L'image de départ",
};

/** Un salon : identifiant Discord, ou rien. */
function lireSalon(valeur, champ) {
    if (valeur === undefined || valeur === null || valeur === '') return { value: null };
    if (typeof valeur !== 'string' || !SNOWFLAKE.test(valeur.trim())) {
        return { error: `${LIBELLES[champ]} doit être un identifiant de salon Discord (17 à 20 chiffres).` };
    }
    return { value: valeur.trim() };
}

/** Un texte libre, plafonné. */
function lireTexte(valeur, { libelle, max }) {
    if (valeur === undefined || valeur === null || valeur === '') return { value: null };
    if (typeof valeur !== 'string') return { error: `${libelle} doit être du texte.` };
    if (valeur.length > max) {
        return { error: `${libelle} dépasse ${max} caractères : Discord refuserait de l'envoyer.` };
    }
    return { value: valeur };
}

/** L'embed complet : objet simple, clés connues, valeurs plafonnées. */
function lireEmbed(valeur, champ) {
    if (valeur === undefined || valeur === null || valeur === '') return { value: null };
    if (typeof valeur !== 'object' || Array.isArray(valeur)) {
        return { error: `${LIBELLES[champ]} doit être un objet.` };
    }

    const inconnues = Object.keys(valeur).filter(k => !CHAMPS_EMBED.includes(k));
    if (inconnues.length) {
        return { error: `${LIBELLES[champ]} ne connaît pas le champ « ${inconnues[0]} ». Champs acceptés : ${CHAMPS_EMBED.join(', ')}.` };
    }

    const propre = {};

    for (const champTexte of ['title', 'description', 'footer']) {
        const lu = lireTexte(valeur[champTexte], { libelle: `${LIBELLES[champ]} (${champTexte})`, max: LIMITES[champTexte] });
        if (lu.error) return lu;
        if (lu.value !== null) propre[champTexte] = lu.value;
    }

    if (valeur.color !== undefined && valeur.color !== null && valeur.color !== '') {
        if (typeof valeur.color !== 'string' || !COULEUR_HEX.test(valeur.color)) {
            return { error: `${LIBELLES[champ]} attend une couleur hexadécimale, par exemple #c86e8e.` };
        }
        propre.color = valeur.color;
    }

    // `avatar` est le mot-clé qui demande l'avatar du membre ; toute autre
    // valeur doit être une URL d'image, et seuls http(s) sont acceptés — un
    // `javascript:` n'a rien à faire dans une vignette.
    if (valeur.thumbnail !== undefined && valeur.thumbnail !== null && valeur.thumbnail !== '') {
        if (valeur.thumbnail !== 'avatar') {
            const lu = lireTexte(valeur.thumbnail, { libelle: `${LIBELLES[champ]} (thumbnail)`, max: LIMITES.url });
            if (lu.error) return lu;
            if (!URL_HTTP.test(lu.value)) {
                return { error: `${LIBELLES[champ]} attend « avatar » ou une adresse http(s) pour la vignette.` };
            }
        }
        propre.thumbnail = valeur.thumbnail;
    }

    if (valeur.image !== undefined && valeur.image !== null && valeur.image !== '') {
        const lu = lireTexte(valeur.image, { libelle: `${LIBELLES[champ]} (image)`, max: LIMITES.url });
        if (lu.error) return lu;
        if (!URL_HTTP.test(lu.value)) {
            return { error: `${LIBELLES[champ]} attend une adresse http(s) pour l'image.` };
        }
        propre.image = lu.value;
    }

    // Un embed sans le moindre champ n'afficherait rien : autant le traiter
    // comme une absence d'embed, ce que fait déjà `embedoff` côté bot.
    return { value: Object.keys(propre).length ? propre : null };
}

/** L'image : un style connu, une couleur et une phrase facultatives. */
function lireImage(valeur, champ) {
    if (valeur === undefined || valeur === null || valeur === '') return { value: null };
    if (typeof valeur !== 'object' || Array.isArray(valeur)) return { error: `${LIBELLES[champ]} doit être un objet.` };
    const inconnue = Object.keys(valeur).find(k => !['enabled', 'style', 'accent', 'text'].includes(k));
    if (inconnue) return { error: `${LIBELLES[champ]} ne connaît pas le champ « ${inconnue} ». Champs acceptés : enabled, style, accent, text.` };
    if (typeof valeur.style !== 'string' || !cards.estStyle(valeur.style)) return { error: `${LIBELLES[champ]} demande un style qui n'existe pas.` };
    if (valeur.accent && !cards.estCouleur(valeur.accent)) return { error: `${LIBELLES[champ]} attend une couleur hexadécimale, par exemple #c86e8e.` };
    const texte = lireTexte(valeur.text, { libelle: `${LIBELLES[champ]} (phrase)`, max: cards.ACCUEIL_TEXTE_MAX });
    if (texte.error) return { error: texte.error.replace(' : Discord refuserait de l\'envoyer', '') };
    // Éteinte, l'image garde ses réglages.
    return { value: { enabled: valeur.enabled !== false, style: valeur.style, accent: valeur.accent || null, text: texte.value } };
}

/**
 * Corps de requête (non fiable) → configuration prête à écrire, ou { error }.
 * Exportée pour être testée sans monter de serveur ni forger de session.
 */
function validateWelcomeConfig(body) {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        return { error: 'Le corps de la requête doit être un objet JSON.' };
    }

    const config = {};

    for (const champ of ['welcome_channel', 'leave_channel']) {
        const lu = lireSalon(body[champ], champ);
        if (lu.error) return lu;
        config[champ] = lu.value;
    }

    for (const champ of ['welcome_message', 'leave_message']) {
        const lu = lireTexte(body[champ], { libelle: LIBELLES[champ], max: LIMITES.message });
        if (lu.error) return lu;
        config[champ] = lu.value;
    }

    for (const champ of ['welcome_embed', 'leave_embed']) {
        const lu = lireEmbed(body[champ], champ);
        if (lu.error) return lu;
        config[champ] = lu.value;
    }

    for (const champ of ['welcome_image', 'leave_image']) {
        const lu = lireImage(body[champ], champ);
        if (lu.error) return lu;
        config[champ] = lu.value;
    }

    // Les deux interrupteurs restent tolérants : ils n'ont que deux états, et
    // n'importe quelle valeur se range dans l'un ou l'autre sans ambiguïté.
    config.welcome_enabled = body.welcome_enabled ? 1 : 0;
    config.leave_enabled = body.leave_enabled ? 1 : 0;

    return { value: config };
}

/** Ce qui empêcherait une image demandée de partir. Le message, lui, part toujours. */
function avertissements(req, images) {
    const voulues = images.filter(i => i.image && i.image.enabled !== false);
    if (!voulues.length) return [];
    if (!disponible()) return ['La machine qui héberge Quasar ne sait pas fabriquer d\'images : les messages partiront sans elles.'];
    const guild = req.app.get('discordClient')?.guilds?.cache?.get(req.params.guildId);
    const moi = guild?.members?.me;
    if (!moi) return [];
    const salons = new Set(voulues.map(i => guild.channels.cache.get(i.channel))
        .filter(c => c?.permissionsFor?.(moi)?.has(PermissionFlagsBits.AttachFiles) === false));
    return [...salons].map(c => `Il me manque la permission « Joindre des fichiers » dans #${c.name} : le message y partira sans son image.`);
}

const lireJson = (texte) => { try { return texte ? JSON.parse(texte) : null; } catch { return null; } };

router.get('/config', requireAuth, requireGuildAdmin, (req, res) => {
    const db = getDb();
    const config = db.prepare('SELECT * FROM welcome_config WHERE guild_id = ?').get(req.params.guildId);
    const membres = req.app.get('discordClient')?.guilds?.cache?.get(req.params.guildId)?.memberCount;
    if (!config) return res.json({ member_count: membres });
    const welcomeImage = lireJson(config.welcome_image), leaveImage = lireJson(config.leave_image);
    res.json({
        welcome_channel: config.welcome_channel,
        welcome_message: config.welcome_message,
        welcome_embed: lireJson(config.welcome_embed),
        welcome_image: welcomeImage,
        welcome_enabled: !!config.welcome_enabled,
        leave_channel: config.leave_channel,
        leave_message: config.leave_message,
        leave_embed: lireJson(config.leave_embed),
        leave_image: leaveImage,
        leave_enabled: !!config.leave_enabled,
        member_count: membres,
        warnings: avertissements(req, [{ image: welcomeImage, channel: config.welcome_channel }, { image: leaveImage, channel: config.leave_channel }])
    });
});

router.put('/config', requireAuth, requireGuildAdmin, (req, res) => {
    const verdict = validateWelcomeConfig(req.body);
    if (verdict.error) return res.status(400).json({ error: verdict.error });
    const d = verdict.value;

    const db = getDb();
    const guildId = req.params.guildId;
    const who = legal.fromRequest(req);
    // Écriture et lignes du journal de conservation (LCEN) dans la même
    // transaction : une ligne par texte publié qui change (bienvenue, départ),
    // aucune quand seuls le salon ou l'interrupteur bougent.
    db.transaction(() => {
        const before = {
            welcome: legal.snapshots.welcome(db, guildId, 'welcome'),
            leave: legal.snapshots.welcome(db, guildId, 'leave'),
        };
        db.prepare('INSERT OR IGNORE INTO welcome_config (guild_id) VALUES (?)').run(guildId);
        db.prepare(`UPDATE welcome_config SET
            welcome_channel = ?, welcome_message = ?, welcome_embed = ?, welcome_enabled = ?,
            leave_channel = ?, leave_message = ?, leave_embed = ?, leave_enabled = ?,
            welcome_image = ?, leave_image = ?
            WHERE guild_id = ?
        `).run(
            d.welcome_channel, d.welcome_message,
            d.welcome_embed ? JSON.stringify(d.welcome_embed) : null, d.welcome_enabled,
            d.leave_channel, d.leave_message,
            d.leave_embed ? JSON.stringify(d.leave_embed) : null, d.leave_enabled,
            d.welcome_image ? JSON.stringify(d.welcome_image) : null, d.leave_image ? JSON.stringify(d.leave_image) : null,
            guildId
        );
        for (const kind of ['welcome', 'leave']) {
            legal.recordChange(db, who, {
                contentId: guildId, contentType: `${kind}_message`,
                before: before[kind], after: legal.snapshots.welcome(db, guildId, kind),
            });
        }
    })();
    res.json({
        success: true,
        warnings: avertissements(req, [{ image: d.welcome_image, channel: d.welcome_channel }, { image: d.leave_image, channel: d.leave_channel }]),
    });
});

module.exports = router;
// Exposé à côté du routeur (même procédé que api/routes/erasure.js) : la
// validation se teste directement, sans session ni serveur HTTP.
module.exports.validateWelcomeConfig = validateWelcomeConfig;
