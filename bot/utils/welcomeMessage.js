const { PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const images = require('../images');
const { nettoyer } = require('../modules/quotes/text');
const { dateLongue } = require('../modules/scheduler');

/** Le nom que le serveur affiche. */
const nomAffiche = member => nettoyer(member.displayName || member.user.username || '').trim() || member.user.username || 'Membre';

/**
 * Remplace les variables dans un message/embed de bienvenue ou départ
 *
 * @param {string} [user]  ce que devient {user} : une mention, sauf là où Discord
 *                         n'en affiche pas (titre et pied d'un embed), qui reçoit le nom
 */
function resolveVariables(text, member, user = `<@${member.id}>`) {
    if (!text) return text;
    return text
        // Fonction, pas chaîne : un nom qui contient « $& » serait interprété.
        .replace(/\{user\}/g, () => user)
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
    if (cfg.title) embed.title = resolveVariables(cfg.title, member, escapeMarkdown(nomAffiche(member), { maskedLink: true }));
    if (cfg.description) embed.description = resolveVariables(cfg.description, member);
    if (cfg.footer) embed.footer = { text: resolveVariables(cfg.footer, member, nomAffiche(member)) };
    if (cfg.thumbnail === 'avatar') {
        embed.thumbnail = { url: member.user.displayAvatarURL({ size: 128 }) };
    } else if (cfg.thumbnail) {
        embed.thumbnail = { url: cfg.thumbnail };
    }
    if (cfg.image) embed.image = { url: cfg.image };

    return embed;
}

/** Réglages enregistrés de l'image, activée ou non, ou null. */
function lireReglages(json) {
    if (!json) return null;
    try {
        const image = JSON.parse(json);
        return image && images.cards.estStyle(image.style) ? image : null;
    } catch {
        return null;
    }
}

/** Ce que dit la carte : les mêmes textes que l'aperçu du dashboard, cf. cards.js. */
function contenuImage(kind, reglages, member, nom) {
    return images.cards.contenuAccueil(kind, {
        texte: reglages.text,
        nom,
        serveur: nettoyer(member.guild.name),
        membres: member.guild.memberCount,
        date: dateLongue(new Date(), member.guild.id),
    });
}

async function fabriquerImage(kind, reglages, member) {
    const contenu = contenuImage(kind, reglages, member, nomAffiche(member));
    const { image, extension } = await images.fabriquerCarte({
        ...contenu,
        photoUrl: member.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true }),
    }, { style: reglages.style, accent: reglages.accent });
    return {
        attachment: image,
        name: `${kind === 'welcome' ? 'bienvenue' : 'depart'}.${extension}`,
        // Au-delà de 1024 caractères, Discord refuserait l'envoi entier, texte compris.
        description: `${contenu.nom} : ${contenu.texte}`.slice(0, 1024),
    };
}

const peutJoindre = channel => channel.permissionsFor?.(channel.guild?.members?.me)?.has(PermissionFlagsBits.AttachFiles) !== false;
const permissionAbsente = channel => `il me manque la permission « Joindre des fichiers » dans ${channel}`;

// ─── Places ─────────────────────────────────────────────────────────────────
//
// Un raid fait arriver des centaines de comptes en quelques secondes, et Discord ne
// laisse partir qu'un message par seconde environ. Une place est gardée jusqu'à
// l'ENVOI : les images ne s'empilent pas en mémoire, et un serveur sous raid ne prive
// pas les autres des leurs. Au-delà, les messages partent sans image.
const IMAGES_PAR_SERVEUR = 3;
const places = new Map();

function prendrePlace(guildId) {
    const prises = places.get(guildId) || 0;
    if (prises >= IMAGES_PAR_SERVEUR) return false;
    places.set(guildId, prises + 1);
    return true;
}
function rendrePlace(guildId) {
    const reste = places.get(guildId) - 1;
    if (reste > 0) places.set(guildId, reste); else places.delete(guildId);
}

// Une ligne par minute et par serveur : pendant un raid, le journal reste lisible.
const signales = new Map();
function signaler(guildId, kind, raison) {
    if (Date.now() - (signales.get(guildId) || 0) < 60_000) return;
    signales.set(guildId, Date.now());
    console.warn(`[Quasar] Message ${kind} envoyé sans son image sur ${guildId} : ${raison}.`);
}

/**
 * Envoie le message de bienvenue ou de départ : texte, embed, image, selon ce qui est réglé.
 *
 * L'image REMPLACE l'embed : tous deux montrent la photo, le nom et une phrase. Elle
 * n'est jamais la condition du message : quand elle est impossible, l'embed reprend sa
 * place, et à défaut de texte et d'embed, sa phrase part en message.
 *
 * @param {'welcome'|'leave'} kind
 * @param {object} config   ligne de welcome_config
 * @param {string} [defaut] texte envoyé quand rien n'est réglé (commandes de test)
 * @returns {Promise<{ envoye: boolean, sansImage: string|null }>} `sansImage` : la raison
 */
async function envoyerMessage(kind, config, member, channel, defaut = null) {
    const guildId = member.guild.id;
    const content = resolveVariables(config[`${kind}_message`], member);
    const embed = buildEmbed(config[`${kind}_embed`], member);
    const envoi = {};
    if (content) envoi.content = content;
    if (embed) envoi.embeds = [embed];

    const reglages = lireReglages(config[`${kind}_image`]);
    let place = false, sansImage = null;
    try {
        if (reglages && reglages.enabled !== false) {
            if (!peutJoindre(channel)) sansImage = permissionAbsente(channel);
            else if (!(place = prendrePlace(guildId))) sansImage = 'trop d\'images sont demandées en même temps';
            else {
                try {
                    envoi.files = [await fabriquerImage(kind, reglages, member)];
                    delete envoi.embeds;
                } catch (err) {
                    sansImage = `sa fabrication a échoué (${err.message})`;
                }
            }
            if (sansImage) {
                signaler(guildId, kind, sansImage);
                if (!content && !embed) {
                    // Le nom d'utilisateur, pas le surnom : libre, celui-ci peut contenir un
                    // lien déguisé, que le bot publierait en son nom.
                    const { nom, texte } = contenuImage(kind, reglages, member, escapeMarkdown(member.user.username || 'membre'));
                    envoi.content = `**${nom}** : ${texte}`;
                    envoi.allowedMentions = { parse: [] };
                }
            }
        }
        if (!Object.keys(envoi).length) {
            if (!defaut) return { envoye: false, sansImage };
            envoi.content = defaut;
        }
        await channel.send(envoi);
        return { envoye: true, sansImage };
    } finally {
        if (place) rendrePlace(guildId);
    }
}

module.exports = { resolveVariables, buildEmbed, lireReglages, fabriquerImage, envoyerMessage, peutJoindre, permissionAbsente };
