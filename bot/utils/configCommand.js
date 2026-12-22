const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { getDb } = require('../../api/services/database');
const legal = require('../../api/services/legalJournal');
const images = require('../images');
const {
    resolveVariables, lireReglages, fabriquerImage, envoyerMessage, peutJoindre, permissionAbsente,
} = require('./welcomeMessage');
const { enClair } = require('../modules/quotes/text');
const { getGuildTimezone } = require('../modules/scheduler');
const { contratAAccepter } = require('./contractGuard');
const { userError } = require('./errors');

/**
 * Factory pour créer une commande de config welcome/leave
 * Évite la duplication entre welcome.js et leave.js
 */
function createConfigCommand(opts) {
    const {
        name,               // 'welcome' | 'leave'
        description,        // Description de la commande
        emoji,              // '👋' | '🚪'
        color,              // 0xc86e8e | 0x6e8ec8
        defaultColor,       // '#c86e8e' | '#6e8ec8'
        channelCol,         // 'welcome_channel' | 'leave_channel'
        messageCol,         // 'welcome_message' | 'leave_message'
        embedCol,           // 'welcome_embed' | 'leave_embed'
        imageCol,           // 'welcome_image' | 'leave_image'
        enabledCol,         // 'welcome_enabled' | 'leave_enabled'
        defaultEmbedTitle,  // Titre par défaut de l'embed
        defaultEmbedDesc,   // Description par défaut de l'embed
        defaultTestMsg,     // Fonction (member) => string pour le message test par défaut
    } = opts;

    // Écrit le texte publié (message ou embed) et la ligne du journal de
    // conservation (LCEN) dans la même transaction. Le salon et l'interrupteur
    // sont des réglages techniques : ils passent à côté.
    function ecrireContenu(db, interaction, sql, params) {
        const guildId = interaction.guild.id;
        db.transaction(() => {
            const before = legal.snapshots.welcome(db, guildId, name);
            db.prepare(sql).run(...params);
            legal.recordChange(db, legal.fromInteraction(interaction), {
                contentId: guildId, contentType: `${name}_message`,
                before, after: legal.snapshots.welcome(db, guildId, name),
            });
        })();
    }

    return {
        data: new SlashCommandBuilder()
            .setName(name)
            .setDescription(description)
            .addSubcommand(sub => sub
                .setName('channel')
                .setDescription(`Définir le channel de ${name === 'welcome' ? 'bienvenue' : 'départ'}`)
                .addChannelOption(opt => opt.setName('channel').setDescription('Le channel').addChannelTypes(ChannelType.GuildText).setRequired(true))
            )
            .addSubcommand(sub => sub
                .setName('message')
                .setDescription(`Définir le message de ${name === 'welcome' ? 'bienvenue' : 'départ'}`)
                .addStringOption(opt => opt.setName('texte').setDescription('Variables : {user} {username} {server} {membercount}').setRequired(true))
            )
            .addSubcommand(sub => sub
                .setName('test')
                .setDescription(`Prévisualiser le message de ${name === 'welcome' ? 'bienvenue' : 'départ'}`)
            )
            .addSubcommand(sub => sub
                .setName('embed')
                .setDescription(`Activer un embed de ${name === 'welcome' ? 'bienvenue' : 'départ'} (avec avatar de l'utilisateur)`)
                .addStringOption(opt => opt.setName('titre').setDescription('Titre. Variables : {username} {server}').setRequired(false))
                .addStringOption(opt => opt.setName('description').setDescription('Description. Variables : {user} {username} {server} {membercount}').setRequired(false))
                .addStringOption(opt => opt.setName('couleur').setDescription(`Couleur hex (ex: ${defaultColor})`).setRequired(false))
            )
            .addSubcommand(sub => sub
                .setName('embedoff')
                .setDescription(`Retirer l'embed de ${name === 'welcome' ? 'bienvenue' : 'départ'}`)
            )
            .addSubcommand(sub => sub
                .setName('image')
                .setDescription(`Joindre au message de ${name === 'welcome' ? 'bienvenue' : 'départ'} une image avec la photo de la personne`)
                .addStringOption(opt => opt.setName('style').setDescription('Le style de l\'image').setRequired(true)
                    .addChoices(...Object.entries(images.cards.STYLES).map(([value, s]) => ({ name: s.nom, value }))))
                .addStringOption(opt => opt.setName('phrase').setDescription('La phrase écrite dessus. Variables : {username} {server} {membercount}')
                    .setMaxLength(images.cards.ACCUEIL_TEXTE_MAX).setRequired(false))
            )
            .addSubcommand(sub => sub
                .setName('imageoff')
                .setDescription(`Retirer l'image de ${name === 'welcome' ? 'bienvenue' : 'départ'}`)
            )
            .addSubcommand(sub => sub
                .setName('off')
                .setDescription(`Désactiver les messages de ${name === 'welcome' ? 'bienvenue' : 'départ'}`)
            )
            .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

        async execute(interaction) {
            const sub = interaction.options.getSubcommand();
            const db = getDb();
            const label = name === 'welcome' ? 'Welcome' : 'Leave';

            db.prepare('INSERT OR IGNORE INTO welcome_config (guild_id) VALUES (?)').run(interaction.guild.id);

            if (sub === 'channel') {
                const channel = interaction.options.getChannel('channel');
                db.prepare(`UPDATE welcome_config SET ${channelCol} = ?, ${enabledCol} = 1 WHERE guild_id = ?`)
                    .run(channel.id, interaction.guild.id);

                await interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle(`${emoji} ${label} configuré`)
                        .setColor(color)
                        .setDescription(`Les messages seront envoyés dans ${channel}.`)
                        .setTimestamp()]
                });

            } else if (sub === 'message') {
                const texte = interaction.options.getString('texte');
                ecrireContenu(db, interaction, `UPDATE welcome_config SET ${messageCol} = ? WHERE guild_id = ?`,
                    [texte, interaction.guild.id]);

                await interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle(`${emoji} Message mis à jour`)
                        .setColor(color)
                        .setDescription(`**Aperçu :** ${resolveVariables(texte, interaction.member)}`)
                        .setTimestamp()]
                });

            } else if (sub === 'test') {
                const config = db.prepare('SELECT * FROM welcome_config WHERE guild_id = ?').get(interaction.guild.id);

                if (!config?.[channelCol]) {
                    return userError(interaction, {
                        title: 'Aucun salon configuré',
                        cause: `Le module **${name}** n'a pas encore de salon de destination.`,
                        action: `Définissez-le avec \`/${name} channel #salon\`.`,
                    });
                }

                const channel = interaction.guild.channels.cache.get(config[channelCol]);
                if (!channel) {
                    return userError(interaction, {
                        title: 'Salon introuvable',
                        cause: 'Le salon configuré a été supprimé, ou je n\'y ai plus accès.',
                        action: `Reconfigurez-le avec \`/${name} channel\`.`,
                    });
                }

                // Fabriquer l'image peut dépasser les trois secondes laissées par Discord.
                await interaction.deferReply({ ephemeral: true });
                const { sansImage } = await envoyerMessage(name, config, interaction.member, channel, defaultTestMsg(interaction.member));
                await interaction.editReply({ content: sansImage ? `⚠️ Message de test envoyé, mais sans son image : ${sansImage}.` : '✅ Message de test envoyé !' });

            } else if (sub === 'embed') {
                const titre = interaction.options.getString('titre') || defaultEmbedTitle;
                const description = interaction.options.getString('description') || defaultEmbedDesc;
                const couleur = interaction.options.getString('couleur') || defaultColor;

                const embedConfig = { title: titre, description, color: couleur, thumbnail: 'avatar' };
                ecrireContenu(db, interaction, `UPDATE welcome_config SET ${embedCol} = ? WHERE guild_id = ?`,
                    [JSON.stringify(embedConfig), interaction.guild.id]);

                const previewEmbed = {
                    title: resolveVariables(titre, interaction.member),
                    description: resolveVariables(description, interaction.member),
                    color: parseInt(couleur.replace('#', ''), 16),
                    thumbnail: { url: interaction.user.displayAvatarURL({ size: 128 }) }
                };

                await interaction.reply({ content: `✅ Embed de ${name === 'welcome' ? 'bienvenue' : 'départ'} configuré ! Aperçu :`, embeds: [previewEmbed] });

            } else if (sub === 'embedoff') {
                ecrireContenu(db, interaction, `UPDATE welcome_config SET ${embedCol} = NULL WHERE guild_id = ?`,
                    [interaction.guild.id]);
                await interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle(`${emoji} Embed retiré`)
                        .setColor(color)
                        .setDescription('Le message repassera en texte simple.')
                        .setTimestamp()]
                });

            } else if (sub === 'image') {
                const contrat = contratAAccepter(interaction.user.id, 'ces images sont couvertes');
                if (contrat) return userError(interaction, contrat);
                if (!images.disponible()) {
                    return userError(interaction, {
                        title: 'Images indisponibles',
                        cause: 'La machine qui héberge Quasar ne sait pas fabriquer d\'images : système 32 bits, ou module d\'images absent.',
                        action: `Un embed avec la photo de la personne reste possible : \`/${name} embed\`.`,
                    });
                }

                const config = db.prepare('SELECT * FROM welcome_config WHERE guild_id = ?').get(interaction.guild.id);
                const avant = lireReglages(config[imageCol]);
                const style = interaction.options.getString('style');
                const saisie = interaction.options.getString('phrase');
                // Sans phrase, celle déjà réglée reste ; la couleur allait avec le style précédent.
                const text = saisie ? enClair(saisie, interaction.guild, getGuildTimezone(interaction.guild.id)) || null : avant?.text ?? null;
                if (text && text.length > images.cards.ACCUEIL_TEXTE_MAX) {
                    return userError(interaction, {
                        title: 'Phrase trop longue',
                        cause: `Une fois les noms de salons et de rôles écrits en entier, elle dépasse ${images.cards.ACCUEIL_TEXTE_MAX} caractères.`,
                        action: 'Raccourcissez-la, puis relancez la commande.',
                    });
                }
                const reglages = { enabled: true, style, accent: avant?.style === style ? avant.accent ?? null : null, text };

                await interaction.deferReply();
                ecrireContenu(db, interaction, `UPDATE welcome_config SET ${imageCol} = ? WHERE guild_id = ?`,
                    [JSON.stringify(reglages), interaction.guild.id]);

                const lignes = [`✅ Image de ${name === 'welcome' ? 'bienvenue' : 'départ'} activée. La phrase et la couleur se règlent aussi depuis le dashboard.`];
                const channel = interaction.guild.channels.cache.get(config[channelCol]);
                if (!config[enabledCol] || !channel) lignes.push(`⚠️ Les messages de ${name === 'welcome' ? 'bienvenue' : 'départ'} sont arrêtés : \`/${name} channel\` les active.`);
                else if (!peutJoindre(channel)) lignes.push(`⚠️ Le message partira sans son image : ${permissionAbsente(channel)}.`);
                // L'aperçu est un plus : le réglage est déjà enregistré, son échec n'est pas une erreur.
                const apercu = await fabriquerImage(name, reglages, interaction.member).catch(() => null);
                await interaction.editReply({ content: lignes.join('\n'), files: apercu ? [apercu] : [] });

            } else if (sub === 'imageoff') {
                // Le style et la phrase restent, pour la prochaine fois.
                const avant = lireReglages(db.prepare(`SELECT ${imageCol} AS image FROM welcome_config WHERE guild_id = ?`).get(interaction.guild.id).image);
                ecrireContenu(db, interaction, `UPDATE welcome_config SET ${imageCol} = ? WHERE guild_id = ?`,
                    [avant ? JSON.stringify({ ...avant, enabled: false }) : null, interaction.guild.id]);
                await interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle(`${emoji} Image retirée`)
                        .setColor(color)
                        .setDescription('Le message part de nouveau sans image.')
                        .setTimestamp()]
                });

            } else if (sub === 'off') {
                db.prepare(`UPDATE welcome_config SET ${enabledCol} = 0 WHERE guild_id = ?`).run(interaction.guild.id);
                await interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setTitle(`${emoji} ${label} désactivé`)
                        .setColor(0xe74c3c)
                        .setDescription(`Les messages de ${name === 'welcome' ? 'bienvenue' : 'départ'} ont été désactivés.`)
                        .setTimestamp()]
                });
            }
        }
    };
}

module.exports = { createConfigCommand };
