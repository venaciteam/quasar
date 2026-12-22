const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { cards } = require('../images');
const { lireConfig, enregistrerConfig, estSalonPiege, permissionsManquantes, envoyerExplication } = require('../modules/quotes');
const { userError } = require('../utils/errors');
const { isContractRequired, hasAcceptedCurrent } = require('../../api/services/contract');

const reponse = (titre, description) => ({
    embeds: [new EmbedBuilder().setTitle(titre).setColor(0xDE3163).setDescription(description)],
});

const permissionsRefusees = (channel, manquantes) => ({
    title: 'Permissions manquantes',
    cause: `Dans ${channel}, il me manque : ${manquantes.join(', ')}.`,
    action: 'Accordez-les à mon rôle dans ce salon, puis relancez la commande.',
});

module.exports = {
    data: new SlashCommandBuilder()
        .setName('citations')
        .setDescription('Configurer le salon où les phrases deviennent des images')
        .addSubcommand(sub => sub
            .setName('salon')
            .setDescription('Choisir le salon des citations et l\'activer')
            .addChannelOption(opt => opt.setName('salon').setDescription('Le salon').addChannelTypes(ChannelType.GuildText).setRequired(true)))
        .addSubcommand(sub => sub
            .setName('style')
            .setDescription('Choisir l\'apparence des images')
            .addStringOption(opt => opt.setName('style').setDescription('Le style').setRequired(true)
                .addChoices(...Object.entries(cards.STYLES).map(([value, s]) => ({ name: s.nom, value })))))
        .addSubcommand(sub => sub.setName('explication').setDescription('Envoyer dans le salon des citations un message qui explique comment faire'))
        .addSubcommand(sub => sub.setName('off').setDescription('Arrêter les citations'))
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

    async execute(interaction) {
        const guildId = interaction.guild.id;
        const sub = interaction.options.getSubcommand();

        // Sur l'instance publique, le contrat couvre cette fonction depuis sa version 1.2 :
        // l'activer d'ici ne doit pas contourner son acceptation. Arrêter reste possible.
        if (sub !== 'off' && isContractRequired() && !hasAcceptedCurrent(interaction.user.id)) {
            return userError(interaction, {
                title: 'Contrat à accepter',
                cause: 'Sur cette instance, les citations sont couvertes par la dernière version du contrat de sous-traitance, que vous n\'avez pas encore acceptée.',
                action: 'Connectez-vous au dashboard avec un compte administrateur du serveur : le contrat s\'y affiche. Relancez ensuite la commande.',
            });
        }

        if (sub === 'salon') {
            const channel = interaction.options.getChannel('salon');
            if (estSalonPiege(guildId, channel.id)) {
                return userError(interaction, {
                    title: 'Salon déjà pris',
                    cause: 'C\'est le salon piège : toute personne qui y écrit est sanctionnée.',
                    action: 'Choisissez un autre salon pour les citations.',
                });
            }
            const manquantes = permissionsManquantes(channel);
            if (manquantes.length) {
                return userError(interaction, permissionsRefusees(channel, manquantes));
            }
            enregistrerConfig(guildId, { enabled: 1, channel_id: channel.id });
            return interaction.reply(reponse('💬 Citations activées',
                `Chaque phrase écrite dans ${channel} devient une image, et le message d'origine disparaît.\n\n`
                + 'Pour citer quelqu\'un d\'autre, ajoutez sa mention **au début ou à la fin** du message.\n'
                + 'Les réponses et les messages avec un lien ou une pièce jointe restent des messages ordinaires.\n\n'
                + '`/citations explication` envoie la consigne dans le salon, pour tout le monde.'));
        }

        if (sub === 'style') {
            const style = interaction.options.getString('style');
            // La couleur choisie allait avec le style précédent : retour à celle d'origine.
            enregistrerConfig(guildId, { style, accent: null });
            return interaction.reply(reponse('🎨 Style enregistré', `Les prochaines citations utiliseront **${cards.STYLES[style].nom}**. La couleur se règle depuis le dashboard.`));
        }

        if (sub === 'explication') {
            const config = lireConfig(guildId);
            const channel = config.channel_id && interaction.guild.channels.cache.get(config.channel_id);
            if (!channel) {
                return userError(interaction, {
                    title: 'Aucun salon de citations',
                    cause: 'Le message d\'explication part dans le salon des citations, et aucun n\'est choisi.',
                    action: 'Choisissez-le dans la page « Citations » du dashboard : il s\'enregistre même sans activer la fonction.',
                });
            }
            const manquantes = permissionsManquantes(channel);
            if (manquantes.length) return userError(interaction, permissionsRefusees(channel, manquantes));
            // Fabriquer l'exemple peut dépasser les trois secondes laissées par Discord.
            await interaction.deferReply({ ephemeral: true });
            await envoyerExplication(channel);
            return interaction.editReply(reponse('💬 Explication envoyée', `Le message est dans ${channel}. L'épingler le garde sous la main.`
                + (config.enabled ? '' : '\n\nLes citations sont encore **arrêtées** : elles s\'activent depuis le dashboard, ou avec `/citations salon`.')));
        }

        if (!lireConfig(guildId).enabled) return interaction.reply({ ...reponse('💬 Citations', 'Elles sont déjà arrêtées.'), ephemeral: true });
        enregistrerConfig(guildId, { enabled: 0 });
        return interaction.reply(reponse('💬 Citations arrêtées', 'Les messages du salon ne sont plus transformés. Les citations déjà publiées restent en place, avec leur bouton « Retirer ».'));
    },
};
