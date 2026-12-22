// Verrou de mentions des commandes personnalisées.
//
// Le chemin TEXTE partait sans verrou : une commande ouverte à tous — le mode par
// défaut — dont le texte contient `@everyone` donnait à n'importe quel membre le
// pouvoir de notifier tout le serveur, autant de fois qu'il voulait. Corrigé en
// v4.14.0 : une commande ne déclenche que les mentions que la personne qui la
// lance pourrait faire elle-même.
//
// Testé jusqu'au bout, sur le vrai routeur d'interactions de bot/index.js : une
// règle juste que personne n'appelle ne protège de rien.
process.env.QUASAR_DB_PATH = ':memory:';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionsBitField, PermissionFlagsBits } = require('discord.js');

const { mentionsAutoriseesPour, restreindreMentions, MAX_MENTIONS } = require('../bot/utils/customCommandMentions');
const { getDb } = require('../api/services/database');

const GUILDE = '900000000000000000';
const AUTEUR = '400000000000000000';
const ROLE_OUVERT = '770000000000000000'; // mentionnable
const ROLE_STAFF = '780000000000000000';  // NON mentionnable

const ROLES = new Map([
    [ROLE_OUVERT, { id: ROLE_OUVERT, mentionable: true }],
    [ROLE_STAFF, { id: ROLE_STAFF, mentionable: false }],
]);

/** Interaction minimale, avec de VRAIES permissions discord.js. */
function interaction(permissions = [], suite = {}) {
    return {
        memberPermissions: new PermissionsBitField(permissions),
        guild: { id: GUILDE, name: 'Serveur', roles: { cache: ROLES } },
        member: { roles: { cache: new Map() } },
        user: { id: AUTEUR },
        ...suite,
    };
}

// ─── La règle ────────────────────────────────────────────────────────────────

test('sans la permission, « @everyone » est écrit mais ne notifie personne', () => {
    const verrou = mentionsAutoriseesPour(interaction(), `Coucou @everyone ! <@&${ROLE_OUVERT}> <@${AUTEUR}> <@&${ROLE_STAFF}>`);
    assert.deepEqual(verrou.parse, []);
    assert.deepEqual(verrou.users, [AUTEUR], 'une mention de membre passe toujours');
    assert.deepEqual(verrou.roles, [ROLE_OUVERT], 'un rôle mentionnable aussi, pas le rôle staff');
});

test('avec la permission, rien n\'est restreint', () => {
    for (const droit of [PermissionFlagsBits.MentionEveryone, PermissionFlagsBits.Administrator]) {
        const verrou = mentionsAutoriseesPour(interaction([droit]), '@everyone');
        // Discord refuse un `parse` non vide à côté d'une liste users ou roles :
        // la forme par catégories doit rester seule.
        assert.deepEqual(verrou, { parse: ['users', 'roles', 'everyone'] });
    }
});

test('des permissions illisibles ne donnent jamais le droit de notifier tout le monde', () => {
    for (const illisible of [null, {}, { member: { permissions: '8' } }]) {
        assert.deepEqual(mentionsAutoriseesPour(illisible, '@everyone').parse, []);
    }
});

test('mentions dédoublonnées et plafonnées : au-delà de 100, Discord rejette le message entier', () => {
    const beaucoup = Array.from({ length: 150 }, (_, i) => `<@5000000000000${String(i).padStart(5, '0')}>`).join(' ');
    assert.equal(mentionsAutoriseesPour(interaction(), beaucoup).users.length, MAX_MENTIONS);
    assert.deepEqual(mentionsAutoriseesPour(interaction(), `<@${AUTEUR}> <@!${AUTEUR}>`).users, [AUTEUR]);
});

test('chemin embed : on retire ce que la personne ne peut pas faire, on n\'ajoute jamais', () => {
    const configure = { parse: ['everyone'], roles: [ROLE_STAFF, ROLE_OUVERT], users: [AUTEUR] };
    assert.deepEqual(restreindreMentions(configure, interaction()), { parse: [], roles: [ROLE_OUVERT], users: [AUTEUR] });
    assert.deepEqual(restreindreMentions(configure, interaction([PermissionFlagsBits.MentionEveryone])), configure);

    const sobre = { parse: [], roles: [], users: [AUTEUR] };
    assert.deepEqual(restreindreMentions(sobre, interaction([PermissionFlagsBits.MentionEveryone])), sobre);
});

// ─── De bout en bout, par le routeur ─────────────────────────────────────────

let client;
const vraiSetInterval = globalThis.setInterval;

before(() => {
    // createBot pose un intervalle permanent (limiteur d'autocomplétion) qui
    // retiendrait le processus de test.
    globalThis.setInterval = (...args) => vraiSetInterval(...args).unref();
    client = require('../bot').createBot();

    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO guilds (guild_id, name) VALUES (?, ?)').run(GUILDE, 'Serveur');
    const embed = db.prepare(`
        INSERT INTO embeds (guild_id, name, data, mention_roles, mention_users, mention_everyone, mention_here)
        VALUES (?, 'annonce', '{"title":"Annonce"}', ?, '[]', 1, 0)
    `).run(GUILDE, JSON.stringify([ROLE_STAFF]));
    const inserer = db.prepare(`INSERT INTO custom_commands (guild_id, name, response, embed_id, access_mode) VALUES (?, ?, ?, ?, 'everyone')`);
    inserer.run(GUILDE, 'faq', '@everyone lisez la FAQ', null);
    inserer.run(GUILDE, 'annonce', null, embed.lastInsertRowid);
});

after(() => {
    globalThis.setInterval = vraiSetInterval;
    client.destroy();
});

let reponses = [];
beforeEach(() => { reponses = []; });

async function lancer(commandName, permissions) {
    client.emit('interactionCreate', interaction(permissions, {
        commandName,
        isAutocomplete: () => false,
        isButton: () => false,
        isUserSelectMenu: () => false,
        isStringSelectMenu: () => false,
        isModalSubmit: () => false,
        isChatInputCommand: () => true,
        reply: async (charge) => { reponses.push(charge); },
    }));
    await new Promise(r => setImmediate(r));
    assert.equal(reponses.length, 1, 'la commande répond une fois');
    return reponses.pop();
}

test('/faq lancée par un membre ordinaire : le texte part intact, sans notifier le serveur', async () => {
    const charge = await lancer('faq', []);
    assert.equal(charge.content, '@everyone lisez la FAQ');
    assert.deepEqual(charge.allowedMentions, { parse: [], users: [], roles: [] });
});

test('/faq lancée par une personne autorisée : la mention notifie', async () => {
    const charge = await lancer('faq', [PermissionFlagsBits.MentionEveryone]);
    assert.ok(charge.allowedMentions.parse.includes('everyone'));
});

test('commande à embed : même règle', async () => {
    const ordinaire = await lancer('annonce', []);
    assert.deepEqual(ordinaire.allowedMentions, { parse: [], users: [], roles: [] });
    assert.equal(ordinaire.embeds.length, 1);

    const autorisee = await lancer('annonce', [PermissionFlagsBits.MentionEveryone]);
    assert.deepEqual(autorisee.allowedMentions.parse, ['everyone']);
    assert.deepEqual(autorisee.allowedMentions.roles, [ROLE_STAFF]);
});
