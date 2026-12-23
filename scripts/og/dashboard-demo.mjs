// Dashboard de démonstration : image de partage, et captures de la vitrine et du README.
//
// Sert dashboard/ tel quel et répond aux appels /api et /auth avec des données
// inventées (serveur « Le Repaire », compte « nova ») : aucune donnée réelle ne
// peut finir dans une image publique. Les animations d'apparition sont coupées,
// sinon une capture headless sort avec le titre et les cartes à opacité 0.
//
// Usage : node scripts/og/dashboard-demo.mjs [port]   (depuis la racine du dépôt)
// Une page précise : /dashboard/app.html?token=demo&vue=quotes (les noms de loadPage, dans dashboard/js/app.js)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dashboardDir = path.join(root, 'dashboard');
const port = Number(process.argv[2] || 4789);
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

const guild = { id: '100000000000000001', name: 'Le Repaire', icon: null };
const json = {
  '/auth/me': { authenticated: true, user: { id: '200000000000000002', username: 'nova', avatar: null } },
  '/api/contract/status': { required: false },
  '/api/breach/banner': [],
  '/api/guilds': [guild, { id: '100000000000000003', name: 'Atelier Pixel', icon: null }],
  [`/api/guilds/${guild.id}/modules`]: {
    moderation: { enabled: true }, welcome: { enabled: true }, reactionroles: { enabled: true },
    embeds: { enabled: true }, customcmds: { enabled: false }, tempvoice: { enabled: true },
    tickets: { enabled: true }, scheduled: { enabled: false }, quotes: { enabled: true },
  },
  '/api/presence': { isOwner: true, status: 'online', activity_type: 3, activity_text: 'quasar.vena.city' },
  '/api/version': { current: version, latest: version, updateAvailable: false },
  '/api/instance': {},
  '/api/nouveautes': { entries: [] },
  [`/api/guilds/${guild.id}/channels`]: [
    { id: '1', name: 'Accueil', type: 4 }, { id: '2', name: 'Support', type: 4 },
    ...['bienvenue', 'annonces', 'citations', 'discussions', 'support', 'journal'].map((name, i) => ({ id: String(10 + i), name, type: 0 })),
  ],
  [`/api/guilds/${guild.id}/roles`]: [['Staff', '#e879b9'], ['Jeux', '#5b8def'], ['Musique', '#2bb8a3'], ['Lecture', '#ffd23f']].map(([name, color], i) => ({ id: String(30 + i), name, color })),
  [`/api/guilds/${guild.id}/quotes`]: { config: { enabled: true, channel_id: '12', style: 'nebuleuse', accent: null }, warnings: [], images: true },
  [`/api/guilds/${guild.id}/tickets`]: { configured: true, enabled: true, staff_role_id: '30', category_id: '2', channel_id: '14', panel_title: '', panel_description: '', welcome_message: 'Un membre du staff va vous répondre sous peu. Décrivez votre problème en détail.' },
  [`/api/guilds/${guild.id}/tickets/list`]: {
    open: [{ id: 12, user_name: 'nova', opened_at: '2026-12-22 18:42:00' }, { id: 11, user_name: 'lumen', opened_at: '2026-12-22 16:05:00' }],
    recent_closed: [{ id: 10, user_name: 'spark', closed_at: '2026-12-21 20:14:00', close_reason: 'Réglé' }, { id: 9, user_name: 'brume', closed_at: '2026-12-20 11:30:00', close_reason: 'Rôle ajouté' }],
  },
  [`/api/guilds/${guild.id}/embeds`]: [
    { id: 1, name: 'soiree-jeux', data: { couleur: '#e879b9', titre: '🎮 Soirée jeux, vendredi 21 h', description: 'Rendez-vous dans le vocal **Le Repaire**.\nAu programme : deux parties courtes, puis un vote pour la suite.\n\nAucun niveau demandé, juste de la *bonne humeur*.', footer: 'Le Repaire' }, mention_roles: ['31'], mention_users: [], mention_everyone: false, mention_here: false },
    { id: 2, name: 'regles', data: { couleur: '#5b8def', titre: 'Les règles du serveur', description: 'Respect, bienveillance, et chaque sujet dans son salon.' }, mention_roles: [], mention_users: [], mention_everyone: false, mention_here: false },
    { id: 3, name: 'partenaires', data: { couleur: '#2bb8a3', titre: 'Serveurs amis', description: 'La liste, mise à jour chaque mois.' }, mention_roles: [], mention_users: [], mention_everyone: false, mention_here: false },
  ],
};
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.svg': 'image/svg+xml' };
const noAnimation = '<style>*,*::before,*::after{animation:none!important;transition:none!important}</style></head>';

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost'), p = decodeURIComponent(url.pathname), vue = url.searchParams.get('vue');
  if (p in json) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(json[p])); }
  if (p.startsWith('/api/') || p.startsWith('/auth/')) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{}'); }
  if (p.startsWith('/dashboard/')) {
    const file = path.join(root, path.normalize(p));
    if (!file.startsWith(dashboardDir + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const ext = path.extname(file);
    let body = fs.readFileSync(file);
    if (ext === '.html' || ext === '.js') body = body.toString('utf8').replaceAll('__VERSION__', version);
    if (ext === '.html') body = body.replace('</head>', noAnimation);
    // La vue demandée s'ouvre une fois la vue d'ensemble affichée.
    if (ext === '.html' && /^[a-z]+$/.test(vue ?? '')) body = body.replace('</body>', `<script>(function ouvrir() { if (document.querySelector('.modules-grid')) loadPage('${vue}'); else setTimeout(ouvrir, 50); })()</script></body>`);
    res.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream' });
    return res.end(body);
  }
  res.writeHead(302, { location: '/dashboard/app.html?token=demo' });
  res.end();
}).listen(port, '127.0.0.1', () => console.log(`Dashboard de démonstration : http://127.0.0.1:${port}/dashboard/app.html?token=demo (v${version})`));
