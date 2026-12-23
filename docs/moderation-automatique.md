# Modération automatique (bêta)

Une page « Modération auto » du dashboard, quatre onglets, quatre protections indépendantes. Elles sont **livrées en bêta** et **arrivent toutes désactivées** : une instance qui se met à jour ne se réveille pas en sanctionnant. Chaque onglet propose un mode « alerte seule », sans aucune sanction associée — c'est par là qu'il faut commencer.

Le détail des réglages se fait dans le dashboard, qui les explique au fil de l'eau. Voici seulement ce qu'il faut savoir avant de s'y mettre.

| Protection | Ce qu'elle fait |
|---|---|
| **AutoMod Discord** | Crée et gère les règles de l'AutoMod **natif de Discord** : mots interdits, liens, spam, mentions en masse, filtre de profil |
| **Escalade par avertissements** | Des paliers configurables — à N avertissements, telle sanction |
| **Anti-raid** | Détecte les vagues d'arrivées (N arrivées en X secondes), peut exiger un âge de compte minimum, et dispose d'un mode panique |
| **Salon piège et arbitrage** | Un salon où quiconque écrit est traité comme un compte automatisé, et un salon où l'équipe tranche au lieu de laisser la sanction tomber |

**La modération automatique ne lit pas les messages pour autant.** L'onglet AutoMod pilote les règles de Discord, il n'embarque aucun moteur de scan : c'est Discord qui filtre, en amont du bot, et les messages bloqués n'arrivent même pas jusqu'à Quasar. Ce qui remonte, c'est le déclenchement — journalisé dans le salon de logs et rangé dans l'historique des sanctions (`/sanctions`), au même titre qu'une sanction manuelle. Quasar n'ajoute jamais de sanction par-dessus celle de Discord : ce serait punir deux fois le même message.

**L'escalade remplace les anciennes sanctions automatiques.** La cascade « mute à 3, kick à 5, ban à 8 » du module Modération n'existe plus ; les paliers la remplacent, avec des sanctions composables (`delete, tempmute 20m`) et jusqu'à dix paliers par serveur. **Les réglages existants sont repris automatiquement au premier démarrage**, actifs, à l'identique — il n'y a rien à ressaisir. Un seul palier s'applique par avertissement : le plus haut atteint.

Le comptage des avertissements reste borné par la durée de conservation du serveur (voir [Données et conservation](donnees.md#ce-qui-est-conservé-et-combien-de-temps)) : un avertissement trop ancien pour être conservé ne peut plus déclencher de sanction.

**Le mode panique met les invitations en pause** via l'action d'incident native de Discord, qui porte sa propre échéance. Il se lève tout seul, même si le bot redémarre entre-temps, et il ne touche à aucune permission de salon. Si les invitations étaient déjà en pause avant son déclenchement, la levée ne les rouvre pas.

**Le salon piège exempte d'office** l'équipe de modération, l'administration, la personne propriétaire du serveur, les bots et les webhooks — sans case à cocher. Sans ça, la première personne qui va tester son propre piège se ferait sanctionner par son propre outil.
