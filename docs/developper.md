# Développer Quasar

Pile technique : Node.js 22 et discord.js 14 pour le bot, Express pour l'API et le dashboard, SQLite (better-sqlite3) pour les données, HTML, CSS et JavaScript sans framework pour les pages.

## Structure du projet

```
quasar/
├── index.js              # Point d'entrée
├── setup.sh              # Script d'installation
├── bot/
│   ├── commands/         # Commandes slash (26 déployées)
│   ├── events/           # Event handlers Discord
│   ├── interactions/     # Button/select handlers
│   ├── modules/          # Modules à part entière : antiraid, defer (arbitrage),
│   │                     #   breach (violation de données), erasure (effacement),
│   │                     #   retention (conservation et purge), scheduler
│   └── utils/            # Utilitaires partagés
├── api/
│   ├── routes/           # Routes API REST
│   ├── middleware/        # Auth JWT
│   └── services/         # Database SQLite
├── dashboard/
│   ├── index.html        # Login page
│   ├── app.html          # Dashboard SPA
│   ├── js/               # Frontend logic
│   └── css/              # Styles
├── public/               # Vitrine publique du projet
│   └── partials/         # Chrome mutualisé (header, menu, scripts)
├── content/              # Seed du journal des nouveautés
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── LICENSE               # AGPL-3.0
├── NOTICE                # Noms et marques (non couverts par la licence)
└── data/                 # Volume Docker (SQLite + nouveautes.json)
```

> **Un module inerte reste dans le dépôt.** La lecture audio a été coupée en v3.2.0 : `bot/modules/music/` et trois fichiers de commandes sont toujours là, mais rien ne tournerait en l'état — les commandes ne sont plus déployées ([`bot/utils/disabledCommands.js`](../bot/utils/disabledCommands.js)), `ffmpeg` et `yt-dlp` ne sont plus installés dans l'image, et les dépendances npm de lecture audio ne sont plus dans `package.json`. Pour la remettre dans un fork, la marche à suivre est en commentaire dans `disabledCommands.js` et en tête du [`Dockerfile`](../Dockerfile) ; les dépendances npm sont à réinstaller en plus.

Le dépôt contient à la fois le bot avec son dashboard, et la vitrine publique du projet (`public/`) — les deux vivaient auparavant dans deux dépôts séparés. Ce qu'un déploiement sert dépend de la variable `QUASAR_MODE` :

- `bot` (défaut) — bot Discord + dashboard, le cas de l'auto-hébergement ;
- `site` — vitrine seule, sans bot ni base de données ;
- `public` — instance publique : bot, dashboard et vitrine.

Le mode décide de ce qui démarre et de ce qui est servi, rien de plus. L'affichage de la carte « Sans rien installer » sur la vitrine relève d'une variable distincte, `PUBLIC_INSTANCE_OPEN` (défaut : `false`), qui ne change pas l'accessibilité du dashboard lui-même : quand elle est fermée, la carte est retirée du HTML servi et l'accueil n'affiche que l'autohébergement.

En auto-hébergement, rien ne change : sans cette variable, Quasar démarre en mode `bot`, et la vitrine n'est pas servie du tout.

### Les pages de la vitrine

| URL | Contenu |
|---|---|
| `/` | Accueil : les deux façons d'utiliser Quasar, l'argument « premium sans palier », les engagements sur la vie privée |
| `/ethique` | Redirige vers [vena.city/ethique](https://vena.city/ethique), la page éthique commune aux services Venacity |
| `/nouveautes` | Le journal des mises à jour (voir ci-dessous) |
| `/soutenir` | Redirige vers [vena.city/soutenir](https://vena.city/soutenir), la page de soutien commune aux services Venacity |

Toutes partagent la même barre du haut (menu « … », bascule de thème) et le même pied de page, mutualisés dans `public/partials/`. Les liens légaux figurent dans le menu et dans le pied de page.

### Le journal des nouveautés

La page `/nouveautes` lit `data/nouveautes.json`, sur le volume persistant. Le fichier est alimenté **à chaud** par une API d'administration : publier une note de version ne demande aucun redéploiement.

| Route | Effet |
|---|---|
| `GET /api/admin/nouveautes` | Liste les entrées, de la plus récente à la plus ancienne |
| `POST /api/admin/nouveautes` | Publie un bloc markdown. Corps : `{ "block": "## 🌌 Quasar — vX.Y.Z\n### Titre\n> *JJ mois AAAA*\n\n- …" }` |
| `DELETE /api/admin/nouveautes/:id` | Retire une entrée (l'`id` est renvoyé par les deux routes ci-dessus) |

L'authentification se fait par clé d'API, en en-tête `X-API-Key` (ou `Authorization: Bearer`). **Sans `QUASAR_ADMIN_API_KEY`, ces routes répondent 503** : rien n'est publiable par défaut.

Publier deux fois le même bloc ne crée pas de doublon : l'entrée est identifiée par le couple (date + version), donc re-poster une version corrigée le même jour remplace la précédente.

> **Le piège à connaître.** Le fichier `content/nouveautes.md` versionné dans le dépôt n'est qu'une **amorce** : il initialise l'historique au tout premier démarrage sur un volume neuf, et **n'est plus jamais relu ensuite**. Sur une instance déjà déployée, l'éditer ne publie strictement rien — seule la route `POST /api/admin/nouveautes` alimente le journal. Modifier le fichier en croyant publier, puis chercher pourquoi la page ne bouge pas, est l'erreur la plus coûteuse de cette partie.

Le même journal alimente le **pop-up des nouveautés** du dashboard : au premier accès suivant une mise à jour, il s'ouvre pour présenter ce qui a changé. L'entrée « Nouveautés » de la barre latérale le rouvre à volonté. La version déjà vue est mémorisée dans le navigateur (`localStorage`) et nulle part ailleurs — pas de table associant un identifiant Discord à un numéro de version pour un simple confort d'affichage. Contrepartie assumée : le pop-up réapparaît sur un autre navigateur.

## Changer de version

Une seule chose à changer : le champ `version` de `package.json`.

Les pages du dashboard portent un marqueur `__VERSION__` au lieu d'un numéro figé. Il est remplacé au moment où le fichier est servi ([`api/services/assetVersion.js`](../api/services/assetVersion.js)), ce qui couvre d'un coup :

- le cache-busting `?v=` de toutes les feuilles de style et de tous les scripts ;
- la version affichée et envoyée avec les signalements ;
- le nom du cache du service worker.

Avant, il fallait tenir 24 références à la main à chaque release. Un oubli ne cassait rien de visible au déploiement : Cloudflare continuait simplement à servir l'ancien CSS, ce qui se diagnostique mal.
