// ═══════════════════════════════════════════════════════════════
//  Bouton « Retirer » d'une citation
//
//  Trois personnes peuvent s'en servir : celle qui est citée, celle qui a ajouté la
//  citation, et toute personne qui gère les messages du salon. Les deux identifiants
//  sont lus dans le customId, posé par le robot : le bouton marche donc après un
//  redémarrage, sans rien garder en base.
// ═══════════════════════════════════════════════════════════════

const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { getDb } = require('../../api/services/database');
const legal = require('../../api/services/legalJournal');
const { userError } = require('../utils/errors');
const { sendLog } = require('../utils/logger');

const UNKNOWN_MESSAGE = 10008;

async function handleQuoteInteraction(interaction) {
    const [, citeId, ajoutId] = /^quote_remove_(\d{17,20})_(\d{17,20})$/.exec(interaction.customId || '') || [];
    if (!citeId || !interaction.isButton() || !interaction.guild) return;

    const moi = interaction.user.id;
    if (moi !== citeId && moi !== ajoutId && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        return userError(interaction, {
            title: 'Retrait réservé',
            cause: 'Une citation peut être retirée par la personne citée, par celle qui l\'a ajoutée ou par l\'équipe de modération.',
            action: 'Si cette citation pose problème, signalez-la à l\'équipe du serveur.',
        });
    }

    const { message, guild } = interaction;
    // Suppression d'abord, accusé de réception ensuite : après un accusé, une erreur
    // s'afficherait dans la citation elle-même, à la vue de tout le salon.
    try {
        await message.delete();
    } catch (err) {
        if (err.code !== UNKNOWN_MESSAGE) throw err;
    }
    await interaction.deferUpdate().catch(() => {});

    try {
        legal.record(getDb(), legal.fromInteraction(interaction), {
            contentId: `${guild.id}:${message.id}`, contentType: 'quote', operation: 'delete',
        });
    } catch (err) {
        console.error('[Quasar Citations] Journal de conservation non écrit :', err.message);
    }

    // Comme pour tout message supprimé, si le serveur a activé ce journal : sans trace,
    // publier puis retirer une insulte passerait inaperçu.
    await sendLog(guild, 'msg_delete', new EmbedBuilder()
        .setTitle('🗑️ Citation retirée')
        .setColor(0xe74c3c)
        .addFields(
            { name: 'Personne citée', value: `<@${citeId}>`, inline: true },
            { name: 'Ajoutée par', value: `<@${ajoutId}>`, inline: true },
            { name: 'Retirée par', value: `<@${moi}>`, inline: true },
            { name: 'Salon', value: `<#${message.channelId}>`, inline: true },
            { name: 'Contenu', value: message.attachments?.first?.()?.description?.slice(0, 1024) || '*contenu non disponible*' },
        )
        .setTimestamp());
}

module.exports = { handleQuoteInteraction };
