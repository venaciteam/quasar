const { PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const images = require('../images');
const { nettoyer } = require('../modules/quotes/text');
const { dateLongue } = require('../modules/scheduler');

/**
 * Remplace les variables dans un message/embed de bienvenue ou départ
 */
function resolveVariables(text, member) {
    if (!text) return text;
    return text
        .replace(/\{user\}/g, `<@${member.id}>`)
        .replace(/\{username\}/g, member.user.username)
        .replace(/\{server\}/g, member.guild.name)
        .replace(/\{membercount\}/g, member.guild.memberCount);
}

/**
 * Construit un embed Discord à partir de la config stockée en DB
 */
function buildEmbed(embedConfig, member) {
    if (!embedConfig) return null;
    const cfg = typeof embedConfig === 'string' ? JSON.parse(embedConfig) : embedConfig;

    const embed = { type: 'rich' };

    if (cfg.color) embed.color = parseInt(cfg.color.replace('#', ''), 16);
    if (cfg.title) embed.title = resolveVariables(cfg.title, member);
    if (cfg.description) embed.description = resolveVariables(cfg.description, member);
    if (cfg.footer) embed.footer = { text: resolveVariables(cfg.footer, member) };
    if (cfg.thumbnail === 'avatar') {
        embed.thumbnail = { url: member.user.displayAvatarURL({ size: 128 }) };
    } else if (cfg.thumbnail) {
        embed.thumbnail = { url: cfg.thumbnail };
    }
    if (cfg.image) embed.image = { url: cfg.image };

    return embed;
}

/** Réglages de l'image ({ style, accent, text }), ou null. Une valeur illisible vaut « pas d'image ». */
function lireImage(json) {
    if (!json) return null;
    try {
        const image = JSON.parse(json);
        return image && images.cards.estStyle(image.style) ? image : null;
    } catch {
        return null;
    }
}

/** Ce que dit la carte : les mêmes textes que l'aperçu du dashboard, cf. cards.js. */
function contenuImage(kind, reglages, member) {
    return images.cards.contenuAccueil(kind, {
        texte: reglages.text,
        nom: nettoyer(member.displayName || member.user.username || '').trim() || member.user.username || 'Membre',
        serveur: nettoyer(member.guild.name),
        membres: member.guild.memberCount,
        date: dateLongue(new Date(), member.guild.id),
    });
}

async function fabriquerImage(kind, reglages, member) {
    const contenu = contenuImage(kind, reglages, member);
    const { image, extension } = await images.fabriquerCarte({
        ...contenu,
        photoUrl: member.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true }),
    }, { style: reglages.style, accent: reglages.accent });
    return { attachment: image, name: `${kind === 'welcome' ? 'bienvenue' : 'depart'}.${extension}`, description: `${contenu.nom} : ${contenu.texte}` };
}

/**
 * Le message complet de bienvenue ou de départ : texte, embed, image, selon ce qui est réglé.
 *
 * L'image s'ajoute au reste et n'en est jamais la condition. Permission absente, système
 * qui ne sait pas dessiner, vague d'arrivées qui sature la file : le message part sans
 * elle. Si elle était seule, sa phrase la remplace.
 *
 * @param {'welcome'|'leave'} kind
 * @param {object} config  ligne de welcome_config
 * @returns {Promise<object|null>} null quand rien n'est réglé
 */
async function composerMessage(kind, config, member, channel) {
    const envoi = {};
    const content = resolveVariables(config[`${kind}_message`], member);
    const embed = buildEmbed(config[`${kind}_embed`], member);
    if (content) envoi.content = content;
    if (embed) envoi.embeds = [embed];

    const reglages = lireImage(config[`${kind}_image`]);
    if (reglages) {
        try {
            const moi = member.guild.members.me;
            if (moi && channel.permissionsFor(moi)?.has(PermissionFlagsBits.AttachFiles) === false) throw new Error('permission « Joindre des fichiers » absente');
            const fichier = await fabriquerImage(kind, reglages, member);
            envoi.files = [fichier];
            if (embed) embed.image = { url: `attachment://${fichier.name}` };
        } catch (err) {
            console.warn(`[Quasar] Message ${kind} envoyé sans son image :`, err.message);
            if (!content && !embed) {
                const { nom, texte } = contenuImage(kind, reglages, member);
                envoi.content = `**${escapeMarkdown(nom)}** : ${texte}`;
                // Le nom et la phrase deviennent un message : ils ne doivent notifier personne.
                envoi.allowedMentions = { parse: [] };
            }
        }
    }
    return Object.keys(envoi).length ? envoi : null;
}

module.exports = { resolveVariables, buildEmbed, lireImage, fabriquerImage, composerMessage };
