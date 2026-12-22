// Le soutien a une page commune à tous les services Venacity (vena.city/soutenir).
// L'ancienne adresse de Quasar doit y mener pour de bon, et aucune page de la vitrine
// ne doit plus renvoyer vers une page de soutien propre à Quasar.
process.env.QUASAR_DB_PATH = ':memory:';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApi, createSiteApi } = require('../api');

const PAGE_COMMUNE = 'https://vena.city/soutenir';
const serveurs = {};

before(async () => {
    const apps = { site: createSiteApi('site'), public: createApi({}, 'public'), bot: createApi({}, 'bot') };
    for (const [nom, app] of Object.entries(apps)) {
        serveurs[nom] = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
    }
});
after(() => Object.values(serveurs).forEach(s => s.close()));

const lire = (nom, chemin) =>
    fetch(`http://127.0.0.1:${serveurs[nom].address().port}${chemin}`, { redirect: 'manual' });

test('/soutenir renvoie vers la page de soutien commune', async () => {
    for (const nom of ['site', 'public']) {
        for (const chemin of ['/soutenir', '/soutenir.html']) {
            const res = await lire(nom, chemin);
            assert.equal(res.status, 301, `${nom} ${chemin}`);
            assert.equal(res.headers.get('location'), PAGE_COMMUNE, `${nom} ${chemin}`);
        }
    }
});

test('aucune page de la vitrine ne mène à une page de soutien locale', async () => {
    for (const chemin of ['/', '/ethique', '/pourquoi', '/nouveautes']) {
        const res = await lire('public', chemin);
        const html = await res.text();
        assert.equal(res.status, 200, chemin);
        assert.doesNotMatch(html, /href="\/soutenir/, chemin);
        assert.match(html, new RegExp(`href="${PAGE_COMMUNE}"`), chemin);
    }
});

test('une instance auto-hébergée n\'a pas de page de soutien', async () => {
    assert.equal((await lire('bot', '/soutenir')).status, 404);
});
