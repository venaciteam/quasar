// ═══════════════════════════════════════════════════════════════
//  Citations — configuration
//
//  Le salon surveillé et l'apparence des images. Les styles et les bornes viennent de
//  dashboard/js/cards.js, le moteur qui dessine : rien n'est recopié ici.
// ═══════════════════════════════════════════════════════════════

const express = require('express');
const { ChannelType } = require('discord.js');
const { requireAuth, requireGuildAdmin } = require('../middleware/auth');
const { cards, disponible } = require('../../bot/images');
const { lireConfig, enregistrerConfig, estSalonPiege, permissionsManquantes } = require('../../bot/modules/quotes');

const router = express.Router({ mergeParams: true });

const SNOWFLAKE = /^\d{17,20}$/;

/** Ce qui empêcherait le module d'agir alors que les réglages sont bons. */
function avertissements(req, config) {
    if (!config.channel_id) return [];
    const guild = req.app.get('discordClient')?.guilds?.cache?.get(req.params.guildId);
    if (!guild) return ['Je ne suis pas connecté à ce serveur pour le moment : je n\'ai pas pu vérifier que le salon existe toujours.'];
    const channel = guild.channels.cache.get(config.channel_id);
    if (!channel) return ['Le salon choisi n\'existe plus : aucune citation n\'est créée tant qu\'un autre salon n\'est pas choisi.'];
    const manquantes = permissionsManquantes(channel);
    return manquantes.length
        ? [`Il me manque des permissions dans #${channel.name} : ${manquantes.join(', ')}. Les messages y restent tels quels en attendant.`]
        : [];
}

function etat(req) {
    const config = lireConfig(req.params.guildId);
    return {
        config: {
            enabled: !!config.enabled,
            channel_id: config.channel_id,
            style: cards.estStyle(config.style) ? config.style : cards.STYLE_PAR_DEFAUT,
            accent: config.accent,
        },
        warnings: avertissements(req, config),
        // Faux sur un système sans module d'images : les citations partent en embed.
        images: disponible(),
    };
}

router.get('/', requireAuth, requireGuildAdmin, (req, res) => {
    res.json(etat(req));
});

router.put('/', requireAuth, requireGuildAdmin, (req, res) => {
    const { guildId } = req.params;
    const body = req.body || {};
    const enabled = !!body.enabled;
    const channelId = body.channel_id ? String(body.channel_id) : null;

    if (channelId && !SNOWFLAKE.test(channelId)) return res.status(400).json({ error: 'Identifiant de salon invalide.' });
    if (enabled && !channelId) return res.status(400).json({ error: 'Choisissez un salon avant d\'activer les citations.' });
    if (!cards.estStyle(body.style)) return res.status(400).json({ error: 'Style inconnu.' });
    if (body.accent && !cards.estCouleur(body.accent)) return res.status(400).json({ error: 'Couleur invalide.' });
    // Le salon doit être un salon texte DE CE serveur, quand le bot y est joignable.
    const guild = req.app.get('discordClient')?.guilds?.cache?.get(guildId);
    if (enabled && guild && guild.channels.cache.get(channelId)?.type !== ChannelType.GuildText) {
        return res.status(400).json({ error: 'Ce salon n\'existe pas sur ce serveur. Choisissez-en un dans la liste.' });
    }
    if (channelId && estSalonPiege(guildId, channelId)) {
        return res.status(400).json({ error: 'Ce salon est le salon piège : toute personne qui y écrit est sanctionnée. Choisissez-en un autre.' });
    }

    enregistrerConfig(guildId, { enabled, channel_id: channelId, style: body.style, accent: body.accent || null });
    res.json({ success: true, ...etat(req) });
});

module.exports = router;
