# Installer Quasar chez vous : le détail

Le chemin court est dans le [README](../README.md#installation) : une commande, et le script guide la suite. Cette page sert à installer à la main, à comprendre chaque réglage et à choisir les permissions du bot.

## Installation manuelle

### 1. Récupérer le code

```bash
git clone https://github.com/venaciteam/quasar.git
cd quasar
```

### 2. Configurer

```bash
cp .env.example .env
```

Renseigner le fichier `.env` avec les [variables ci-dessous](#variables).

### 3. Configurer le bot sur Discord

Voir [Configurer le bot Discord](../README.md#configurer-le-bot-discord) : intents à activer, réglages à laisser tranquilles.

### 4. Créer le volume et lancer

```bash
docker volume create quasar-data
docker compose up -d
```

Le bot est en ligne. L'adresse du dashboard (locale et réseau) s'affiche dans les journaux : `docker logs quasar`.

## Variables

| Variable | Description |
|----------|-------------|
| `DISCORD_TOKEN` | Token du bot (onglet Bot du Developer Portal) |
| `DISCORD_CLIENT_ID` | Client ID (onglet OAuth2) |
| `DISCORD_CLIENT_SECRET` | Client Secret (onglet OAuth2) |
| `CALLBACK_URL` | URL de callback OAuth2 — `http://localhost:3000/callback` par défaut. Si le dashboard est ouvert au réseau, y mettre l'IP du serveur (ex: `http://192.168.1.100:3000/callback`) |
| `JWT_SECRET` | Clé de signature des sessions du dashboard. **Vide dans `.env.example`**, à générer avec `openssl rand -hex 32` — Quasar refuse de démarrer tant qu'elle est absente, laissée sur une valeur d'exemple ou plus courte que 32 caractères |
| `PORT` | Port du dashboard (défaut: `3000`) |
| `BIND_ADDRESS` | **Exposition du dashboard en Docker** — `127.0.0.1` (défaut) = accessible seulement depuis la machine hôte, `0.0.0.0` = ouvert au réseau |
| `DASHBOARD_HOST` | Équivalent hors Docker (lancement direct par `node index.js`). Ne pas y toucher en conteneur : le Dockerfile le force à `0.0.0.0` |
| `BOT_OWNER_ID` | ID Discord de la personne propriétaire de l'instance — active les fonctions admin dans le dashboard (gestion du statut du bot). Pour le trouver : activer le mode développeur dans Discord → clic droit sur son propre profil → Copier l'identifiant |
| `INSTANCE_OPERATOR_NAME` | Qui héberge cette instance — affiché dans le badge de version, sur toutes les pages du dashboard (optionnel) |
| `INSTANCE_LEGAL_URL` | Lien vers les mentions légales de l'instance (optionnel) — affiché au même endroit |
| `CONTRACT_PUBLIC_URL` | Lien vers le contrat de sous-traitance de l'instance, **utilisé uniquement en `QUASAR_MODE=public`**. Vide : le contrat de l'instance Venacity |
| `INSTANCE_SOURCE_URL` | Code source de la version déployée — **requis par l'AGPL si Quasar a été modifié et que le dashboard est accessible à d'autres personnes** |
| `ABUSE_REPORT_URL` | Où arrivent les signalements d'abus (`/signaler abus`). **Vide par défaut** : sans cette adresse, aucun signalement d'abus ne quitte l'instance |
| `INSTANCE_ABUSE_CONTACT` | Contact affiché pour signaler un abus quand `ABUSE_REPORT_URL` est vide (e-mail ou URL) |
| `REPORT_RELAY_URL` | Où partent les bugs du logiciel (`/signaler bug`). Défaut : `https://sema.vena.city` |
| `INCIDENT_WEBHOOK_URL` | Webhook Discord où l'instance annonce ses propres incidents techniques (erreur inattendue, promesse rejetée). **Vide par défaut** : les incidents restent alors dans les journaux |
| `GUILD_PURGE_GRACE_DAYS` | Délai avant suppression des données d'un serveur quitté (défaut : `7` jours, `0` = immédiat) |
| `QUASAR_ADMIN_API_KEY` | Clé d'administration du journal des nouveautés (`/api/admin/nouveautes`). **Vide par défaut** : sans elle, ces routes répondent 503 et rien ne peut être publié |

> **Quasar contrôle sa configuration au démarrage** — Les cinq variables ci-dessus (`DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `CALLBACK_URL`, `JWT_SECRET`) sont vérifiées avant toute connexion à Discord : présence, valeur d'exemple laissée en place, et longueur minimale pour le secret de signature. Toutes celles qui manquent sont annoncées **d'un seul coup**, avec ce que chacune rend possible — une seule relance suffit à corriger le fichier `.env`. En `QUASAR_MODE=site` (vitrine seule), aucune n'est exigée : ce mode ne démarre ni bot, ni API métier, ni base.
>
> Le refus de démarrer est délibéré. Sans `JWT_SECRET`, les sessions du dashboard étaient signées avec une valeur écrite dans ce dépôt public, et n'importe qui pouvait forger un jeton d'administration.

## Ouvrir le dashboard au réseau

**Le dashboard est fermé par défaut.** Il n'écoute que sur la machine qui l'héberge. C'est volontaire : le dashboard donne accès à toute la configuration du bot et aux données des serveurs (sanctions, tickets, configs). Tant que ce réglage ne change pas, personne d'autre sur le réseau ne peut l'atteindre.

**Pour l'ouvrir au réseau local**, en connaissance de cause :
1. `BIND_ADDRESS=0.0.0.0` dans le `.env` (ou `DASHBOARD_HOST=0.0.0.0` pour un lancement sans Docker)
2. `CALLBACK_URL=http://<ip-du-serveur>:3000/callback` — l'IP est affichée dans les logs au démarrage
3. Ajouter cette même URL dans le Developer Portal (OAuth2 → Redirects)

**Pour un accès depuis Internet**, ne jamais publier le port directement : passer par un reverse proxy HTTPS (Cloudflare Tunnel, Nginx, Caddy…) et laisser `BIND_ADDRESS=127.0.0.1` — le proxy tourne sur la même machine et atteint le dashboard en local.

## Permissions du bot

**Pourquoi Administrator** : ça évite de revenir ajuster les permissions à chaque module activé. Si vous préférez le principe du moindre privilège, la liste complète est ci-dessous — avec un lien d'invitation tout prêt.

**Le socle, sans lequel le bot ne peut rien faire du tout :**

- **Voir les salons** et **Envoyer des messages** — sans elles, aucun message de bienvenue, aucun panneau de tickets, aucune réponse ;
- **Intégrer des liens** — la quasi-totalité des réponses de Quasar sont des embeds ; sans cette permission elles n'apparaissent pas ;
- **Joindre des fichiers** — le transcript d'un ticket est remis en pièce jointe à la fermeture. Sans elle, Quasar **refuse de fermer le ticket** plutôt que de perdre la conversation. Les citations et les images d'arrivée et de départ en ont besoin aussi ;
- **Lire l'historique des messages** — nécessaire à `/clear` et à la constitution des transcripts ;
- **Ajouter des réactions** — le bot pose lui-même les réactions des panneaux de rôles.

**Les permissions par module :**

- **Gérer les salons** — tickets et salons vocaux temporaires ;
- **Déplacer des membres** — TempVoice déplace la personne dans le salon qu'il vient de créer pour elle. Sans cette permission, le salon est créé et elle reste dans le salon d'accueil, sans explication ;
- **Gérer les rôles** — autoroles, reaction roles, rôles vocaux ;
- **Gérer les messages** — `/clear`, et les citations, pour retirer le message que l'image remplace ;
- **Expulser des membres** — `/kick` et les expulsions automatiques ;
- **Bannir des membres** — `/ban`, mais aussi vérifier quels bannissements sont encore en vigueur avant de purger d'anciennes sanctions, et lever un bannissement temporaire à son échéance ;
- **Modérer les membres** — toutes les exclusions temporaires : `/mute`, l'escalade par avertissements, l'anti-raid, et celles posées par une règle AutoMod ;
- **Gérer le serveur** — tout ce qui touche à l'AutoMod de Discord, **y compris la simple lecture de vos règles**, et la mise en pause des invitations du mode panique anti-raid.

**Lien d'invitation avec exactement ces permissions**, en remplaçant l'identifiant par le vôtre :

```
https://discord.com/api/oauth2/authorize?client_id=VOTRE_CLIENT_ID&permissions=1099796966518&scope=bot%20applications.commands
```

Les deux dernières de la liste par module sont les plus faciles à oublier, et ce sont celles qui rendent la modération automatique inopérante. Sans **Gérer le serveur**, l'onglet AutoMod du dashboard refuse d'afficher quoi que ce soit — il vous dit au moins laquelle activer —, et le mode panique de l'anti-raid échoue sans rien dire ailleurs que dans les journaux du bot. Sans **Modérer les membres**, aucune exclusion temporaire n'est possible : ni `/mute`, ni un palier d'escalade, ni une règle AutoMod qui exclut.
