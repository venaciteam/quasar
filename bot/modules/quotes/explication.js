// ═══════════════════════════════════════════════════════════════
//  Citations — le message qui explique comment s'en servir
//
//  Publié par le bot dans le salon des citations, à la demande de l'administration :
//  tout le monde lit la même consigne, avec un exemple au style du serveur. L'exemple
//  est signé par le bot, jamais par une personne.
// ═══════════════════════════════════════════════════════════════

const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const images = require('../../images');
const { nettoyer } = require('./text');

const EXEMPLE = 'Je ne suis pas en retard, c’est la réunion qui est en avance.';

/**
 * @param {import('discord.js').Guild} guild
 * @param {object} row   réglages du serveur (style, couleur)
 * @param {string} date  date du jour, déjà écrite dans le fuseau du serveur
 */
async function composerExplication(guild, row, date) {
    const style = images.cards.STYLES[row.style] || images.cards.STYLES[images.cards.STYLE_PAR_DEFAUT];
    const embed = new EmbedBuilder()
        .setTitle('💬 Comment ajouter une citation')
        .setColor(row.accent || style.accent)
        .setDescription(
            'Dans ce salon, chaque phrase devient une image. La photo, le nom, la date et les guillemets s\'ajoutent tout seuls : '
            + '**il suffit d\'écrire la phrase.** Le message d\'origine disparaît, l\'image le remplace.')
        .addFields(
            { name: 'Citer quelqu\'un', value: `Écrivez la phrase, puis mentionnez la personne à la fin (ou au début) :\n> ${EXEMPLE} \`@pseudo\`` },
            { name: 'Se citer', value: 'Écrivez la phrase, sans mention.' },
            { name: 'Commenter une citation', value: 'Utilisez « Répondre » : les réponses restent des messages ordinaires, comme les liens et les fichiers.' },
            { name: 'Retirer une citation', value: 'Le bouton « Retirer », sous l\'image, marche pour la personne citée, pour celle qui a ajouté la citation et pour la modération.' },
        )
        .setFooter({ text: `${images.cards.TEXTE_MAX} caractères au plus par citation` });
    // La mention d'exemple n'en est pas une, mais rien ici ne doit pouvoir notifier.
    const envoi = { embeds: [embed], allowedMentions: { parse: [] } };
    if (!images.disponible()) return envoi;

    const moi = guild.members.me;
    const serveur = nettoyer(guild.name);
    const { image, extension } = await images.fabriquerCarte({
        texte: images.cards.entreGuillemets(EXEMPLE), nom: nettoyer(moi.displayName).trim() || 'Quasar', serveur,
        date, detail: date, legende: serveur, rubrique: 'Citation',
        photoUrl: moi.displayAvatarURL({ extension: 'png', size: 512, forceStatic: true }),
    }, { style: row.style, accent: row.accent });
    envoi.files = [new AttachmentBuilder(image, { name: `exemple.${extension}`, description: `Exemple de citation : ${EXEMPLE}` })];
    embed.setImage(`attachment://exemple.${extension}`);
    return envoi;
}

module.exports = { composerExplication };
