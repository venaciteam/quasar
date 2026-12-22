// Citations : qui est cité, ce que devient le message d'origine, qui peut retirer.
//
// Deux erreurs seraient graves ici, et silencieuses : prêter une phrase à la mauvaise
// personne, et effacer un message sans l'avoir remplacé.
process.env.QUASAR_DB_PATH = ':memory:';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { MessageType, PermissionFlagsBits } = require('discord.js');

const { getDb } = require('../api/services/database');
const { lireCitation } = require('../bot/modules/quotes/text');
const quotes = require('../bot/modules/quotes');
const images = require('../bot/images');
const { handleQuoteInteraction } = require('../bot/interactions/quotes');
const messageDelete = require('../bot/events/messageDelete');

const GUILD = '111111111111111111';
const SALON = '222222222222222222';
const LOU = '333333333333333333';
const MOCHI = '444444444444444444';
const AUTRE = '555555555555555555';

const db = getDb();
db.prepare('INSERT OR IGNORE INTO guilds (guild_id, name) VALUES (?, ?)').run(GUILD, 'Le Repaire');

// Aucune image n'est téléchargée pendant les tests : la photo de secours prend le relais.
const adresses = [];
global.fetch = async (url) => { adresses.push(String(url)); throw new Error('hors ligne'); };
console.warn = () => {};

const noms = { [LOU]: 'Lou', [MOCHI]: 'Mochi', [AUTRE]: 'Zoé' };
const membre = id => ({ id, displayName: noms[id], displayAvatarURL: () => `https://cdn.discordapp.com/avatars/${id}/a.png` });

function salon(perms = () => true) {
    const envoyes = [];
    return {
        id: SALON, envoyes,
        guild: { members: { me: {} } },
        permissionsFor: () => ({ has: perms }),
        send: async (envoi) => {
            const carte = { id: `90000000000000000${envoyes.length}`, envoi, supprime: false, delete: async () => { carte.supprime = true; } };
            envoyes.push(carte);
            return carte;
        },
    };
}

let suivant = 0;
function message(content, options = {}) {
    const membres = new Map(Object.keys(noms).map(id => [id, membre(id)]));
    const m = {
        id: `80000000000000000${suivant++}`, content, channelId: SALON, guildId: GUILD, type: MessageType.Default,
        author: { id: LOU, bot: false }, member: membre(LOU), webhookId: null,
        attachments: new Map(), stickers: new Map(), createdAt: new Date('2027-01-01T12:00:00Z'),
        channel: salon(), client: { users: { fetch: async id => membre(id) } },
        mentions: { members: membres, users: new Map() },
        guild: { id: GUILD, name: 'Le Repaire', members: { cache: membres, fetch: async (id) => { if (!membres.has(id)) throw Object.assign(new Error('Unknown Member'), { code: 10007 }); return membres.get(id); } }, roles: { cache: new Map() }, channels: { cache: new Map() } },
        avis: [], supprime: false,
        delete: async () => { m.supprime = true; },
        reply: async (r) => { m.avis.push(r); return { delete: async () => {} }; },
        ...options,
    };
    return m;
}
const lire = (content, options) => lireCitation(message(content, options));

beforeEach(() => {
    db.prepare('DELETE FROM quotes_config').run();
    db.prepare('DELETE FROM honeypot_config').run();
    db.prepare('DELETE FROM legal_journal').run();
    quotes.enregistrerConfig(GUILD, { enabled: 1, channel_id: SALON });
});

// ─── Qui est cité ───────────────────────────────────────────────────────────

test('sans mention, la citation est de la personne qui écrit', () => {
    const lu = lire('Je ne suis pas en retard.');
    assert.equal(lu.citeId, LOU);
    assert.equal(lu.texte, 'Je ne suis pas en retard.');
});

test('mention au début ou à la fin : la personne mentionnée, et la mention quitte le texte', () => {
    for (const brut of [
        `<@${MOCHI}> Je ne suis pas en retard.`, `<@!${MOCHI}> : Je ne suis pas en retard.`,
        `Je ne suis pas en retard. <@${MOCHI}>`, `Je ne suis pas en retard. - <@${MOCHI}>`,
        `Je ne suis pas en retard. (<@${MOCHI}>)`, `Je ne suis pas en retard.\n— <@${MOCHI}>.`,
        `*Je ne suis pas en retard.* **<@${MOCHI}>**`, `**Je ne suis pas en retard. <@${MOCHI}>**`,
        `**<@${MOCHI}>** Je ne suis pas en retard.`, `<@${MOCHI}> **Je ne suis pas en retard.**`,
    ]) {
        const lu = lire(brut);
        assert.equal(lu.citeId, MOCHI, brut);
        assert.equal(lu.texte, 'Je ne suis pas en retard.', brut);
    }
});

test('mention au milieu : elle reste dans la phrase et ne désigne personne', () => {
    const lu = lire(`J'ai dit à <@${MOCHI}> de venir.`);
    assert.equal(lu.citeId, LOU);
    assert.equal(lu.texte, 'J\'ai dit à @Mochi de venir.');
});

test('mentions aux deux bouts : la fin signe, sauf si le début se lit comme une réplique', () => {
    const fin = lire(`<@${AUTRE}> t'es où ? <@${MOCHI}>`);
    assert.equal(fin.citeId, MOCHI);
    assert.equal(fin.texte, '@Zoé t\'es où ?');
    const debut = lire(`<@${MOCHI}> : j'aime bien <@${AUTRE}>`);
    assert.equal(debut.citeId, MOCHI);
    assert.equal(debut.texte, 'j\'aime bien @Zoé');
});

// ─── Le texte ───────────────────────────────────────────────────────────────

test('chaque mise en forme Discord est retirée, même imbriquée', () => {
    for (const [brut, attendu] of [
        ['Un mot en **gras** ici', 'Un mot en gras ici'], ['*a* _b_ __c__ ~~d~~ `e`', 'a b c d e'], ['***tout***', 'tout'],
        ['__**souligné gras**__', 'souligné gras'], ['~~__***les quatre***__~~', 'les quatre'], ['_**ital gras**_', 'ital gras'],
        ['*gras* **et *imbriqué* dedans**', 'gras et imbriqué dedans'], [`__**ici**__ <@${MOCHI}>`, 'ici'],
        ['# Titre\n> cité', 'Titre\ncité'],
        ['2 * 3 * 4 = 24', '2 * 3 * 4 = 24'], ['mon_nom_de_fichier', 'mon_nom_de_fichier'], ['\\*échappé\\*', '*échappé*'],
    ]) {
        assert.equal(lire(brut).texte, attendu, brut);
    }
});

test('ancien format « nom, date : phrase » : expliqué, jamais transformé', () => {
    for (const brut of [
        '**Mochi**, 12/03/2025 : *Je suis en retard.*', 'Mochi - 12/03 : bla', '**Mochi 12 mars 2025 :**\n"bla"', '__Mochi__ (1er février 2024) : bla',
        'Mochi, le 3 août : bla', 'Mochi 12.03.25: bla', 'Mochi 2025-03-12 : bla', '12/03/2025, Mochi du Repaire : bla', 'Mochi, 12/03/2025 14:30 : bla',
        `<@${MOCHI}>, 12/03/2025 : bla`, `Mochi, 12/03/2025 : bla <@${MOCHI}>`,
    ]) {
        assert.match(lire(brut).refus || '', /Plus besoin/, brut);
    }
    for (const brut of ['Rendez-vous à 12:30', 'Le ratio est 3/4 non ?', 'Mon avis : dormir', 'Il est né en mai : c\'est le printemps', 'Le 14 juillet, c\'est férié', 'On a gagné 12-3']) {
        assert.equal(lire(brut).texte, brut);
    }
});

test('retirer la mention n\'emporte ni smiley, ni texte barré, ni ponctuation utile', () => {
    for (const [brut, attendu] of [
        [`J'ai perdu :( <@${MOCHI}>`, 'J\'ai perdu :('], [`<@${MOCHI}> :( j'ai perdu`, ':( j\'ai perdu'],
        [`J'ai ~~gagné~~ <@${MOCHI}>`, 'J\'ai gagné'], [`Tu viens ? <@${MOCHI}>`, 'Tu viens ?'],
        [`Bref (enfin) <@${MOCHI}>`, 'Bref (enfin)'], [`Mon avis : <@${MOCHI}>`, 'Mon avis'],
    ]) {
        assert.deepEqual([lire(brut).texte, lire(brut).citeId], [attendu, MOCHI], brut);
    }
});

test('les guillemets saisis ne partent que s\'ils entourent toute la phrase', () => {
    const q = t => images.cards.entreGuillemets(t).replace(/\u00a0/g, ' ');
    assert.equal(q('"Salut"'), '« Salut »');
    assert.equal(q('Il a dit "bonjour"'), '« Il a dit "bonjour" »');
    assert.equal(q('"a" et "b"'), '« "a" et "b" »');
});

test('mise en forme, salons, rôles et émojis personnalisés deviennent lisibles', () => {
    const m = message('**Gras** et _italique_ dans <#666666666666666666>, dixit <@&777777777777777777> <:chat:888888888888888888> nom_de_fichier \\*ok\\*');
    m.guild.channels.cache.set('666666666666666666', { name: 'général' });
    m.guild.roles.cache.set('777777777777777777', { name: 'Équipe' });
    const lu = lireCitation(m);
    assert.equal(lu.texte, 'Gras et italique dans #général, dixit @Équipe \uE000 nom_de_fichier *ok*');
    assert.match(lu.alternatif, /@Équipe :chat: nom_de_fichier/);
    assert.deepEqual(lu.emojiUrls, ['https://cdn.discordapp.com/emojis/888888888888888888.png?size=96']);
});

test('un message sans phrase, ou avec un lien que l\'image perdrait, n\'est pas une citation', () => {
    for (const brut of ['', '   ', `<@${MOCHI}>`, 'https://tenor.com/view/chat-123', 'Va voir [ce site](https://exemple.fr/a)', 'Regarde https://exemple.fr/a', '...', '😂😂', '<:chat:888888888888888888>', '\u200B']) {
        assert.equal(lire(brut), null, JSON.stringify(brut));
    }
});

test('trop long ou masqué : refus expliqué', () => {
    assert.match(lire('a'.repeat(301)).refus, /301 caractères/);
    assert.equal(lire('a'.repeat(300)).texte.length, 300);
    for (const fin of ['', ` <@${MOCHI}>`, `<@${MOCHI}>`, ` - <@${MOCHI}>`]) {
        assert.match(lire(`Le coupable est ||le jardinier||${fin}`).refus, /masqué/, fin);
    }
});

test('aucun message fabriqué exprès ne peut occuper le bot', () => {
    const m = `<@${MOCHI}>`;
    for (const brut of [
        `a${' '.repeat(1330)}${'*'.repeat(2660)}a`, `a${' '.repeat(1330)}${'_'.repeat(2660)}a`, `a${'\n'.repeat(2000)}${'*'.repeat(1990)}a`,
        `a${'- '.repeat(1999)}`, `a${' *'.repeat(1999)}`, `x${'*a '.repeat(480)}${m}`, `x${'[('.repeat(700)}${m}`, `x${'||'.repeat(1900)}`,
        `x${'~~a'.repeat(1300)}`, `x${'`a'.repeat(1900)}`, `x${'e\u0301\u0301\u0301\u0301\u0301'.repeat(600)}`, `x${m.repeat(170)}`, `x${'<@'.repeat(1900)}`,
    ]) {
        const depart = performance.now();
        lire(brut);
        const duree = performance.now() - depart;
        assert.ok(duree < 250, `${JSON.stringify(brut.slice(0, 20))} : ${Math.round(duree)} ms`);
    }
});

test('un caractère privé tapé dans le message ne peut pas se faire passer pour un émoji', () => {
    assert.equal(lire('Salut \uE000\u202E toi').texte, 'Salut toi');
});

// ─── Le déroulé dans le salon ───────────────────────────────────────────────

test('l\'image part sans notifier personne, puis l\'original disparaît', async () => {
    const m = message(`Je ne suis pas en retard. <@${MOCHI}>`);
    const ordre = [];
    const envoyer = m.channel.send, effacer = m.delete;
    m.channel.send = async (e) => { ordre.push('image'); return envoyer(e); };
    m.delete = async () => { ordre.push('suppression'); return effacer(); };
    await quotes.traiterMessage(m);

    assert.deepEqual(ordre, ['image', 'suppression']);
    const { envoi, id } = m.channel.envoyes[0];
    assert.equal(envoi.content, `Citation de <@${MOCHI}>, ajoutée par <@${LOU}>`);
    assert.deepEqual(envoi.allowedMentions, { parse: [] });
    assert.equal(envoi.components[0].toJSON().components[0].custom_id, `quote_remove_${MOCHI}_${LOU}`);
    if (images.disponible()) {
        const [fichier] = envoi.files;
        assert.equal(fichier.name, 'citation.jpg');
        assert.deepEqual([...fichier.attachment.subarray(0, 2)], [0xFF, 0xD8], 'le fichier est un JPEG');
        assert.match(fichier.description, /Je ne suis pas en retard.*Mochi, 1er janvier 2027/);
        assert.ok(adresses.some(a => a.includes(MOCHI)), 'la photo est celle de la personne citée');
    }
    const ligne = db.prepare('SELECT * FROM legal_journal').all();
    assert.equal(ligne.length, 1);
    assert.deepEqual([ligne[0].content_id, ligne[0].content_type, ligne[0].operation, ligne[0].author_id], [`${GUILD}:${id}`, 'quote', 'create', LOU]);
    assert.ok(!JSON.stringify(ligne).includes('retard'), 'le journal ne contient jamais la phrase');
});

test('l\'image n\'est pas partie : le message reste', async () => {
    const m = message('Une phrase.');
    m.channel.send = async () => { throw new Error('refusé'); };
    await assert.rejects(quotes.traiterMessage(m), /refusé/);
    assert.equal(m.supprime, false);
});

test('message supprimé pendant le dessin : l\'image est retirée, rien n\'est republié', async () => {
    const m = message('Une phrase modérée.');
    m.delete = async () => { throw Object.assign(new Error('Unknown Message'), { code: 10008 }); };
    await quotes.traiterMessage(m);
    assert.equal(m.channel.envoyes[0].supprime, true);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM legal_journal').get().n, 0);
});

test('suppression refusée : pas de doublon, l\'image est retirée', async () => {
    const m = message('Une phrase.');
    m.delete = async () => { throw Object.assign(new Error('Refus'), { code: 60003 }); };
    await assert.rejects(quotes.traiterMessage(m), /Refus/);
    assert.equal(m.channel.envoyes[0].supprime, true);
});

test('coupure réseau pendant la suppression : l\'image reste, la phrase ne peut pas être perdue', async () => {
    const m = message('Une phrase.');
    m.delete = async () => { throw new Error('socket hang up'); };
    await quotes.traiterMessage(m);
    assert.equal(m.channel.envoyes[0].supprime, false);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM legal_journal').get().n, 1);
});

test('file d\'images pleine : un avis, pas une panne', { skip: !images.disponible() }, async (t) => {
    const vrai = global.fetch;
    let ouvrir;
    const porte = new Promise((r) => { ouvrir = r; });
    t.after(() => { global.fetch = vrai; });
    global.fetch = async () => { await porte; throw new Error('hors ligne'); };
    const occupees = Array.from({ length: 20 }, () => images.fabriquerCarte({ texte: 'x', nom: 'x', serveur: 'x', date: 'x', detail: 'x', legende: 'x', rubrique: 'x', photoUrl: 'https://cdn.discordapp.com/a.png' }, {}));
    // Un autre salon : l'avis, déjà affiché dans le premier, n'y serait pas répété.
    const ailleurs = '777777777777777777';
    quotes.enregistrerConfig(GUILD, { channel_id: ailleurs });
    const m = message('Une phrase.', { channelId: ailleurs });
    await quotes.traiterMessage(m);
    assert.match(m.avis[0].content, /Trop de citations/);
    assert.equal(m.supprime, false);
    ouvrir();
    await Promise.all(occupees);
});

test('une personne qui ne pourrait pas retirer sa citation ne peut pas être citée', async () => {
    const partie = message('J\'ai triché. <@666666666666666666>');
    const exclue = message(`J'ai triché. <@${MOCHI}>`, { channel: { ...salon(), permissionsFor: qui => ({ has: () => qui.id !== MOCHI }) } });
    for (const m of [partie, exclue]) {
        await quotes.traiterMessage(m);
        assert.equal(m.channel.envoyes.length, 0);
        assert.equal(m.supprime, false);
    }
    assert.match(partie.avis[0].content, /ne pourrait pas retirer/);
});

test('un autre serveur ne peut pas prendre la place des réglages de ce salon', async () => {
    quotes.enregistrerConfig('999999999999999999', { enabled: 1, channel_id: SALON, style: 'affiche' });
    assert.equal(quotes.configDuSalon(GUILD, SALON).guild_id, GUILD);
    const m = message('Une phrase.');
    await quotes.traiterMessage(m);
    assert.equal(m.supprime, true);
});

test('salon piège : un autre serveur ne peut pas le désarmer', async () => {
    const piege = require('../bot/events/messageCreate');
    const poser = db.prepare('INSERT INTO honeypot_config (guild_id, channel_id, enabled) VALUES (?, ?, 1)');
    poser.run(GUILD, '777777777777777777');
    poser.run('999999999999999999', '777777777777777777');
    piege.invalidateConfig();
    let lu = false;
    // Le module ne consulte l'auteur qu'une fois le salon reconnu comme piège.
    await piege.execute({ channelId: '777777777777777777', guildId: GUILD, guild: { id: GUILD }, type: MessageType.Default, get author() { lu = true; return null; } });
    assert.equal(lu, true);
});

test('ce qui n\'est pas une phrase écrite par un membre est laissé tel quel', async () => {
    const cas = {
        réponse: { type: MessageType.Reply }, 'message système': { type: MessageType.UserJoin },
        robot: { author: { id: LOU, bot: true } }, webhook: { webhookId: '1' },
        'pièce jointe': { attachments: new Map([['1', {}]]) }, autocollant: { stickers: new Map([['1', {}]]) },
        'autre salon': { channelId: '999999999999999999' }, 'permission manquante': { channel: salon(p => p !== PermissionFlagsBits.ManageMessages) },
    };
    for (const [nom, options] of Object.entries(cas)) {
        const m = message('Une phrase.', options);
        await quotes.traiterMessage(m);
        assert.equal(m.channel.envoyes.length, 0, nom);
        assert.equal(m.supprime, false, nom);
    }
});

test('citation trop longue : un avis, et le message reste', async () => {
    const m = message('a'.repeat(400));
    await quotes.traiterMessage(m);
    assert.equal(m.avis.length, 1);
    assert.equal(m.supprime, false);
});

test('serveur suspendu ou module arrêté : rien ne se passe', async () => {
    db.prepare('UPDATE guilds SET suspended = 1 WHERE guild_id = ?').run(GUILD);
    const suspendu = message('Une phrase.');
    await quotes.traiterMessage(suspendu);
    db.prepare('UPDATE guilds SET suspended = 0 WHERE guild_id = ?').run(GUILD);
    quotes.enregistrerConfig(GUILD, { enabled: 0 });
    const arrete = message('Une phrase.');
    await quotes.traiterMessage(arrete);
    assert.equal(suspendu.channel.envoyes.length + arrete.channel.envoyes.length, 0);
});

test('un afflux ne prépare que cinq citations à la fois par serveur', async () => {
    const lot = Array.from({ length: 8 }, (_, i) => message(`Phrase numéro ${i}.`));
    await Promise.all(lot.map(m => quotes.traiterMessage(m)));
    assert.equal(lot.filter(m => m.supprime).length, 5);
    assert.equal(lot.reduce((n, m) => n + m.avis.length, 0), 1, 'un seul avis pour tout le lot');
    const apres = message('Une de plus.');
    await quotes.traiterMessage(apres);
    assert.equal(apres.supprime, true, 'le compteur est bien rendu');
});

test('sans module d\'images, la citation part en embed', async (t) => {
    t.mock.method(images, 'disponible', () => false);
    const m = message(`On *ferme* ! <@${MOCHI}>`);
    await quotes.traiterMessage(m);
    const { envoi } = m.channel.envoyes[0];
    assert.equal(envoi.files, undefined);
    assert.match(envoi.embeds[0].data.description, /On ferme/);
    assert.equal(envoi.embeds[0].data.author.name, 'Mochi');
    assert.equal(m.supprime, true);
});

test('le remplacement ne produit pas de « Message supprimé » dans les journaux', async (t) => {
    db.prepare("INSERT OR REPLACE INTO modules (guild_id, module_name, enabled, config) VALUES (?, 'moderation', 1, ?)")
        .run(GUILD, JSON.stringify({ logChannel: 'log', enabledLogs: { msg_delete: true } }));
    t.after(() => db.prepare('DELETE FROM modules').run());
    const journal = [];
    const guild = { id: GUILD, channels: { cache: new Map([['log', { send: async e => journal.push(e) }]]) } };
    const m = message('Une phrase.');
    await quotes.traiterMessage(m);
    await messageDelete.execute({ ...m, guild });
    assert.equal(journal.length, 0);
    await messageDelete.execute({ ...message('Un autre message'), guild });
    assert.equal(journal.length, 1, 'une vraie suppression reste journalisée');
});

// ─── Retirer ────────────────────────────────────────────────────────────────

function clic(userId, { moderation = false, customId = quotes.customId(MOCHI, LOU), erreur } = {}) {
    const i = {
        customId, user: { id: userId }, isButton: () => true, reponses: [], accuse: false, supprime: false,
        guild: { id: GUILD, channels: { cache: new Map() } },
        memberPermissions: { has: p => moderation && p === PermissionFlagsBits.ManageMessages },
        message: { id: '900000000000000001', channelId: SALON, delete: async () => { if (erreur) throw erreur; i.supprime = true; } },
        deferUpdate: async () => { i.accuse = true; }, reply: async r => i.reponses.push(r),
    };
    return i;
}

test('la personne citée, celle qui a ajouté et la modération peuvent retirer', async () => {
    for (const [id, options] of [[MOCHI], [LOU], [AUTRE, { moderation: true }]]) {
        const i = clic(id, options);
        await handleQuoteInteraction(i);
        assert.equal(i.supprime, true, noms[id]);
        assert.equal(i.accuse, true);
    }
    const lignes = db.prepare('SELECT operation, author_id FROM legal_journal').all();
    assert.deepEqual(lignes.map(l => [l.operation, l.author_id]), [['delete', MOCHI], ['delete', LOU], ['delete', AUTRE]]);
});

test('toute autre personne reçoit un refus, visible d\'elle seule', async () => {
    const i = clic(AUTRE);
    await handleQuoteInteraction(i);
    assert.equal(i.supprime, false);
    assert.equal(i.reponses[0].ephemeral, true);
});

test('un échec de suppression ne modifie pas la citation publique', async () => {
    const i = clic(MOCHI, { erreur: Object.assign(new Error('Missing Permissions'), { code: 50013 }) });
    await assert.rejects(handleQuoteInteraction(i));
    assert.equal(i.accuse, false, 'accuser réception d\'abord ferait écrire l\'erreur dans la citation');
});

// ─── Réglages ───────────────────────────────────────────────────────────────

test('changer un réglage conserve les autres, et prend effet aussitôt', () => {
    quotes.enregistrerConfig(GUILD, { style: 'journal', accent: '#112233' });
    const c = quotes.configDuSalon(GUILD, SALON);
    assert.deepEqual([c.style, c.accent, c.enabled], ['journal', '#112233', 1]);
    quotes.enregistrerConfig(GUILD, { enabled: 0 });
    assert.equal(quotes.configDuSalon(GUILD, SALON), undefined);
});

test('/citations demande le contrat à jour sur l\'instance publique, sauf pour arrêter', async (t) => {
    const { execute } = require('../bot/commands/citations');
    const { recordAcceptance } = require('../api/services/contract');
    const mode = process.env.QUASAR_MODE;
    process.env.QUASAR_MODE = 'public';
    t.after(() => { if (mode === undefined) delete process.env.QUASAR_MODE; else process.env.QUASAR_MODE = mode; });
    const lancer = async (sub) => {
        const reponses = [];
        await execute({ guild: { id: GUILD }, user: { id: AUTRE }, options: { getSubcommand: () => sub, getString: () => 'affiche' }, reply: async r => reponses.push(r) });
        return reponses[0].embeds[0].data.title;
    };
    assert.match(await lancer('style'), /Contrat à accepter/);
    assert.match(await lancer('off'), /arrêtées/);
    recordAcceptance(AUTRE);
    assert.match(await lancer('style'), /Style enregistré/);
    assert.equal(quotes.lireConfig(GUILD).style, 'affiche');
});

test('/citations explication : le bot écrit dans le salon, même fonction arrêtée', async () => {
    const { execute } = require('../bot/commands/citations');
    const channel = salon();
    const moi = { displayName: 'Quasar', displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/1/q.png' };
    const guild = { id: GUILD, name: 'Le Repaire', members: { me: moi }, channels: { cache: new Map([[SALON, channel]]) } };
    channel.guild = guild;
    const lancer = async () => {
        const vus = [];
        const noter = async (r) => { if (r.embeds) vus.push(r.embeds[0].data); };
        await execute({ guild, user: { id: LOU }, options: { getSubcommand: () => 'explication' }, reply: noter, deferReply: noter, editReply: noter });
        return vus[0];
    };
    assert.match((await lancer()).title, /envoyée/);
    const { envoi } = channel.envoyes[0];
    const texte = JSON.stringify(envoi.embeds[0].data);
    assert.match(texte, /@pseudo/);
    assert.doesNotMatch(texte, /<@/);
    assert.deepEqual(envoi.allowedMentions, { parse: [] });
    if (images.disponible()) assert.equal(envoi.embeds[0].data.image.url, `attachment://${envoi.files[0].name}`);

    quotes.enregistrerConfig(GUILD, { enabled: 0 });
    assert.match((await lancer()).description, /encore \*\*arrêtées/);
    assert.equal(channel.envoyes.length, 2);

    quotes.enregistrerConfig(GUILD, { channel_id: null });
    assert.match((await lancer()).title, /Aucun salon/);
    assert.equal(channel.envoyes.length, 2);
});

test('le départ du serveur efface les réglages', () => {
    const { PURGE_STEPS } = require('../bot/modules/retention/purge');
    assert.ok(PURGE_STEPS.some(s => s.table === 'quotes_config'));
});
