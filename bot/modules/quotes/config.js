// ═══════════════════════════════════════════════════════════════
//  Citations — réglages et instantané en mémoire
//
//  Le salon de citations se surveille depuis `messageCreate`, c'est-à-dire depuis
//  CHAQUE message de CHAQUE serveur. Le chemin « ce n'est pas un salon de citations »
//  se résume donc à une lecture de Map : une seule requête charge tous les salons, et
//  l'API invalide l'instantané après un enregistrement (même principe que le salon
//  piège, bot/events/messageCreate.js).
// ═══════════════════════════════════════════════════════════════

const { PermissionFlagsBits } = require('discord.js');
const { getDb } = require('../../../api/services/database');
const cards = require('../../../dashboard/js/cards.js');

const SNAPSHOT_TTL_MS = 60_000;

// Ce qu'il faut dans le salon pour lire, publier l'image et retirer l'original.
const PERMISSIONS = Object.freeze([
    { flag: PermissionFlagsBits.ViewChannel, label: 'Voir le salon' },
    { flag: PermissionFlagsBits.SendMessages, label: 'Envoyer des messages' },
    { flag: PermissionFlagsBits.AttachFiles, label: 'Joindre des fichiers' },
    { flag: PermissionFlagsBits.EmbedLinks, label: 'Intégrer des liens' },
    { flag: PermissionFlagsBits.ManageMessages, label: 'Gérer les messages' },
]);

// Clé : serveur ET salon. Avec le salon seul, un serveur qui enregistrerait
// l'identifiant d'un salon voisin prendrait la place de ses réglages.
const cle = (guildId, channelId) => `${guildId}:${channelId}`;

let snapshot = null;
let snapshotAt = 0;

function charger() {
    const salons = new Map();
    try {
        const rows = getDb().prepare(`
            SELECT * FROM quotes_config
            WHERE enabled = 1 AND channel_id IS NOT NULL AND channel_id <> ''
        `).all();
        for (const row of rows) salons.set(cle(row.guild_id, row.channel_id), row);
    } catch (err) {
        // Base indisponible : module dormant, plutôt qu'une requête par message.
        console.error('[Quasar Citations] Lecture des salons en échec :', err.message);
    }
    return salons;
}

/** Réglages du salon s'il recueille des citations, sinon undefined. */
function configDuSalon(guildId, channelId, now = Date.now()) {
    if (!snapshot || now - snapshotAt >= SNAPSHOT_TTL_MS) {
        snapshot = charger();
        snapshotAt = now;
    }
    return snapshot.get(cle(guildId, channelId));
}

function invalidateConfig() {
    snapshot = null;
}

function lireConfig(guildId) {
    return getDb().prepare('SELECT * FROM quotes_config WHERE guild_id = ?').get(guildId)
        || { guild_id: guildId, channel_id: null, enabled: 0, style: cards.STYLE_PAR_DEFAUT, accent: null };
}

/** Enregistre tout ou partie des réglages ; ce qui n'est pas fourni est conservé. */
function enregistrerConfig(guildId, changements) {
    const c = { ...lireConfig(guildId), ...changements };
    getDb().prepare(`
        INSERT INTO quotes_config (guild_id, channel_id, enabled, style, accent)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(guild_id) DO UPDATE SET
            channel_id = excluded.channel_id,
            enabled = excluded.enabled,
            style = excluded.style,
            accent = excluded.accent,
            updated_at = unixepoch()
    `).run(guildId, c.channel_id, c.enabled ? 1 : 0, c.style, c.accent);
    invalidateConfig();
    return lireConfig(guildId);
}

/** Le salon piège sanctionne quiconque y écrit : il ne peut pas recueillir des citations. */
function estSalonPiege(guildId, channelId) {
    const row = getDb().prepare('SELECT channel_id FROM honeypot_config WHERE guild_id = ? AND enabled = 1').get(guildId);
    return !!row && String(row.channel_id) === String(channelId);
}

/** L'inverse : le salon des citations ne peut pas devenir le salon piège. */
function estSalonDeCitations(guildId, channelId) {
    const row = lireConfig(guildId);
    return !!row.enabled && String(row.channel_id) === String(channelId);
}

/** Libellés des permissions qui me manquent dans ce salon. */
function permissionsManquantes(channel) {
    const moi = channel.guild?.members?.me;
    const perms = moi && channel.permissionsFor?.(moi);
    if (!perms) return [];
    return PERMISSIONS.filter(p => !perms.has(p.flag)).map(p => p.label);
}

module.exports = { configDuSalon, invalidateConfig, lireConfig, enregistrerConfig, estSalonPiege, estSalonDeCitations, permissionsManquantes };
