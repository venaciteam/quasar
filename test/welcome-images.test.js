// Images d'arrivée et de départ : elles s'ajoutent au message, sans jamais le retenir.
process.env.QUASAR_DB_PATH = ':memory:';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits } = require('discord.js');

const { getDb } = require('../api/services/database');
const { validateWelcomeConfig } = require('../api/routes/welcome');
const legal = require('../api/services/legalJournal');
const images = require('../bot/images');
const { envoyerMessage } = require('../bot/utils/welcomeMessage');
const arrivee = require('../bot/events/guildMemberAdd');
const depart = require('../bot/events/guildMemberRemove');
const { cards } = images;

const GUILD = '111111111111111111';
const SALON = '222222222222222222';
const MOCHI = '444444444444444444';
const db = getDb();
db.prepare('INSERT OR IGNORE INTO guilds (guild_id, name) VALUES (?, ?)').run(GUILD, 'Le Repaire');

global.fetch = async () => { throw new Error('hors ligne'); };
const avertis = [];
console.warn = (...m) => avertis.push(m.join(' '));

function salon({ joindre = true } = {}) {
    const envoyes = [];
    return { id: SALON, envoyes, guild: { members: { me: {} } }, toString: () => `<#${SALON}>`, permissionsFor: () => ({ has: f => joindre || f !== PermissionFlagsBits.AttachFiles }), send: async (e) => { envoyes.push(e); } };
}
function membre(channel, options = {}) {
    const roles = [];
    return {
        id: MOCHI, displayName: 'Mochi', roles: { add: async (r) => { roles.push(r); } }, poses: roles,
        user: { id: MOCHI, username: 'mochi_77', tag: 'mochi_77', createdTimestamp: Date.now(), displayAvatarURL: () => 'https://cdn.discordapp.com/a.png' },
        displayAvatarURL: () => 'https://cdn.discordapp.com/a.png', toString: () => `<@${MOCHI}>`,
        guild: { id: GUILD, name: 'Le Repaire', memberCount: 128, members: { me: {} }, channels: { cache: new Map([[SALON, channel]]) } },
        ...options,
    };
}
const image = (plus = {}) => JSON.stringify({ style: 'cinema', accent: null, text: null, ...plus });
function regler(champs) {
    db.prepare('DELETE FROM welcome_config').run();
    db.prepare('INSERT INTO welcome_config (guild_id) VALUES (?)').run(GUILD);
    for (const [c, v] of Object.entries(champs)) db.prepare(`UPDATE welcome_config SET ${c} = ? WHERE guild_id = ?`).run(v, GUILD);
}
beforeEach(() => { avertis.length = 0; db.prepare('DELETE FROM autoroles').run(); });

/** Ce qui est parti dans le salon, ou null. */
async function composer(kind, config, channel = salon(), options) {
    await envoyerMessage(kind, config, membre(channel, options), channel);
    return channel.envoyes[0] ?? null;
}

test('sans image réglée, rien ne change', async () => {
    assert.equal(await composer('welcome', {}), null);
    assert.deepEqual(await composer('welcome', { welcome_message: 'Salut {user}' }), { content: `Salut <@${MOCHI}>` });
    const avecEmbed = await composer('leave', { leave_embed: JSON.stringify({ title: '{username} part' }) });
    assert.equal(avecEmbed.embeds[0].title, 'mochi_77 part');
    assert.equal(avecEmbed.files, undefined);
});

test('{user} : une mention là où Discord en affiche, le nom dans le titre et le pied d\'un embed', async () => {
    const e = JSON.stringify({ title: 'Bienvenue {user} !', description: 'Salut {user}', footer: '{user}' });
    const { embeds: [embed] } = await composer('welcome', { welcome_embed: e });
    assert.deepEqual([embed.title, embed.description, embed.footer.text], ['Bienvenue Mochi !', `Salut <@${MOCHI}>`, 'Mochi']);
    const piege = await composer('welcome', { welcome_embed: e }, salon(), { displayName: '[Nitro](https://piege.example) $&' });
    assert.equal(piege.embeds[0].title, 'Bienvenue \\[Nitro](https://piege.example) $& !');
});

test('l\'image accompagne le texte et remplace l\'embed', { skip: !images.disponible() }, async () => {
    const texte = await composer('welcome', { welcome_message: 'Salut {user}', welcome_embed: JSON.stringify({ title: 'Bienvenue', thumbnail: 'avatar' }), welcome_image: image() });
    assert.equal(texte.content, `Salut <@${MOCHI}>`);
    assert.equal(texte.embeds, undefined);
    assert.equal(texte.files[0].name, 'bienvenue.jpg');
    assert.equal(texte.files[0].attachment.subarray(0, 2).toString('hex'), 'ffd8');
    assert.match(texte.files[0].description, /^Mochi : Bienvenue/);

    const seule = await composer('leave', { leave_image: image() });
    assert.deepEqual(Object.keys(seule), ['files']);
});

test('image impossible : le message part sans elle, et sa phrase la remplace si elle était seule', async () => {
    const muet = () => salon({ joindre: false });
    const avecTexte = await composer('welcome', { welcome_message: 'Salut', welcome_image: image() }, muet());
    assert.deepEqual(avecTexte, { content: 'Salut' });
    const avecEmbed = await composer('welcome', { welcome_embed: JSON.stringify({ title: 'Bienvenue' }), welcome_image: image() }, muet());
    assert.equal(avecEmbed.embeds[0].title, 'Bienvenue', 'l\'embed reprend sa place');
    const seule = await composer('welcome', { welcome_image: image({ text: '@everyone, voici {username}' }) }, muet(), { displayName: '[Nitro](https://piege.example)' });
    assert.equal(seule.content, '**mochi\\_77** : @everyone, voici mochi\\_77', 'un surnom peut cacher un lien : jamais dans le message');
    assert.deepEqual(seule.allowedMentions, { parse: [] });
    assert.equal(seule.files, undefined);
    assert.equal(avertis.length, 1, 'une ligne par minute et par serveur');
});

test('réglage illisible ou style inconnu : pas d\'image, pas de panne', async () => {
    for (const abime of ['{', 'null', '[]', '{"style":"inconnu"}', '{"style":"constructor"}']) {
        assert.deepEqual(await composer('welcome', { welcome_message: 'Salut', welcome_image: abime }), { content: 'Salut' }, abime);
    }
});

test('variables de l\'image : nom affiché, un seul remplacement, longueur bornée', () => {
    const base = { nom: 'Mochi {server}', serveur: 'Le Repaire', membres: 128, date: '1er janvier 2027' };
    const c = cards.contenuAccueil('welcome', { ...base, texte: '{user} et {username} sur {server}, {membercount}' });
    assert.equal(c.texte, 'Mochi {server} et Mochi {server} sur Le Repaire, 128');
    assert.equal(c.detail, 'Membre n°\u00a0128 · 1er janvier 2027');
    assert.equal(cards.contenuAccueil('leave', { ...base, texte: '  ' }).texte, cards.ACCUEIL.leave.texte);
    assert.equal(cards.contenuAccueil('leave', base).legende, 'A quitté le serveur');
    assert.equal(cards.contenuAccueil('welcome', { ...base, serveur: 'x'.repeat(100), texte: '{server}'.repeat(18) }).texte.length, cards.TEXTE_MAX);
});

test('arrivée : le rôle automatique n\'attend pas l\'image', async () => {
    regler({ welcome_enabled: 1, welcome_channel: SALON, welcome_image: image() });
    db.prepare('INSERT INTO autoroles (guild_id, role_id) VALUES (?, ?)').run(GUILD, '777777777777777777');
    const channel = salon(), m = membre(channel), ordre = [];
    m.roles.add = async () => { ordre.push('rôle'); };
    channel.send = async (e) => { ordre.push('message'); channel.envoyes.push(e); };
    await arrivee.execute(m);
    assert.equal(channel.envoyes.length, 1);
    if (images.disponible()) assert.deepEqual(ordre, ['rôle', 'message']);
});

test('embed illisible en base : les rôles automatiques sont quand même posés', async () => {
    regler({ welcome_enabled: 1, welcome_channel: SALON, welcome_embed: '{' });
    db.prepare('INSERT INTO autoroles (guild_id, role_id) VALUES (?, ?)').run(GUILD, '777777777777777777');
    const m = membre(salon()), erreur = console.error;
    console.error = () => {};
    await arrivee.execute(m).finally(() => { console.error = erreur; });
    assert.deepEqual(m.poses, ['777777777777777777']);
});

test('départ : envoyé si activé, rien sinon', async () => {
    const channel = salon();
    regler({ leave_enabled: 0, leave_channel: SALON, leave_image: image() });
    await depart.execute(membre(channel));
    assert.equal(channel.envoyes.length, 0);
    db.prepare('UPDATE welcome_config SET leave_enabled = 1').run();
    await depart.execute(membre(channel));
    assert.equal(channel.envoyes.length, 1);
});

test('vague d\'arrivées : trois images à la fois par serveur, gardées jusqu\'à l\'envoi, et les autres serveurs servis', { skip: !images.disponible() }, async (t) => {
    const vrai = global.fetch;
    t.after(() => { global.fetch = vrai; });
    let ouverts = 0;
    global.fetch = async () => { ouverts += 1; throw new Error('hors ligne'); };
    // Discord retient les envois : rien ne part tant que la porte est fermée.
    let ouvrir;
    const porte = new Promise((r) => { ouvrir = r; });
    const lent = salon();
    lent.send = async (e) => { lent.envoyes.push(e); await porte; };
    const reglages = { welcome_message: 'Salut', welcome_image: image() };
    const raid = Array.from({ length: 200 }, () => envoyerMessage('welcome', reglages, membre(lent), lent));
    while (lent.envoyes.length < 200) await new Promise(r => setTimeout(r, 5));
    assert.equal(ouverts, 3);
    assert.equal(lent.envoyes.filter(e => e.files).length, 3);
    assert.ok(lent.envoyes.every(e => e.content === 'Salut'));

    const ailleurs = salon(), voisin = membre(ailleurs);
    voisin.guild = { ...voisin.guild, id: '999999999999999999' };
    await envoyerMessage('welcome', reglages, voisin, ailleurs);
    assert.equal(ailleurs.envoyes[0].files.length, 1, 'un autre serveur garde ses images pendant le raid');

    ouvrir();
    await Promise.all(raid);
    assert.ok((await composer('welcome', reglages)).files, 'les places se libèrent');
});

test('description de l\'image : jamais au-delà de ce que Discord accepte', { skip: !images.disponible() }, async () => {
    const channel = salon(), m = membre(channel);
    m.guild.name = '👨‍👩‍👧‍👦'.repeat(9);
    await envoyerMessage('welcome', { welcome_image: image({ text: '{server}'.repeat(18) }) }, m, channel);
    assert.ok(channel.envoyes[0].files[0].description.length <= 1024);
});

test('validation de l\'image reçue du dashboard', () => {
    const lire = v => validateWelcomeConfig({ welcome_image: v });
    assert.deepEqual(lire({ style: 'affiche', accent: '#FFD23F', text: 'Salut' }).value.welcome_image, { enabled: true, style: 'affiche', accent: '#FFD23F', text: 'Salut' });
    assert.deepEqual(lire({ style: 'affiche' }).value.welcome_image, { enabled: true, style: 'affiche', accent: null, text: null });
    assert.equal(lire({ enabled: false, style: 'affiche' }).value.welcome_image.enabled, false);
    assert.equal(lire(null).value.welcome_image, null);
    for (const refuse of [
        'affiche', ['affiche'], {}, { style: 'toString' }, { style: ['affiche'] }, { style: 'affiche', accent: 'red' }, { style: 'affiche', accent: {} },
        { style: 'affiche', text: 'a'.repeat(cards.ACCUEIL_TEXTE_MAX + 1) }, { style: 'affiche', text: {} }, { style: 'affiche', url: 'x' },
    ]) assert.ok(lire(refuse).error, JSON.stringify(refuse));
});

test('journal de conservation : la phrase compte, pas le style', () => {
    regler({ welcome_image: image() });
    assert.equal(legal.snapshots.welcome(db, GUILD, 'welcome'), null);
    regler({ welcome_image: image({ text: 'Salut' }) });
    const avant = legal.snapshots.welcome(db, GUILD, 'welcome');
    assert.equal(avant.image, 'Salut');
    regler({ welcome_image: image({ text: 'Salut', style: 'affiche' }) });
    assert.deepEqual(legal.snapshots.welcome(db, GUILD, 'welcome'), avant);
    regler({ welcome_image: image({ text: 'Salut', enabled: false }) });
    assert.equal(legal.snapshots.welcome(db, GUILD, 'welcome'), null, 'arrêtée, elle ne publie rien');
    regler({ welcome_image: '{', welcome_message: 'Bonjour' });
    assert.equal(legal.snapshots.welcome(db, GUILD, 'welcome').image, null);
});

test('image arrêtée : ses réglages restent, elle ne part pas', async () => {
    assert.deepEqual(await composer('welcome', { welcome_message: 'Salut', welcome_image: image({ enabled: false }) }), { content: 'Salut' });
});

function commande(channel) {
    const { execute } = require('../bot/commands/welcome');
    const member = membre(channel);
    member.guild.channels.cache.set('888888888888888888', { name: 'règlement' });
    member.guild.roles = { cache: new Map() };
    return async (sub, valeurs = {}) => {
        const vus = [];
        const noter = async (r) => { vus.push(r); };
        await execute({
            guild: member.guild, member, user: { ...member.user, id: MOCHI }, reply: noter, deferReply: async () => {}, editReply: noter,
            options: { getSubcommand: () => sub, getString: n => valeurs[n] ?? null },
        });
        return vus.at(-1);
    };
}
const enBase = () => JSON.parse(db.prepare('SELECT welcome_image FROM welcome_config').get().welcome_image);

test('/welcome image, test et imageoff', { skip: !images.disponible() }, async () => {
    const channel = salon(), lancer = commande(channel);
    regler({ welcome_channel: SALON, welcome_enabled: 1 });
    const pose = await lancer('image', { style: 'journal', phrase: 'Va lire <#888888888888888888>, **{username}** <:coucou:777777777777777777>' });
    assert.equal(pose.files.length, 1);
    assert.doesNotMatch(pose.content, /⚠️/);
    assert.deepEqual(enBase(), { enabled: true, style: 'journal', accent: null, text: 'Va lire #règlement, {username} :coucou:' });
    assert.equal((await lancer('test')).content, '✅ Message de test envoyé !');
    assert.equal(channel.envoyes[0].files.length, 1);

    db.prepare('UPDATE welcome_config SET welcome_image = ?').run(image({ accent: '#ffffff', text: 'Coucou' }));
    await lancer('image', { style: 'cinema' });
    assert.deepEqual([enBase().accent, enBase().text], ['#ffffff', 'Coucou'], 'même style : rien n\'est perdu');
    await lancer('image', { style: 'affiche' });
    assert.deepEqual([enBase().accent, enBase().text], [null, 'Coucou'], 'autre style : la phrase reste');

    await lancer('imageoff');
    assert.deepEqual([enBase().enabled, enBase().text], [false, 'Coucou']);
    await lancer('test');
    assert.match(channel.envoyes[1].content, /Bienvenue/);
    assert.equal(channel.envoyes[1].files, undefined);
});

test('/welcome : une image qui ne partira pas est annoncée', { skip: !images.disponible() }, async () => {
    const lancer = commande(salon({ joindre: false }));
    regler({ welcome_channel: SALON, welcome_enabled: 1 });
    assert.match((await lancer('image', { style: 'journal' })).content, /⚠️.*Joindre des fichiers/s);
    assert.match((await lancer('test')).content, /sans son image.*Joindre des fichiers/);
    regler({});
    assert.match((await lancer('image', { style: 'journal' })).content, /arrêtés/);
});

test('/welcome image demande le contrat à jour sur l\'instance publique', { skip: !images.disponible() }, async (t) => {
    const { recordAcceptance } = require('../api/services/contract');
    const mode = process.env.QUASAR_MODE;
    process.env.QUASAR_MODE = 'public';
    t.after(() => { if (mode === undefined) delete process.env.QUASAR_MODE; else process.env.QUASAR_MODE = mode; });
    const lancer = commande(salon());
    regler({});
    assert.match((await lancer('image', { style: 'journal' })).embeds[0].data.title, /Contrat/);
    assert.equal(db.prepare('SELECT welcome_image FROM welcome_config').get().welcome_image, null);
    recordAcceptance(MOCHI);
    await lancer('image', { style: 'journal' });
    assert.equal(enBase().style, 'journal');
});

test('mise à jour d\'une base plus ancienne : les colonnes sont ajoutées, les réglages gardés', () => {
    const Database = require('better-sqlite3');
    const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
    const { execFileSync } = require('node:child_process');
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'quasar-'));
    const fichier = path.join(dossier, 'q.db');
    const ancienne = new Database(fichier);
    ancienne.exec(`CREATE TABLE guilds (guild_id TEXT PRIMARY KEY, name TEXT);
        CREATE TABLE welcome_config (guild_id TEXT PRIMARY KEY, welcome_channel TEXT, welcome_message TEXT, welcome_embed TEXT, welcome_enabled INTEGER DEFAULT 0,
            leave_channel TEXT, leave_message TEXT, leave_embed TEXT, leave_enabled INTEGER DEFAULT 0);
        INSERT INTO welcome_config (guild_id, welcome_message, welcome_enabled) VALUES ('1', 'Salut', 1);`);
    ancienne.close();
    try {
        const lu = execFileSync(process.execPath, ['-e', 'const d=require("./api/services/database").getDb();process.stdout.write("LU"+JSON.stringify(d.prepare("SELECT * FROM welcome_config").get()));process.exit(0)'],
            { cwd: path.join(__dirname, '..'), env: { ...process.env, QUASAR_DB_PATH: fichier }, encoding: 'utf8' });
        const ligne = JSON.parse(lu.slice(lu.indexOf('LU') + 2));
        assert.deepEqual([ligne.welcome_message, ligne.welcome_enabled, ligne.welcome_image, ligne.leave_image], ['Salut', 1, null, null]);
    } finally {
        fs.rmSync(dossier, { recursive: true, force: true });
    }
});
