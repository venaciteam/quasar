// ═══════════════════════════════════════════════════════════════
//  Citations
//
//  Dans le salon choisi, une phrase écrite devient une image signée. Le message
//  d'origine disparaît une fois l'image en ligne, jamais avant : en cas d'échec, la
//  phrase est toujours là.
//
//  ─── Ce qui reste un message ordinaire ───
//  Les réponses (on commente une citation sans en créer une), les messages avec une
//  pièce jointe ou un lien (l'effacer les perdrait), les fils, et tout ce que Discord
//  ou un robot publie.
//
//  ─── Ce qui est conservé ───
//  Ni la phrase, ni la liste des citations : elles vivent dans Discord. Le bouton
//  « Retirer » porte lui-même les deux identifiants dont il a besoin, ce qui le fait
//  aussi fonctionner après un redémarrage. Seul le journal de conservation légal
//  consigne une ligne par ajout et par retrait, sans le texte (LCEN : contenu rédigé
//  par une personne et publié par le robot).
// ═══════════════════════════════════════════════════════════════

const {
    ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageType,
    PermissionFlagsBits, escapeMarkdown,
} = require('discord.js');
const images = require('../../images');
const { getDb } = require('../../../api/services/database');
const legal = require('../../../api/services/legalJournal');
const { isSuspended } = require('../../utils/suspension');
const { getGuildTimezone } = require('../scheduler');
const { lireCitation, nettoyer, REFUS } = require('./text');
const config = require('./config');
const { composerExplication } = require('./explication');

const EN_COURS_MAX = 5;
const AVIS_MS = 15_000;
const UNKNOWN_MESSAGE = 10008;
const UNKNOWN_MEMBER = 10007;
const UNKNOWN_USER = 10013;

// Citations en préparation, par serveur : un serveur qui en colle cinquante d'un coup
// ne doit pas remplir la file d'images de tous les autres.
const enCours = new Map();

// Messages remplacés par une image. L'événement de suppression les écarte : sans cela,
// chaque citation produirait un « Message supprimé » dans les journaux du serveur.
const remplaces = new Set();
const estRemplace = messageId => remplaces.has(messageId);

const problemesSignales = new Set();

const customId = (citeId, ajoutId) => `quote_remove_${citeId}_${ajoutId}`;

function dateLongue(date, guildId) {
    return date
        .toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: getGuildTimezone(guildId) })
        .replace(/^1 /, '1er ');
}

/** Publie la consigne dans le salon des citations, que la fonction soit activée ou non. */
async function envoyerExplication(channel) {
    const { guild } = channel;
    return channel.send(await composerExplication(guild, config.lireConfig(guild.id), dateLongue(new Date(), guild.id)));
}

const avisAffiches = new Set();

/** Explique dans le salon pourquoi rien n'a été créé, puis s'efface. */
async function prevenir(message, texte) {
    // Le même avis n'est pas répété tant qu'il est à l'écran.
    const cle = `${message.channelId}:${texte}`;
    if (avisAffiches.has(cle)) return;
    avisAffiches.add(cle);
    const avis = await message.reply({ content: texte, allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
    setTimeout(() => {
        avisAffiches.delete(cle);
        avis?.delete().catch(() => {});
    }, AVIS_MS).unref?.();
}

/**
 * La personne citée, si elle peut voir le salon. Sinon null : elle n'aurait aucun moyen
 * de retirer sa citation, ni même de savoir qu'elle existe.
 */
async function personneCitee(message, id) {
    if (id === message.author.id && message.member) return message.member;
    let membre;
    try {
        membre = await message.guild.members.fetch(id);
    } catch (err) {
        if (err.code === UNKNOWN_MEMBER || err.code === UNKNOWN_USER) return null;
        throw err;
    }
    return message.channel.permissionsFor(membre)?.has(PermissionFlagsBits.ViewChannel) ? membre : null;
}

async function composer(message, lu, membre, row) {
    // Nom et photo tels que ce serveur les affiche.
    const personne = {
        nom: nettoyer(membre.displayName || '').trim() || membre.user?.username || 'Membre',
        photoUrl: membre.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true }),
    };
    const date = dateLongue(message.createdAt, message.guildId);
    const citation = images.cards.entreGuillemets(lu.texte);
    const envoi = {
        content: `Citation de <@${lu.citeId}>` + (lu.citeId === message.author.id ? '' : `, ajoutée par <@${message.author.id}>`),
        // Personne n'est notifié ici : une mention dans le message d'origine l'a déjà fait.
        allowedMentions: { parse: [] },
        components: [new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(customId(lu.citeId, message.author.id)).setLabel('Retirer').setStyle(ButtonStyle.Secondary),
        )],
    };

    if (!images.disponible()) {
        envoi.embeds = [new EmbedBuilder()
            .setColor(row.accent || (images.cards.STYLES[row.style] || images.cards.STYLES[images.cards.STYLE_PAR_DEFAUT]).accent)
            .setAuthor({ name: personne.nom, iconURL: personne.photoUrl })
            .setDescription(`## ${escapeMarkdown(images.cards.entreGuillemets(lu.alternatif.replace(/\n/g, ' ')))}`)
            .setFooter({ text: date })];
        return envoi;
    }

    const serveur = nettoyer(message.guild.name);
    const { image, extension } = await images.fabriquerCarte({
        texte: citation, nom: personne.nom, serveur, date, detail: date, legende: serveur, rubrique: 'Citation',
        photoUrl: personne.photoUrl, emojiUrls: lu.emojiUrls,
    }, { style: row.style, accent: row.accent });
    envoi.files = [new AttachmentBuilder(image, {
        name: `citation.${extension}`,
        description: `${images.cards.entreGuillemets(lu.alternatif)} ${personne.nom}, ${date}`.slice(0, 1024),
    })];
    return envoi;
}

/** Publie l'image, puis retire l'original. */
async function publier(message, lu, row) {
    const membre = await personneCitee(message, lu.citeId);
    if (!membre) return prevenir(message, REFUS.absent());
    const envoi = await composer(message, lu, membre, row);
    const carte = await message.channel.send(envoi);

    remplaces.add(message.id);
    setTimeout(() => remplaces.delete(message.id), 60_000).unref?.();
    try {
        await message.delete();
    } catch (err) {
        // Refus net de Discord : l'original est toujours là, ou il a disparu pendant le
        // dessin, retiré par son auteur ou par la modération. Dans les deux cas l'image
        // n'a pas sa place. Une coupure réseau, elle, ne dit pas si la suppression a eu
        // lieu : garder les deux vaut mieux que risquer de tout perdre.
        if (typeof err.code !== 'number') {
            console.warn('[Quasar Citations] Suppression de l\'original incertaine :', err.message);
        } else {
            remplaces.delete(message.id);
            await carte.delete().catch(() => {});
            if (err.code === UNKNOWN_MESSAGE) return;
            throw err;
        }
    }

    try {
        legal.record(getDb(), legal.fromInteraction({ user: message.author }), {
            contentId: `${message.guildId}:${carte.id}`, contentType: 'quote', operation: 'create',
        });
    } catch (err) {
        console.error('[Quasar Citations] Journal de conservation non écrit :', err.message);
    }
}

/** Point d'entrée, appelé pour chaque message (cf. bot/events/messageCreateQuotes.js). */
async function traiterMessage(message) {
    const row = message?.guildId && config.configDuSalon(message.guildId, message.channelId);
    if (!row || !message.guild) return;

    if (message.type !== MessageType.Default || message.author.bot || message.webhookId) return;
    if (message.attachments?.size || message.stickers?.size || message.poll || message.messageSnapshots?.size) return;
    if (isSuspended(message.guildId)) return;

    const manquantes = config.permissionsManquantes(message.channel);
    if (manquantes.length) {
        // Une fois par serveur et par démarrage ; le dashboard, lui, l'affiche toujours.
        if (!problemesSignales.has(message.guildId)) {
            problemesSignales.add(message.guildId);
            console.warn(`[Quasar Citations] Permissions manquantes sur ${message.guildId} : ${manquantes.join(', ')}.`);
        }
        return;
    }

    const lu = lireCitation(message, getGuildTimezone(message.guildId));
    if (!lu) return;
    if (lu.refus) return prevenir(message, lu.refus);

    const deja = enCours.get(message.guildId) || 0;
    if (deja >= EN_COURS_MAX) {
        return prevenir(message, 'Trop de citations sont arrivées en même temps, celle-ci n\'a pas été transformée. Elle peut être renvoyée dans un instant.');
    }
    enCours.set(message.guildId, deja + 1);
    try {
        await publier(message, lu, row);
    } finally {
        const reste = enCours.get(message.guildId) - 1;
        if (reste > 0) enCours.set(message.guildId, reste); else enCours.delete(message.guildId);
    }
}

module.exports = { traiterMessage, envoyerExplication, estRemplace, customId, ...config };
