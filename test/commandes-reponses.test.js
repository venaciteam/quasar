// Ce que les commandes disent doit être vrai : une aide qui renvoie vers une
// commande inexistante, une liste coupée sans le dire, un droit d'accès qui
// oublie des données. Défauts relevés en septembre 2026, corrigés en v4.14.0.
process.env.QUASAR_DB_PATH = ':memory:';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { DISABLED_COMMAND_FILES } = require('../bot/utils/disabledCommands');
const { getDb } = require('../api/services/database');

const DOSSIER = path.join(__dirname, '..', 'bot', 'commands');
const GUILDE = '900000000000000000';
const CIBLE = { id: '400000000000000000', tag: 'ada', toString: () => '<@400000000000000000>' };

/** nom → sous-commandes (vide si la commande n'en a pas) */
const COMMANDES = new Map();

before(() => {
    for (const f of fs.readdirSync(DOSSIER).filter(n => n.endsWith('.js') && !DISABLED_COMMAND_FILES.includes(n))) {
        const mod = require(path.join(DOSSIER, f));
        for (const commande of mod.data ? [mod] : Object.values(mod)) {
            if (!commande?.data) continue;
            const json = commande.data.toJSON();
            // type 1 : sous-commande. type 2 : groupe de sous-commandes.
            COMMANDES.set(json.name, (json.options || []).filter(o => o.type === 1 || o.type === 2).map(o => o.name));
        }
    }
    getDb().prepare('INSERT OR IGNORE INTO guilds (guild_id, name) VALUES (?, ?)').run(GUILDE, 'Serveur');
});

/** Exécute une commande avec une interaction minimale et rend l'embed envoyé. */
async function embedDe(fichier, suite = {}) {
    let charge;
    await require(path.join(DOSSIER, fichier)).execute({
        guild: { id: GUILDE, name: 'Serveur' },
        user: CIBLE,
        member: { permissions: { has: () => true } },
        options: { getUser: () => CIBLE },
        reply: async (c) => { charge = c; },
        ...suite,
    });
    return charge.embeds[0].toJSON();
}

const champ = (embed, motif) => embed.fields.find(f => motif.test(f.name));

test('/help ne cite que des commandes et sous-commandes qui existent', async () => {
    const embed = await embedDe('help.js');
    const citees = embed.fields.flatMap(f => [...f.value.matchAll(/`\/([a-z-]+)(?: ([a-z]+))?/g)]);
    assert.ok(citees.length > 20, 'extraction cassée : trop peu de commandes trouvées');
    for (const [, nom, sous] of citees) {
        assert.ok(COMMANDES.has(nom), `/help cite /${nom}, qui n'existe pas`);
        if (sous && COMMANDES.get(nom).length) {
            assert.ok(COMMANDES.get(nom).includes(sous), `/help cite /${nom} ${sous}, qui n'existe pas`);
        }
    }
});

test('aucun message du bot ne renvoie vers une sous-commande inexistante', () => {
    const fautes = [];
    (function parcourir(dossier) {
        for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
            const chemin = path.join(dossier, e.name);
            if (e.isDirectory()) { parcourir(chemin); continue; }
            if (!e.name.endsWith('.js') || DISABLED_COMMAND_FILES.includes(e.name)) continue;
            // Les commentaires donnent des exemples (/faq, /raid) : seul le code compte.
            const code = fs.readFileSync(chemin, 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
            for (const [, nom, sous] of code.matchAll(/`\/([a-z-]+) ([a-z]+)\\?`/g)) {
                if (COMMANDES.get(nom)?.length && !COMMANDES.get(nom).includes(sous)) fautes.push(`${e.name} → /${nom} ${sous}`);
            }
        }
    })(path.join(__dirname, '..', 'bot'));
    assert.deepEqual(fautes, []);
});

test('/warns dit quand la liste est coupée, et seulement dans ce cas', async () => {
    const db = getDb();
    const avertir = db.prepare(`INSERT INTO sanctions (guild_id, user_id, moderator_id, type, reason, active) VALUES (?, ?, '1', 'warn', 'motif', 1)`);
    for (let i = 0; i < 15; i += 1) avertir.run(GUILDE, CIBLE.id);
    assert.equal((await embedDe('warns.js')).footer.text, '15 actif(s) / 15 total');

    avertir.run(GUILDE, CIBLE.id);
    const embed = await embedDe('warns.js');
    assert.equal(embed.footer.text, '16 actif(s) / 16 total · seuls les 15 plus récents sont affichés');
    assert.equal(embed.description.split('\n').length, 15);
});

test('/mes-donnees annonce les dossiers d\'arbitrage et les demandes de suppression', async () => {
    const db = getDb();
    const avant = await embedDe('mesdonnees.js');
    assert.equal(champ(avant, /arbitrage/), undefined, 'rien à annoncer, rien d\'affiché');
    assert.equal(champ(avant, /demandes de suppression/), undefined);

    const dossier = db.prepare(`INSERT INTO defer_cases (guild_id, target_user_id, source, status) VALUES (?, ?, 'honeypot', ?)`);
    dossier.run(GUILDE, CIBLE.id, 'pending');
    dossier.run(GUILDE, CIBLE.id, 'resolved');
    dossier.run(GUILDE, '499999999999999999', 'pending'); // une autre personne : jamais compté
    db.prepare(`INSERT INTO erasure_requests (guild_id, subject_id, category, requested_at, due_at, status, source)
                VALUES (?, ?, 'mixed', 1, 2, 'pending', 'command')`).run(GUILDE, CIBLE.id);

    const embed = await embedDe('mesdonnees.js');
    assert.match(champ(embed, /arbitrage/).value, /\*\*2\*\* dossier.*\*\*1\*\* en attente/);
    assert.match(champ(embed, /demandes de suppression/).value, /\*\*1\*\* demande/);
});
