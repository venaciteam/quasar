<p align="center">
  <img src="public/icons/icon-512.png" alt="Logo de Quasar" width="112">
</p>

<h1 align="center">Quasar</h1>

<p align="center">
  <strong>Le bot Discord français, sans palier premium.</strong><br>
  Sur l'instance publique, ou installé chez vous
</p>

<p align="center">
  <a href="https://quasar.vena.city"><strong>quasar.vena.city</strong></a>
</p>

Modération, tickets, rôles, citations en images, salons vocaux temporaires : les fonctions que les bots Discord réservent souvent à un abonnement sont toutes incluses, et se règlent depuis un dashboard web, sans taper une commande. Une seule version, gratuite, au code ouvert.

> Projet indépendant, sans lien avec Discord.

![Dashboard de Quasar en thème sombre : statut du bot et liste des modules, chacun avec son état, sur un serveur inventé](public/img/captures/dash-apercu-sombre.jpg)

## Utiliser Quasar

Il n'y a rien à télécharger pour s'en servir. Deux façons, avec exactement le même code :

- **[Ouvrir le dashboard](https://quasar.vena.city/dashboard)** : l'instance publique, tenue par Venacity. Se connecter avec Discord, choisir un serveur, inviter le bot. Il faut la permission Administrateur sur ce serveur.
- **[L'installer chez vous](#installation)** : une commande, et Quasar tourne sur votre machine avec Docker, même sur un Raspberry Pi. Les réglages, les sanctions et les tickets restent chez vous.

Toutes les versions : [publications](../../releases). Ce qui a changé, en clair : [nouveautés](https://quasar.vena.city/nouveautes).

| Citations | Arrivées et départs | Thème clair |
| --- | --- | --- |
| ![Citation publiée par Quasar : la phrase, le nom, la date et la photo de profil sur un fond de nébuleuse](public/img/citation.webp) | ![Image de bienvenue publiée par Quasar, avec la photo de profil et le nom de la personne qui arrive](public/img/arrivee.webp) | ![Le même dashboard en thème clair](docs/captures/dashboard-clair.jpg) |

## Ce que fait Quasar

- **Modération** : avertir, rendre muet, expulser, bannir, nettoyer un salon. Chaque sanction est numérotée, gardée dans l'historique et notée dans le salon de logs.
- **Modération automatique** (bêta) : AutoMod de Discord piloté depuis le dashboard, escalade par avertissements, anti-raid, salon piège et arbitrage. Tout arrive désactivé ([détail](docs/moderation-automatique.md)).
- **Tickets** : un bouton, et chaque demande a son salon privé avec l'équipe. À la fermeture, la conversation est remise dans Discord et n'est jamais gardée en base.
- **Citations** : un salon où chaque phrase devient une image signée, avec la photo de profil, le nom et la date. Six styles, couleur au choix, retrait par la personne citée.
- **Arrivées et départs** : un texte, un embed ou une image, dans les mêmes styles que les citations.
- **Rôles** : panneaux à réactions, rôles donnés à l'arrivée, rôles donnés le temps d'un vocal.
- **Vocaux temporaires** : chaque membre crée son salon en rejoignant un salon dédié, le règle avec des boutons, et le salon disparaît quand tout le monde part.
- **Embeds, commandes et rappels** : messages mis en forme, commandes personnalisées, messages programmés.
- **Droits des personnes** : `/mes-donnees`, demandes de suppression transmises à l'administration du serveur, notification de violation de données, contrat de sous-traitance sur l'instance publique.
- **Dashboard web** : tout se règle depuis un navigateur, en thème clair ou sombre, avec l'aperçu en direct.

## Ce qu'il faut

- **Sur l'instance publique** : un compte Discord, et la permission Administrateur sur le serveur.
- **Chez vous** :
  - [Docker](https://docs.docker.com/get-docker/), avec Docker Compose, et Git ;
  - une application bot Discord, gratuite, créée sur le [Developer Portal](https://discord.com/developers/applications). Le script d'installation explique où trouver chaque identifiant ;
  - une machine qui reste allumée. Un **Raspberry Pi 4** (2 Go minimum) suffit : Node.js et SQLite, pas de base de données externe. Les images (citations, arrivées, départs) demandent un système 64 bits ; ailleurs, elles partent en embed.

<a name="-quick-start"></a>

## Installation

Cette partie concerne l'installation chez vous. Sur l'instance publique, il n'y a rien à installer.

```bash
curl -sSL https://raw.githubusercontent.com/venaciteam/quasar/main/install.sh | bash
```

Ou en clonant le dépôt :

```bash
git clone https://github.com/venaciteam/quasar.git
cd quasar
./setup.sh
```

Le script vous guide de bout en bout : il contrôle les prérequis, vous demande vos identifiants Discord en expliquant où les trouver, **vérifie votre jeton auprès de Discord avant de construire quoi que ce soit** (inutile d'attendre plusieurs minutes de compilation pour découvrir une faute de frappe), écrit le `.env`, détecte le groupe Docker de votre machine, vous donne le lien d'invitation du bot, démarre, puis contrôle que le dashboard répond et que le bot est bien connecté.

Il installe la **dernière version publiée**, pas l'état courant du dépôt : deux personnes qui installent le même jour obtiennent le même code.

> **Vous installez à distance, en SSH ?** Le dashboard n'écoute que sur la machine qui l'héberge : ouvrir `http://localhost:3000` depuis votre ordinateur ne donnerait rien. Le script détecte ce cas, vous l'explique, et vous propose d'ouvrir l'accès au réseau local. Il ne le fait jamais sans votre accord, et affiche à la fin l'adresse réellement joignable.

<details>
<summary>Options du script</summary>

| Option | Effet |
|---|---|
| `--dev` | Installer l'état courant de la branche `main` au lieu de la dernière version publiée |
| `-y`, `--non-interactive` | Ne rien demander : toute la configuration vient de l'environnement |
| `--reconfigure` | Régénérer le `.env` d'une installation existante (l'ancien est sauvegardé à côté) |
| `--help` | La liste complète des variables lues dans l'environnement |

Installation sans aucune question, pour un déploiement automatisé :

```bash
DISCORD_TOKEN=… DISCORD_CLIENT_ID=… DISCORD_CLIENT_SECRET=… ./setup.sh --non-interactive
```

Toute variable déjà présente dans votre environnement n'est pas redemandée.

</details>

Installation à la main, liste des variables, ouverture du dashboard au réseau et permissions du bot : [docs/installation.md](docs/installation.md).

### Configurer le bot Discord

Sur le [Developer Portal](https://discord.com/developers/applications) :

**Onglet Bot — à activer.** Les 3 Privileged Gateway Intents. Quasar les demande tous les trois au démarrage : s'il en manque un, Discord refuse la connexion et le bot ne démarre pas.
- ✅ Presence Intent
- ✅ Server Members Intent
- ✅ Message Content Intent

> Quasar demande aussi deux intents liés à l'AutoMod de Discord (`AutoModerationConfiguration` et `AutoModerationExecution`). Ils ne sont **pas** privilégiés : ils n'apparaissent nulle part dans le Developer Portal, et il n'y a rien à activer ni à faire approuver.

**Onglet Installation.** Garder **Guild Install**, décocher **User Install** : Quasar est un bot de serveur. Mettre *Install Link* sur **None** — l'invitation se fait avec l'URL de la section suivante.

**Onglet Bot — à désactiver.** Dans cet ordre, après l'onglet Installation :
- ❌ **Public Bot** — sauf pour laisser n'importe qui inviter le bot sur son serveur
- ❌ **Requires OAuth2 Code Grant** — activé, l'invitation du bot échoue

> [!tip]
> Si Discord refuse de décocher *Public Bot* avec le message *« Private application cannot have a default authorization link »*, c'est que *Install Link* n'est pas encore sur **None** : il faut passer par l'onglet Installation d'abord, enregistrer, puis revenir. La mention *« Verified apps must be public »* ne concerne que les applications vérifiées par Discord.

**Onglet OAuth2 → Redirects.** Ajouter l'URL de callback, identique au caractère près à `CALLBACK_URL` dans le `.env` (ex: `http://localhost:3000/callback`). Discord rejette la connexion à la moindre différence, slash final compris.

> [!warning]
> **Ne jamais remplir « Interactions Endpoint URL »** (onglet General Information). Ce champ bascule Discord en mode HTTP : il cesse d'envoyer les interactions par la passerelle, et **plus aucune commande slash ne répond** — alors que le bot semble connecté et que rien n'apparaît dans les logs. Quasar écoute la passerelle, ce champ doit rester vide.

### Inviter le bot

Le script d'installation compose et affiche le lien d'invitation au bon moment, juste avant de démarrer le bot. Le dashboard le génère également.

Pour le faire à la main, sur le Developer Portal → **OAuth2 → URL Generator** : scopes `bot` et `applications.commands`, permission `Administrator`, puis ouvrir l'adresse obtenue. La permission Administrateur évite de revenir ajuster les droits à chaque module activé ; la liste exacte des permissions, avec un lien tout prêt, est dans [docs/installation.md](docs/installation.md#permissions-du-bot).

Les commandes arrivent dès que le bot rejoint un serveur, qu'il soit déjà démarré ou non.

## Commandes

Tout se règle depuis le dashboard ; les commandes sont là pour qui les préfère.

<details>
<summary>Voir toutes les commandes (26 déployées)</summary>

### Modération
| Commande | Description |
|----------|-------------|
| `/warn @membre [raison]` | Avertir un membre |
| `/warns @membre` | Voir les warns |
| `/unwarn [id]` | Retirer un warn |
| `/mute @membre [durée] [raison]` | Timeout (10m, 2h, 1d) |
| `/unmute @membre` | Retirer le timeout |
| `/kick @membre [raison]` | Expulser |
| `/ban @membre [raison]` | Bannir |
| `/unban [id]` | Débannir |
| `/clear [nombre] [@membre]` | Supprimer des messages |
| `/sanctions @membre` | Historique complet |
| `/log #channel` | Définir le channel de logs |
| `/unlog` | Retirer les logs |

### Welcome / Leave
| Commande | Description |
|----------|-------------|
| `/welcome channel/message/embed/image/test/off` | Configurer les messages de bienvenue |
| `/leave channel/message/embed/image/test/off` | Configurer les messages de départ |

L'image remplace l'embed et part sous le message texte, s'il y en a un : photo de profil, nom, date, et une phrase au choix. Six styles et une couleur, avec l'aperçu dans le dashboard. Si elle ne peut pas être fabriquée (système 32 bits, permission manquante), l'embed reprend sa place.

### Citations
| Commande | Description |
|----------|-------------|
| `/citations salon #salon` | Choisir le salon et activer les citations |
| `/citations style` | Changer l'apparence des images |
| `/citations explication` | Envoyer dans le salon un message qui explique comment faire, avec un exemple |
| `/citations off` | Arrêter les citations |

Dans ce salon, chaque phrase écrite devient une image et le message d'origine disparaît. La citation est signée par la personne qui écrit, ou par la personne mentionnée au début ou à la fin du message. Le bouton « Retirer », sous l'image, répond à la personne citée, à celle qui l'a ajoutée et à l'équipe de modération. Les réponses et les messages avec un lien ou une pièce jointe ne sont pas transformés, et une personne qui n'a pas accès au salon ne peut pas être citée.

**Ni les phrases ni les images ne sont gardées en base** : elles vivent dans Discord. Le journal de conservation légal note qu'une citation a été ajoutée ou retirée, sans son texte. La fabrication d'images demande un système 64 bits ; ailleurs, les citations partent en embed.

### Rôles
| Commande | Description |
|----------|-------------|
| `/autorole add/remove/list` | Rôles automatiques à l'arrivée |
| `/reactionrole create/add/remove/delete/list` | Panels de reaction roles |
| `/voicerole set/remove/list` | Rôles vocaux |

### TempVoice
| Commande | Description |
|----------|-------------|
| `/tempvoice setup [catégorie]` | Configurer les salons vocaux temporaires |

### Tickets
| Commande | Description |
|----------|-------------|
| `/ticket setup` | Configurer le système de tickets |
| `/ticket close [raison]` | Fermer un ticket |
| `/ticket add @membre` | Ajouter un membre au ticket |
| `/ticket remove @membre` | Retirer un membre du ticket |
| `/ticket config` | Personnaliser le panel |

### Embeds & Commandes
| Commande | Description |
|----------|-------------|
| `/embed create/send/edit/preview/list/delete` | Embeds personnalisés |
| `/cmd create/edit/delete/list` | Commandes personnalisées |

### Utilitaire
| Commande | Description |
|----------|-------------|
| `/help` | Aide, liste des commandes et moyens de signalement |
| `/ping` | Latence du bot |

### Signalement et données personnelles — accessible à tous les membres
| Commande | Description |
|----------|-------------|
| `/signaler bug` | Quasar dysfonctionne — part chez qui développe le bot |
| `/signaler abus` | Le bot est utilisé de façon abusive — reste chez la personne qui héberge l'instance |
| `/mes-donnees` | Voir ses propres données traitées par Quasar sur ce serveur, et demander leur suppression |

</details>

## Mises à jour

Sur l'instance publique, rien à faire.

Chez vous, Quasar cherche les nouvelles versions sur GitHub au démarrage, puis toutes les 12 heures. Un bandeau apparaît alors dans le dashboard : « Mettre à jour » lance l'opération, avec son journal en direct. Rien ne s'installe sans ce clic, réservé à la personne propriétaire de l'instance (`BOT_OWNER_ID`, demandé à l'installation). Si le code ne se récupère pas ou si l'image ne se construit pas, la version en place continue de tourner. L'opération marche avec Docker (code récupéré, image reconstruite, conteneur redémarré) comme sans (code récupéré, `npm ci`, processus redémarré). Les réglages et les données sont conservés.

> [!WARNING]
> **Ce que la mise à jour en un clic vous coûte, et comment y renoncer**
>
> Pour se reconstruire elle-même, l'instance Docker monte deux choses que le `docker-compose.yml` fourni déclare : le **socket Docker de l'hôte** (`/var/run/docker.sock`) et le **code source en écriture** (`.:/host-app`).
>
> Il faut le dire franchement : l'accès en écriture au socket Docker équivaut à un accès root sur la machine hôte. Ce n'est pas un défaut, c'est le prix de la fonctionnalité — mais c'est un prix qui doit être choisi, pas subi. Concrètement, toute exécution de code à l'intérieur du conteneur devient une compromission de l'hôte, et le montage du code en écriture permet de modifier les sources qui seront reconstruites à la mise à jour suivante.
>
> **Vous n'en avez pas besoin** si vous mettez Quasar à jour à la main (`git pull` puis `docker compose up -d --build`), ce qui est parfaitement raisonnable. Dans ce cas, retirez les deux volumes de votre `docker-compose.yml` : l'updater détecte l'absence et répond proprement que la configuration est incomplète, sans rien casser d'autre. Le bouton reste affiché, il refuse simplement de s'exécuter.
>
> Pour information, l'instance publique de Venacity tourne **sans** ces montages.

<details>
<summary>Arrêt propre, et instances installées sous l'ancien nom du dépôt</summary>

**Arrêt propre** — Sur `SIGTERM` (redéploiement Docker, `docker compose down`, systemd) comme sur `SIGINT` (Ctrl+C), Quasar draine dans l'ordre : serveur HTTP, boucles des modules, client Discord, puis base de données, avec un délai maximum de 15 secondes au-delà duquel il sort quand même. C'est ce qui évite qu'un redéploiement coupe une notification de violation de données entre l'envoi du message privé et son marquage en base — la personne concernée la recevrait alors une seconde fois. La mise à jour native emprunte ce même chemin, et suppose donc un superviseur qui relance le processus (`restart: always` en Docker, ou systemd).

**Instances installées avant le renommage du dépôt** — le dépôt s'appelait `venaciteam/quasar-discord`. GitHub redirige les opérations `git` et les liens vers le nouveau nom : les instances existantes continuent de se mettre à jour sans rien faire. Pour aligner votre clone malgré tout : `git remote set-url origin https://github.com/venaciteam/quasar.git`.

</details>

## Désinstallation

- **Instance publique** : expulser Quasar du serveur Discord. Ses données sont supprimées 7 jours plus tard, sauf ce que la loi demande de garder ([détail](#confidentialité)) ; réinviter le bot avant ce délai annule la suppression.
- **Chez vous**, depuis le dossier de Quasar :

  ```bash
  docker compose down --rmi local
  docker volume rm quasar-data
  ```

  La seconde commande efface définitivement la base : réglages, sanctions, journal légal. Supprimer ensuite le dossier `quasar`, puis l'application sur le [Developer Portal](https://discord.com/developers/applications).

## Confidentialité

Quasar ne mesure rien et ne vend rien. Chez vous, les données restent sur votre machine. Quasar ne se connecte qu'à :

- **Discord**, pour fonctionner ;
- **GitHub**, pour chercher les nouvelles versions, au démarrage puis toutes les 12 heures ; une mise à jour télécharge aussi ses composants depuis Docker Hub, Alpine et npm ;
- **Sema**, l'outil de signalement de Venacity, seulement quand une personne envoie un signalement de bug ou une idée (`REPORT_RELAY_URL` pour changer d'adresse) ;
- les adresses que vous ajoutez vous-même (webhook d'incidents, signalements d'abus).

| Donnée | Conservation |
| --- | --- |
| Sanctions | 12 mois par défaut, réglable par serveur |
| Conversations de tickets, citations et images | Jamais gardées en base : elles vivent dans Discord |
| Réglages, rôles, rappels | Tant que le bot est sur le serveur |
| Toutes ces données, une fois le bot retiré du serveur | Supprimées 7 jours après (délai réglable) |
| Journal légal : qui a créé, modifié ou supprimé un contenu publié par le bot, et quand, sans le texte | 1 an, même après le retrait du bot |
| Acceptations du contrat et notifications de violation | Gardées comme preuves, même après le retrait du bot |

**Si vous hébergez Quasar, vous êtes responsable des données qu'il stocke.** Ouvrir une instance à des serveurs tiers demande aussi un contrat de sous-traitance. Tout est expliqué dans [docs/donnees.md](docs/donnees.md) : responsabilités, contrat, violation de données, demandes de suppression, durées complètes.

## Signaler un problème

- **Depuis Discord** : `/signaler bug` pour un dysfonctionnement, `/signaler abus` pour un usage abusif du bot sur un serveur. La commande est ouverte à tous les membres.
- **Depuis le dashboard** : le drapeau en bas de l'écran.
- **Sur GitHub** : les [issues](../../issues) du dépôt (un compte GitHub est nécessaire, et une issue est publique). Indiquer la version de Quasar, affichée dans le dashboard, et ce qui permet de reproduire le problème. Ne jamais y coller de jeton ni de contenu du fichier `.env`.

Sans compte GitHub, ou pour un message privé : contact@vena.city.

## Pour développer

Prérequis : Node.js 22.

```bash
npm ci
npm test
npm run dev      # demande un fichier .env, voir docs/installation.md
```

| Dossier | Contenu |
| --- | --- |
| `bot/` | commandes, événements et modules Discord (discord.js) |
| `api/` | API et connexion (Express), base de données (SQLite, better-sqlite3) |
| `dashboard/` | le dashboard, en HTML, CSS et JavaScript sans framework |
| `public/` | la vitrine, servie par l'instance publique seulement |
| `content/` | amorce du journal des nouveautés |
| `test/` | les essais |

Structure détaillée, modes de fonctionnement, journal des nouveautés et changement de version : [docs/developper.md](docs/developper.md).

## Licence

Quasar est un logiciel libre et gratuit, sous licence [AGPL v3](LICENSE) (GNU Affero General Public License v3.0). © 2026 Venacity

Il peut être utilisé, modifié et redistribué librement. En contrepartie, deux obligations :

- Toute redistribution de Quasar, modifié ou non, se fait sous la même licence, code source inclus.
- **Si vous hébergez Quasar et que des personnes utilisent son dashboard à distance, vous devez leur proposer le code source de votre version** — y compris vos modifications. C'est la clause réseau (article 13), la différence entre l'AGPL et la GPL classique.

Concrètement, en auto-hébergement : si le dashboard n'est accessible qu'à vous, sur votre machine, il n'y a rien à faire. Si vous l'ouvrez à d'autres personnes et que vous avez modifié le code, publiez votre dépôt et renseignez `INSTANCE_SOURCE_URL`. Le lien apparaît alors dans le **badge de version**, présent sur toutes les pages du dashboard, y compris avant connexion : il se lit sans avoir à cliquer où que ce soit, ce qu'exige l'article 13.

### Noms et logos

L'AGPL couvre le **code**, pas le **nom**. Les noms « Venacity » et « Quasar », ainsi que les logos associés, ne sont pas concédés par la licence — l'article 7(e) de l'AGPL-3.0 prévoit expressément cette réserve.

Vous pouvez dire que votre service fonctionne avec Quasar. Vous ne pouvez pas vous présenter comme Venacity, ni laisser croire que votre instance est opérée par Venacity : le champ `INSTANCE_OPERATOR_NAME` existe précisément pour dire à l'administration de chaque serveur à qui elle confie les données de ses membres.

Si vous publiez une version modifiée, donnez-lui votre propre nom. Détail dans [NOTICE](NOTICE).

> La seule instance opérée par Venacity est [quasar.vena.city](https://quasar.vena.city). Toute autre instance est opérée par un tiers, sous sa propre responsabilité.

Quasar s'appuie sur [discord.js](https://discord.js.org), [Express](https://expressjs.com), [better-sqlite3](https://github.com/WiseLibs/better-sqlite3), [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas) et [marked](https://github.com/markedjs/marked), chacun sous sa propre licence libre.
