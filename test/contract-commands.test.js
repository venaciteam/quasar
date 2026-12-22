// Contrat de sous-traitance, côté Discord : son article 2.3 bloque les fonctions de
// configuration tant qu'il n'est pas accepté. Jusqu'à la v4.18.1, seules trois commandes
// le vérifiaient. Les essais passent par le vrai aiguillage du bot (bot/index.js).
process.env.QUASAR_DB_PATH = ':memory:';

const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { Collection, PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');

const { getDb } = require('../api/services/database');
const { CONTRACT_VERSION, recordAcceptance } = require('../api/services/contract');
const { REGLAGES } = require('../bot/utils/contractGuard');

// Ce qui reste possible sans contrat. Une commande ajoutée au bot doit être rangée ici
// ou dans REGLAGES : c'est une décision, pas un oubli.
const LIBRES = {
    // Modération : ne jamais désarmer une équipe.
    ban: true, clear: true, kick: true, mute: true, sanctions: true, unban: true, unmute: true, unwarn: true, warn: true, warns: true,
    // Usage courant, ouvert à tout le monde.
    help: true, 'mes-donnees': true, ping: true, signaler: true, voice: true,
    // Consulter, arrêter, retirer.
    autorole: ['remove', 'list'],
    citations: ['off'],
    cmd: ['delete', 'list'],
    embed: ['list', 'delete', 'preview'],
    leave: ['test', 'embedoff', 'imageoff', 'off'],
    reactionrole: ['remove', 'delete', 'list'],
    tempvoice: ['remove', 'disable', 'info'],
    ticket: ['close', 'add', 'remove', 'config'],
    unlog: true,
    voicerole: ['remove', 'list'],
    welcome: ['test', 'embedoff', 'imageoff', 'off'],
};

const GUILDE = '900000000000000000', PROPRIO = '100000000000000000', ADMIN = '200000000000000000', MODO = '300000000000000000';
const vraiSetInterval = globalThis.setInterval, modeInitial = process.env.QUASAR_MODE;
let client, commandes, lancees, reponses, demandes, guild;

const membre = (id, ...droits) => ({ id, permissions: new PermissionsBitField(droits) });

before(() => {
    globalThis.setInterval = (...args) => vraiSetInterval(...args).unref();
    client = require('../bot').createBot();
    commandes = new Map(client.commands.map(c => [c.data.name, c.data.toJSON().options?.filter(o => o.type === 1).map(o => o.name) || []]));
    // Le corps des commandes n'est pas l'objet de ces essais : on note seulement son départ.
    for (const [nom, c] of client.commands) client.commands.set(nom, { ...c, execute: async (i) => { lancees.push(nom); await i.reply({ content: 'faite' }); } });
});
after(() => {
    globalThis.setInterval = vraiSetInterval;
    if (modeInitial === undefined) delete process.env.QUASAR_MODE; else process.env.QUASAR_MODE = modeInitial;
    client.destroy();
});
beforeEach(() => {
    process.env.QUASAR_MODE = 'public';
    getDb().prepare('DELETE FROM contract_acceptances').run();
    lancees = []; reponses = []; demandes = [];
    guild = {
        id: GUILDE, ownerId: PROPRIO, channels: { cache: new Map() },
        members: { cache: new Collection(), fetch: async (o) => { demandes.push(o); return new Collection(); } },
    };
});

async function lancer(commandName, sous, qui = membre(ADMIN, P.Administrator)) {
    const non = () => false;
    const avant = reponses.length;
    client.emit('interactionCreate', {
        commandName, guild, user: { id: qui.id }, member: qui, memberPermissions: qui.permissions,
        options: { getSubcommand: () => sous ?? null },
        isAutocomplete: non, isButton: non, isUserSelectMenu: non, isStringSelectMenu: non, isModalSubmit: non, isChatInputCommand: () => true,
        reply: async r => { reponses.push(r); },
    });
    for (let i = 0; i < 200 && reponses.length === avant; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(reponses.length, avant + 1, `/${commandName} ${sous ?? ''} : une réponse, et une seule`);
    const r = reponses.at(-1);
    return r.content === 'faite' ? 'faite' : r.embeds[0].data;
}
const refusee = r => /Contrat à accepter/.test(r.title || '');
const texte = r => JSON.stringify(r);

test('chaque commande est rangée, réglage ou libre, une seule fois', () => {
    const couvre = (table, nom, sous) => table[nom] === true || !!table[nom]?.includes?.(sous);
    for (const [nom, sousCommandes] of commandes) {
        for (const sous of sousCommandes.length ? sousCommandes : [null]) {
            assert.equal(couvre(REGLAGES, nom, sous) + couvre(LIBRES, nom, sous), 1, `/${nom} ${sous ?? ''}`);
        }
    }
    // Et rien n'y figure qui n'existe pas : une faute de frappe laisserait passer la commande.
    for (const table of [REGLAGES, LIBRES]) {
        for (const [nom, sous] of Object.entries(table)) {
            assert.ok(commandes.has(nom), `/${nom}`);
            if (sous !== true) for (const s of sous) assert.ok(commandes.get(nom).includes(s), `/${nom} ${s}`);
        }
    }
});

test('sans contrat accepté, aucun réglage ne passe et tout le reste fonctionne', async () => {
    for (const [nom, sous] of Object.entries(REGLAGES)) {
        for (const s of sous === true ? [null] : sous) assert.ok(refusee(await lancer(nom, s)), `/${nom} ${s ?? ''}`);
    }
    assert.deepEqual(lancees, []);
    for (const [nom, sous] of Object.entries(LIBRES)) {
        for (const s of sous === true ? [null] : sous) assert.equal(await lancer(nom, s), 'faite', `/${nom} ${s ?? ''}`);
    }
    assert.ok(reponses.filter(r => r.embeds).every(r => r.ephemeral), 'le refus ne se voit que de la personne concernée');
});

test('hors instance publique, aucun contrat n\'est demandé', async () => {
    for (const mode of ['bot', 'site', undefined]) {
        if (mode) process.env.QUASAR_MODE = mode; else delete process.env.QUASAR_MODE;
        assert.equal(await lancer('ticket', 'setup'), 'faite');
    }
});

test('une personne administratrice accepte elle-même, dans la version en vigueur', async () => {
    recordAcceptance(PROPRIO);
    getDb().prepare('INSERT INTO contract_acceptances (admin_id, contract_version, accepted_at) VALUES (?, ?, 1)').run(ADMIN, '0.9');
    const refus = await lancer('tempvoice', 'setup');
    assert.ok(refusee(refus));
    assert.match(texte(refus), /Connectez-vous au dashboard/);
    recordAcceptance(ADMIN);
    assert.equal(await lancer('tempvoice', 'setup'), 'faite');
    assert.notEqual(CONTRACT_VERSION, '0.9');
});

test('sans le droit Administrateur, l\'accord d\'une personne administratrice du serveur suffit', async () => {
    const modo = membre(MODO, P.ManageMessages);
    const essai = () => lancer('embed', 'send', modo);

    const refus = await essai();
    assert.ok(refusee(refus));
    assert.match(texte(refus), /Demandez à une personne administratrice/);

    // Quelqu'un d'un autre serveur, puis quelqu'un d'ici qui n'administre pas.
    recordAcceptance('777000000000000000');
    recordAcceptance('888000000000000000');
    guild.members.cache.set('888000000000000000', membre('888000000000000000', P.ManageGuild));
    assert.ok(refusee(await essai()));
    assert.deepEqual(demandes.at(-1).user, ['777000000000000000'], 'seules les personnes inconnues sont demandées à Discord');

    recordAcceptance(ADMIN);
    guild.members.fetch = async () => new Collection([[ADMIN, membre(ADMIN, P.Administrator)]]);
    assert.equal(await essai(), 'faite', 'trouvée en la demandant à Discord');

    guild.members.fetch = async () => { throw new Error('rien à demander'); };
    guild.members.cache.set(ADMIN, membre(ADMIN, P.Administrator));
    assert.equal(await essai(), 'faite', 'déjà connue');
});

test('la personne propriétaire du serveur est reconnue sans rien demander à Discord', async () => {
    recordAcceptance(PROPRIO);
    guild.members.fetch = async () => { throw new Error('inutile'); };
    assert.equal(await lancer('autorole', 'add', membre(MODO, P.ManageRoles)), 'faite');
});

test('Discord ne répond pas : la commande est refusée, avec une réponse dans les temps', async () => {
    for (let i = 0; i < 250; i++) recordAcceptance(String(700000000000000000n + BigInt(i)));
    guild.members.fetch = o => { demandes.push(o); return new Promise((_, non) => setTimeout(() => non(new Error('délai')), o.time)); };
    const debut = Date.now();
    assert.ok(refusee(await lancer('embed', 'create', membre(MODO, P.ManageMessages))));
    assert.ok(Date.now() - debut < 2000, 'Discord coupe à trois secondes');
    assert.ok(demandes.every(o => o.user.length <= 100));
});
