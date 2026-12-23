// La conversation d'un ticket est remise EN ENTIER avant que son salon soit supprimé.
//
// Jusqu'à la v4.19.0, la lecture s'arrêtait aux 500 derniers messages sans le dire :
// le début d'un long ticket disparaissait avec le salon. Ces essais rejouent la
// pagination de Discord (100 messages par appel, du plus récent au plus ancien).
process.env.QUASAR_DB_PATH = ':memory:';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { closeTicket, collectTranscript } = require('../bot/commands/ticket');
const { getDb } = require('../api/services/database');

// Collection minimale de discord.js : une Map qui sait donner sa dernière valeur.
class Page extends Map {
    last() { return [...this.values()].at(-1); }
}

function fakeChannel(total, { failAt } = {}) {
    const calls = [];
    const message = n => ({
        id: String(n),
        author: { tag: 'orage' },
        content: `message ${n}`,
        attachments: new Map(),
        createdAt: new Date(Date.UTC(2026, 0, 1) + n * 1000),
    });
    // `attachments.map` existe sur une Collection, pas sur une Map.
    const withMap = m => { m.attachments.map = () => []; return m; };
    return {
        calls,
        messages: {
            async fetch(options) {
                calls.push(options);
                if (calls.length === failAt) throw new Error('Discord ne répond pas');
                const from = options.before ? Number(options.before) - 1 : total;
                const page = new Page();
                for (let n = from; n > 0 && page.size < options.limit; n--) page.set(String(n), withMap(message(n)));
                return page;
            },
        },
    };
}

test('un ticket de 1 234 messages est remis en entier, dans l\'ordre', async () => {
    const { transcript, messageCount, incomplete } = await collectTranscript(fakeChannel(1234));
    const lines = transcript.split('\n');
    assert.equal(messageCount, 1234);
    assert.equal(incomplete, false);
    assert.equal(lines.length, 1234);
    assert.match(lines[0], /orage: message 1$/);
    assert.match(lines.at(-1), /orage: message 1234$/);
});

test('un nombre rond de messages ne boucle pas et ne se dit pas incomplet', async () => {
    const channel = fakeChannel(300);
    const { messageCount, incomplete } = await collectTranscript(channel);
    assert.equal(messageCount, 300);
    assert.equal(incomplete, false);
    assert.equal(channel.calls.length, 4);
});

test('un salon vide donne un transcript vide', async () => {
    const { transcript, messageCount, incomplete } = await collectTranscript(fakeChannel(0));
    assert.deepEqual([transcript, messageCount, incomplete], ['', 0, false]);
});

test('au-delà du garde-fou, le transcript dit que le début manque', async () => {
    const { transcript, messageCount, incomplete } = await collectTranscript(fakeChannel(1000), 400);
    assert.equal(messageCount, 400);
    assert.equal(incomplete, true);
    assert.match(transcript.split('\n')[0], /début de la conversation manque.*400 derniers messages/);
});

test('un ticket juste à la taille du garde-fou n\'est pas dit incomplet', async () => {
    const { messageCount, incomplete } = await collectTranscript(fakeChannel(400), 400);
    assert.deepEqual([messageCount, incomplete], [400, false]);
});

test('les messages relus ne restent pas en mémoire', async () => {
    const channel = fakeChannel(250);
    await collectTranscript(channel);
    assert.ok(channel.calls.every(options => options.cache === false));
});

test('une lecture qui échoue en route arrête la fermeture au lieu de remettre un morceau', async () => {
    await assert.rejects(collectTranscript(fakeChannel(1000, { failAt: 3 })), /Discord ne répond pas/);
});

// ── La fermeture complète, de la commande au salon supprimé ──────────────────

const GUILD = '910000000000000000';

function openTicket(channelId, total, options) {
    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO guilds (guild_id, name) VALUES (?, ?)').run(GUILD, 'Serveur');
    db.prepare('INSERT INTO tickets (guild_id, channel_id, user_id) VALUES (?, ?, ?)').run(GUILD, channelId, '42');

    const seen = { private: [], replies: [], deleted: 0 };
    const channel = { ...fakeChannel(total, options), id: channelId, name: 'ticket-1', delete: async () => { seen.deleted++; } };
    const interaction = () => ({
        channel,
        guild: { id: GUILD, name: 'Serveur', channels: { cache: new Map() } },
        user: { id: '7', toString: () => '<@7>', send: async (message) => { seen.private.push(message); } },
        async deferReply() { this.deferred = true; },
        async reply(message) { seen.replies.push(message); },
        async editReply(message) { seen.replies.push(message); },
        async followUp(message) { seen.replies.push(message); },
    });
    const closedAt = () => db.prepare('SELECT closed_at FROM tickets WHERE channel_id = ?').get(channelId).closed_at;
    return { interaction, seen, closedAt };
}

test('fermer un ticket de 1 234 messages : le fichier commence au premier, puis le salon part', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { interaction, seen, closedAt } = openTicket('101', 1234);
    await closeTicket(interaction(), 'Réglé');

    assert.equal(seen.private.length, 1);
    const text = seen.private[0].files[0].attachment.toString('utf8');
    assert.match(text, /Messages     : 1234\n/);
    assert.match(text, /orage: message 1\n/);
    assert.match(text, /orage: message 1234$/);
    assert.ok(!seen.private[0].embeds[0].toJSON().fields.some(f => /incomplet/.test(f.name)));
    assert.ok(closedAt());

    assert.equal(seen.deleted, 0);
    t.mock.timers.tick(5000);
    assert.equal(seen.deleted, 1);
});

test('deux clics en même temps : une seule copie remise, le second est prévenu', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { interaction, seen } = openTicket('102', 600);
    await Promise.all([closeTicket(interaction(), 'a'), closeTicket(interaction(), 'b')]);

    assert.equal(seen.private.length, 1);
    assert.ok(seen.replies.some(r => /Fermeture déjà en cours/.test(JSON.stringify(r.embeds))));
    t.mock.timers.tick(5000);
    assert.equal(seen.deleted, 1);
});

test('Discord lâche en route : rien n\'est supprimé, le ticket reste ouvert et peut être refermé', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { interaction, seen, closedAt } = openTicket('103', 1000, { failAt: 3 });
    await assert.rejects(closeTicket(interaction(), 'a'), /Discord ne répond pas/);
    t.mock.timers.tick(5000);
    assert.deepEqual([seen.private.length, seen.deleted, closedAt()], [0, 0, null]);

    // La panne passée, la fermeture reprend : rien n'est resté verrouillé.
    await closeTicket(interaction(), 'b');
    assert.equal(seen.private.length, 1);
    assert.ok(closedAt());
});
