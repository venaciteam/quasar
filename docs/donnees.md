# Données et conservation

Quasar manipule des données personnelles : identifiants Discord, motifs de sanction, conversations de tickets. Voici ce qu'il en fait — et ce qu'il n'en fait pas.

## Qui est responsable de quoi

Si vous hébergez Quasar, **vous êtes responsable des données** qu'il stocke sur votre machine. Venacity écrit le logiciel et n'a accès à rien ; la télémétrie a été retirée en v3.3.0. Les seules connexions sont listées dans le README, partie [Confidentialité](../README.md#confidentialité).

Sur une instance ouverte à des serveurs tiers, chaque personne qui administre un serveur reste responsable des données de ce serveur ; la personne qui héberge l'instance agit pour son compte.

## Le contrat de sous-traitance

Dès qu'une instance est ouverte à des serveurs tiers, l'article 28 du RGPD impose un **contrat écrit** entre la personne qui héberge l'instance (le « sous-traitant » du RGPD) et chaque personne administratrice qui y connecte son serveur (le « responsable de traitement »). Quasar embarque le mécanisme : écran bloquant à la première connexion, case à cocher **jamais pré-cochée**, et enregistrement de qui a accepté quoi et quand — identifiant Discord, horodatage, version. Une nouvelle version du contrat redemande l'acceptation.

Tant qu'il n'est pas accepté, le dashboard et les commandes de réglage du bot (`/ticket setup`, `/welcome message`, `/embed create`…) le demandent. Consulter les réglages, arrêter une fonction et modérer restent possibles. Une personne qui règle le bot sans être administratrice du serveur est couverte dès qu'une personne administratrice l'a accepté.

> ⚠️ **Ce mécanisme ne s'active qu'en `QUASAR_MODE=public`.** En auto-hébergement (`bot`, le défaut), aucun contrat n'est demandé : vous êtes la seule personne à opérer l'instance, il n'y a personne avec qui contracter.
>
> Si vous ouvrez **votre propre** instance à des serveurs tiers, le besoin juridique est le même — mais avec **votre** contrat, pas celui de Venacity. Publiez-le, indiquez son adresse dans `CONTRACT_PUBLIC_URL`, puis remplacez le texte servi en repli (`dashboard/legal/contrat.html`) et les constantes de `api/services/contract.js`. Le contrat livré nomme explicitement Venacity comme sous-traitant : il ne vaut que pour son instance. La licence AGPL-3.0 vous donne le droit de l'adapter.

## Notification d'une violation de données

L'article 33 du RGPD impose au sous-traitant de prévenir le responsable de traitement sans délai. Quasar fournit le canal : la personne propriétaire de l'instance (`BOT_OWNER_ID`) rédige librement le message depuis le dashboard — avec un aide-mémoire des mentions à ne pas oublier —, le **prévisualise**, puis **confirme explicitement** l'envoi. Rien ne part avant cette confirmation. Une notification peut être adressée **par étapes** : un premier message dès la connaissance de l'incident, des compléments ensuite.

La diffusion emprunte trois canaux, pour ne pas dépendre d'un seul point de défaillance : **message privé** aux personnes qui administrent le serveur ; à défaut, un **avis neutre dans le salon de logs** — sans aucun détail de l'incident, il renvoie vers les messages privés et le dashboard ; et un **bandeau dans le dashboard**, qui ne dépend pas de Discord. Chaque envoi est journalisé, **y compris ceux qui échouent** : savoir qui n'a pas été prévenu fait partie de l'obligation.

## Demandes de suppression

Un membre peut demander l'effacement de ses données avec `/mes-donnees`. La demande n'est pas tranchée par la personne qui héberge l'instance : elle est **routée à l'administration du serveur**, seule responsable de traitement et seule à pouvoir décider. Le traitement se fait **par catégorie** — une sanction encore en vigueur peut être conservée avec un refus motivé, une sanction expirée doit être effacée, le reste s'efface sans discussion. La décision et sa motivation sont conservées, et un rappel est émis avant l'échéance légale d'un mois.

Quand l'effacement porte sur la modération, il emporte aussi les traces laissées hors de l'historique des sanctions :

- les **cas d'arbitrage** qui nomment la personne sont effacés **sans condition**, y compris ceux encore en attente — ce n'est pas une sanction, seulement une proposition soumise à l'équipe. Le message reste affiché dans le salon d'arbitrage, mais ses boutons répondent « cas introuvable » ;
- les **bannissements temporaires échus** sont effacés, les **bannissements encore en cours sont conservés**.

Ce dernier point est un arbitrage explicite, pas un oubli. La ligne d'un bannissement temporaire est ce qui porte sa **levée automatique** : l'effacer transformerait un bannissement de sept jours en bannissement définitif, au détriment exact de la personne qui demande l'effacement. C'est la même logique que pour les bannissements déjà en vigueur, et l'article 17.3 du RGPD couvre cette conservation.

## Suspendre un serveur

La personne propriétaire de l'instance peut **couper Quasar sur un serveur précis**, sans toucher aux autres. La suspension ne supprime aucune donnée et ne retire pas le bot du serveur : c'est un drapeau réversible. Elle permet de refuser un usage sans fermer le service pour tout le monde. Un compteur des serveurs connectés est affiché à côté, pour repérer un changement d'échelle.

## Ce qui est conservé, et combien de temps

| Donnée | Conservation |
|--------|--------------|
| Sanctions (membre, personne qui sanctionne, motif) | **12 mois par défaut**, réglable par serveur dans le dashboard. Les bannissements encore en vigueur ne sont jamais supprimés |
| Conversations de tickets | **Jamais stockées.** Le transcript est envoyé en pièce jointe dans Discord à la fermeture, puis oublié |
| Configurations, embeds, rôles, rappels | Tant que le bot est sur le serveur |
| Préférences de salons vocaux temporaires | 90 jours après la dernière utilisation |
| Cas d'arbitrage (membre visé, motif, sanction proposée) | Tant que le bot est sur le serveur. **Le message incriminé n'est jamais copié en base** : la preuve est un lien vers Discord, affiché dans l'embed |
| Bannissements temporaires en attente de levée | Jusqu'à leur échéance, puis effacés par le balayage qui lève le bannissement |
| Règles AutoMod | Seul un **miroir** est gardé (identifiant, salon de logs, état). Les mots, expressions et actions vivent chez Discord, qui en est la source de vérité, et sont relus chez lui à chaque affichage |
| Toutes les données ci-dessus, une fois le bot retiré du serveur | **Supprimées 7 jours après** (délai réglable). Réinviter le bot avant l'échéance annule la suppression |
| Acceptations du contrat, notifications de violation envoyées | Gardées même après le retrait du bot : ce sont des preuves (qui a accepté ou reçu quoi, et quand) |
| Journal légal | **365 jours** à compter de chaque opération, même après le retrait du bot. Une ligne par création, modification ou suppression d'un contenu que le bot publie (embed, commande, message d'arrivée, rappel, panneau, citation…) : identifiant du contenu, date, identifiant Discord de la personne, et son adresse IP si le dashboard passe par Cloudflare. **Jamais le texte.** C'est une obligation de la loi française (LCEN, article 6) ; aucune page ne l'affiche |

La purge d'un serveur emporte bien tout ce que la modération automatique a écrit — règles, paliers d'escalade, anti-raid, salon piège, cas d'arbitrage, bannissements temporaires. Ce n'est pas une question de propreté : un cas d'arbitrage nomme la personne visée, le laisser derrière serait un manquement.

La durée de conservation des sanctions sert aussi de fenêtre à l'escalade par avertissements : un avertissement trop ancien pour être conservé ne compte plus dans le déclenchement du palier suivant. Un seul réglage commande les deux, pour éviter qu'une sanction supprimée continue à produire ses effets.

## Les transcripts de tickets

À la fermeture d'un ticket, le salon Discord est supprimé. Si Quasar gardait le transcript en base, sa base deviendrait la seule copie subsistante d'une conversation privée.

Le transcript est donc **remis dans Discord** — dans le salon de logs, ou en message privé à la personne qui ferme le ticket — et **rien n'est écrit en base**. Si aucune des deux voies n'aboutit, la fermeture est refusée : mieux vaut un ticket qui reste ouvert qu'une conversation perdue.

Toute la conversation est relue avant la suppression du salon, jusqu'à 20 000 messages et 7 Mo de texte. Au-delà, le fichier indique ce qui manque.

## Garder le signalement accessible

`/signaler` est ouverte à tous les membres, sans permission particulière. Mais son accès dépend de la permission Discord **« Utiliser les commandes d'application »**, que l'administration du serveur contrôle — au niveau du rôle `@everyone`, du salon, ou dans Paramètres du serveur → Intégrations.

Autrement dit : **le canal de signalement peut être coupé par la personne même qu'il faudrait pouvoir signaler.** C'est une limite de la plateforme, pas quelque chose que le bot peut empêcher.

Le contournement tient en une ligne, à mettre dans la **description de l'application** sur le Developer Portal (onglet General Information). Elle s'affiche sur le profil du bot depuis n'importe quel serveur, et l'administration d'un serveur ne peut pas la masquer :

```
Un problème avec ce bot, ou avec l'usage qui en est fait sur un serveur ?
Utiliser /signaler, ou écrire à <adresse de contact> si la commande n'est pas accessible.
```

Remplacez `<adresse de contact>` par une adresse que vous relevez réellement. Sans elle, un membre dont le serveur a bloqué les commandes n'a plus aucun moyen de vous joindre.

## Où partent les signalements

`/signaler` distingue deux cas, parce qu'ils ne concernent pas les mêmes personnes :

- **Bug du logiciel** → chez qui développe Quasar (`REPORT_RELAY_URL`, par défaut Venacity). Contenu transmis : la description, le contact s'il est indiqué, la version du bot, l'identifiant du serveur et le nom de l'instance (`INSTANCE_OPERATOR_NAME`) s'il est renseigné.
- **Abus d'usage** → chez la personne qui héberge l'instance (`ABUSE_REPORT_URL`). **Vide par défaut** : sans configuration explicite, aucun signalement d'abus ne quitte l'instance, et la commande oriente vers l'administration du serveur, vers la personne qui héberge l'instance, et vers Discord.

Un abus commis sur l'instance de quelqu'un d'autre ne remonte donc jamais chez Venacity — elle n'aurait aucun moyen d'agir dessus, et ça ne la regarde pas.
