const { EmbedBuilder } = require('discord.js');
const { getDb } = require('../../api/services/database');
const { composerMessage } = require('../utils/welcomeMessage');
const { sendLog } = require('../utils/logger');

module.exports = {
    name: 'guildMemberRemove',
    once: false,
    async execute(member) {
        const db = getDb();
        const config = db.prepare('SELECT * FROM welcome_config WHERE guild_id = ?').get(member.guild.id);

        // Log membre quitte
        const logEmbed = new EmbedBuilder()
            .setTitle('📤 Membre parti')
            .setColor(0xe74c3c)
            .setThumbnail(member.user.displayAvatarURL({ size: 64 }))
            .addFields(
                { name: 'Membre', value: `${member.user.tag}`, inline: true },
                { name: 'Membres', value: `${member.guild.memberCount}`, inline: true }
            )
            .setTimestamp();
        await sendLog(member.guild, 'member_leave', logEmbed);

        if (!config || !config.leave_enabled || !config.leave_channel) return;

        const channel = member.guild.channels.cache.get(config.leave_channel);
        if (!channel) return;

        try {
            const envoi = await composerMessage('leave', config, member, channel);
            if (envoi) await channel.send(envoi);
        } catch (e) {
            console.error('[Quasar] Erreur message leave:', e.message);
        }
    }
};
