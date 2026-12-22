// Route des réglages de citations, et accord entre le moteur d'images et ses polices.
process.env.QUASAR_DB_PATH = ':memory:';
process.env.JWT_SECRET = 'secret-de-test-citations-0123456789abcdef';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const { getDb } = require('../api/services/database');
const { createApi } = require('../api');
const { cards, disponible, fabriquerCarte } = require('../bot/images');

const GUILD = '111111111111111111';
const SALON = '222222222222222222';
const PIEGE = '333333333333333333';
const VOCAL = '555555555555555555';

let serveur, base;
const permissions = { has: () => false };
const salonDiscord = { id: SALON, name: 'citations', type: 0, permissionsFor: () => permissions };
const guild = { id: GUILD, members: { me: {} }, channels: { cache: new Map([[SALON, salonDiscord], [PIEGE, { id: PIEGE, name: 'piege', type: 0 }], [VOCAL, { id: VOCAL, name: 'vocal', type: 2 }]]) } };
salonDiscord.guild = guild;

before(async () => {
    getDb().prepare('INSERT OR IGNORE INTO guilds (guild_id, name) VALUES (?, ?)').run(GUILD, 'Le Repaire');
    getDb().prepare('INSERT INTO honeypot_config (guild_id, channel_id, enabled) VALUES (?, ?, 1)').run(GUILD, PIEGE);
    serveur = createApi({ guilds: { cache: new Map([[GUILD, guild]]) } }).listen(0, '127.0.0.1');
    await new Promise(r => serveur.once('listening', r));
    base = `http://127.0.0.1:${serveur.address().port}/api/guilds/${GUILD}`;
});
after(() => serveur.close());

const jeton = perms => jwt.sign({ id: '999999999999999999', username: 'test', guilds: [{ id: GUILD, name: 'x', permissions: perms }] }, process.env.JWT_SECRET);
async function appel(method, chemin, body, perms = '8') {
    const r = await fetch(base + chemin, { method, headers: { authorization: `Bearer ${jeton(perms)}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, corps: await r.json() };
}

test('un serveur jamais réglé reçoit les valeurs par défaut, arrêtées', async () => {
    const { status, corps } = await appel('GET', '/quotes');
    assert.equal(status, 200);
    assert.deepEqual(corps.config, { enabled: false, channel_id: null, style: 'nebuleuse', accent: null });
});

test('réglages valides : enregistrés, avec ce qui manque pour que ça marche', async () => {
    const { status, corps } = await appel('PUT', '/quotes', { enabled: true, channel_id: SALON, style: 'cinema', accent: '#A1B2C3' });
    assert.equal(status, 200);
    assert.deepEqual(corps.config, { enabled: true, channel_id: SALON, style: 'cinema', accent: '#A1B2C3' });
    assert.match(corps.warnings[0], /Gérer les messages/);
    assert.equal((await appel('GET', '/modules')).corps.quotes.enabled, true);
});

test('réglages refusés', async () => {
    const bon = { enabled: true, channel_id: SALON, style: 'cinema', accent: null };
    for (const [nom, change] of Object.entries({
        'sans salon': { channel_id: null }, 'salon illisible': { channel_id: 'abc' }, 'style inconnu': { style: 'constructor' },
        'couleur illisible': { accent: 'red;x' }, 'salon piège': { channel_id: PIEGE }, 'salon d\'un autre serveur': { channel_id: '444444444444444444' },
        'salon vocal': { channel_id: VOCAL },
    })) {
        assert.equal((await appel('PUT', '/quotes', { ...bon, ...change })).status, 400, nom);
    }
    assert.equal((await appel('PUT', '/quotes', bon, '0')).status, 403, 'réservé à l\'administration');
});

test('le salon des citations ne peut pas devenir le salon piège', async () => {
    assert.equal((await appel('PUT', '/quotes', { enabled: true, channel_id: SALON, style: 'cinema' })).status, 200);
    const piege = { enabled: true, punishments: 'ban', channel_id: SALON };
    assert.equal((await appel('PUT', '/honeypot', piege)).status, 400);
    assert.equal((await appel('PUT', '/honeypot', { ...piege, channel_id: PIEGE })).status, 200);
});

// ─── Images ─────────────────────────────────────────────────────────────────

test('chaque police demandée par le moteur existe, en fichier et en CSS', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'dashboard', 'css', 'cards-fonts.css'), 'utf8');
    const faces = [...css.matchAll(/font-family: "([^"]+)"; font-weight: (\d+); font-style: (\w+);.*?url\("\.\.\/fonts\/([^"]+)"\)/g)];
    for (const [, , , , fichier] of faces) assert.ok(fs.existsSync(path.join(__dirname, '..', 'dashboard', 'fonts', fichier)), fichier);
    for (const police of cards.POLICES) {
        const [, italique, graisse, famille] = /^(italic )?(\d+) \d+px "([^"]+)"/.exec(police);
        assert.ok(faces.some(f => f[1] === famille && f[2] === graisse && f[3] === (italique ? 'italic' : 'normal')), police);
    }
});

test('les six styles se dessinent, même avec un texte sans espaces ou un nom vide de sens', { skip: !disponible() && 'pas de module d\'images sur ce système' }, async () => {
    const vraiFetch = global.fetch;
    global.fetch = async () => { throw new Error('hors ligne'); };
    try {
        assert.equal(Object.keys(cards.STYLES).length, 6);
        for (const style of Object.keys(cards.STYLES)) {
            for (const texte of ['i', 'M'.repeat(cards.TEXTE_MAX), 'a\n'.repeat(8)]) {
                const { image } = await fabriquerCarte({ texte, nom: 'W'.repeat(32), serveur: 'S'.repeat(100), date: 'd', detail: 'd', legende: 'l', rubrique: 'Citation', photoUrl: 'https://cdn.discordapp.com/a.png' }, { style });
                assert.ok(image.length > 5000, style);
            }
        }
    } finally {
        global.fetch = vraiFetch;
    }
});

test('seul le CDN de Discord est contacté pour une photo', { skip: !disponible() && 'pas de module d\'images sur ce système' }, async () => {
    const vraiFetch = global.fetch;
    const contactes = [];
    global.fetch = async (u) => { contactes.push(String(u)); throw new Error('hors ligne'); };
    const warn = console.warn;
    console.warn = () => {};
    try {
        for (const photoUrl of ['http://127.0.0.1:3000/a.png', 'https://cdn.discordapp.com.exemple.fr/a.png', 'http://cdn.discordapp.com/a.png']) {
            await fabriquerCarte({ texte: 'x', nom: 'x', serveur: 'x', date: 'x', detail: 'x', legende: 'x', rubrique: 'x', photoUrl }, {});
        }
        assert.deepEqual(contactes, []);
    } finally {
        global.fetch = vraiFetch;
        console.warn = warn;
    }
});
