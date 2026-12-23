// Le soutien et l'éthique ont une page commune à tous les services Venacity, sur
// vena.city. Les anciennes adresses de Quasar doivent y mener pour de bon, et aucune
// page de la vitrine ne doit plus renvoyer vers une version propre à Quasar.
// « Un mot de la créatrice » (/pourquoi) est retirée : son adresse ramène à l'accueil.
process.env.QUASAR_DB_PATH = ':memory:';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApi, createSiteApi } = require('../api');

const PAGES_COMMUNES = ['soutenir', 'ethique'];
const serveurs = {};

before(async () => {
    const apps = { site: createSiteApi('site'), public: createApi({}, 'public'), bot: createApi({}, 'bot') };
    for (const [nom, app] of Object.entries(apps)) {
        serveurs[nom] = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    }
});
after(() => Object.values(serveurs).forEach(s => s.close()));

const lire = (nom, chemin) =>
    fetch(`http://127.0.0.1:${serveurs[nom].address().port}${chemin}`, { redirect: 'manual' });

test('/soutenir et /ethique renvoient vers les pages communes', async () => {
    for (const nom of ['site', 'public']) {
        for (const page of PAGES_COMMUNES) {
            for (const chemin of [`/${page}`, `/${page}.html`]) {
                const res = await lire(nom, chemin);
                assert.equal(res.status, 301, `${nom} ${chemin}`);
                assert.equal(res.headers.get('location'), `https://vena.city/${page}`, `${nom} ${chemin}`);
            }
        }
    }
});

test('aucune page de la vitrine ne mène à une version locale des pages communes', async () => {
    for (const chemin of ['/', '/nouveautes']) {
        const res = await lire('public', chemin);
        const html = await res.text();
        assert.equal(res.status, 200, chemin);
        for (const page of PAGES_COMMUNES) {
            assert.doesNotMatch(html, new RegExp(`href="/${page}`), chemin);
            assert.match(html, new RegExp(`href="https://vena\\.city/${page}"`), chemin);
        }
    }
});

test('/pourquoi ramène à l\'accueil, et plus rien n\'y mène', async () => {
    for (const nom of ['site', 'public']) {
        for (const chemin of ['/pourquoi', '/pourquoi.html']) {
            const res = await lire(nom, chemin);
            assert.equal(res.status, 301, `${nom} ${chemin}`);
            assert.equal(res.headers.get('location'), '/', `${nom} ${chemin}`);
        }
        for (const chemin of ['/', '/nouveautes', '/sitemap.xml']) {
            const html = await (await lire(nom, chemin)).text();
            assert.doesNotMatch(html, /\/pourquoi|data-vnct-app-menu="[^"]*pourquoi/, `${nom} ${chemin}`);
        }
    }
});

test('une instance auto-hébergée ne sert ni ne redirige ces pages', async () => {
    for (const page of [...PAGES_COMMUNES, 'pourquoi']) assert.equal((await lire('bot', `/${page}`)).status, 404, page);
});
