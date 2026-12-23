// Section « Essayez » de la vitrine : le moteur des images et ses polices doivent
// être servis hors de /dashboard, qui n'existe pas en mode `site`, et rester absents
// d'une instance auto-hébergée (mode `bot`), qui n'a pas de vitrine.
process.env.QUASAR_DB_PATH = ':memory:';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApi, createSiteApi } = require('../api');

const RACINE = path.join(__dirname, '..');
const serveurs = {};

before(async () => {
    const apps = { site: createSiteApi('site'), public: createApi({}, 'public'), bot: createApi({}, 'bot') };
    for (const [nom, app] of Object.entries(apps)) {
        serveurs[nom] = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    }
});
after(() => Object.values(serveurs).forEach(s => s.close()));

const lire = (nom, chemin) => fetch(`http://127.0.0.1:${serveurs[nom].address().port}${chemin}`);

// Chemins lus dans la page et dans son script : un fichier renommé fait échouer le test.
const script = fs.readFileSync(path.join(RACINE, 'public/cards-demo.js'), 'utf8');
const polices = [...script.matchAll(/^    \['[^']+', '([^']+)'/gm)].map(m => `/cards/fonts/${m[1]}.woff2`);
const images = [...new Set([...`${script}${fs.readFileSync(path.join(RACINE, 'public/index.html'), 'utf8')}`.matchAll(/\/img\/[a-z0-9/-]+\.(?:webp|jpg|avif)/g)].map(m => m[0]))].sort();
const presentes = fs.readdirSync(path.join(RACINE, 'public/img'), { recursive: true }).map(f => `/img/${f.replaceAll('\\', '/')}`).filter(f => /\.\w+$/.test(f)).sort();

test('la vitrine sert le moteur, les polices et les images de la section', async () => {
    assert.equal(polices.length, 7);
    // Aucune image citée ne manque, aucune image du dossier n'est devenue inutile.
    assert.deepEqual(images, presentes);
    for (const nom of ['site', 'public']) {
        for (const chemin of ['/cards/cards.js', '/cards-demo.js', ...polices, ...images]) {
            const res = await lire(nom, chemin);
            assert.equal(res.status, 200, `${nom} ${chemin}`);
            assert.doesNotMatch(res.headers.get('content-type'), /html/, `${nom} ${chemin}`);
        }
    }
});

test('le moteur servi par la vitrine est exactement celui du bot', async () => {
    const res = await lire('site', '/cards/cards.js');
    assert.equal(await res.text(), fs.readFileSync(path.join(RACINE, 'dashboard/js/cards.js'), 'utf8'));
});

test('une instance auto-hébergée ne sert pas la vitrine', async () => {
    assert.equal((await lire('bot', '/cards/cards.js')).status, 404);
    assert.equal((await lire('bot', '/cards-demo.js')).status, 404);
});
