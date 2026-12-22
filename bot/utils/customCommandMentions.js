// ═══════════════════════════════════════════════════════════════
//  Verrou de mentions d'une commande personnalisée
//
//  Le contrôle d'accès de bot/index.js (checkCustomCommandAccess) décide QUI
//  peut déclencher la commande. Il ne décide pas ce que la commande a le droit
//  de NOTIFIER, et ces deux questions ont longtemps été confondues : jusqu'à la
//  v4.13, le chemin texte partait sans aucun verrou, au motif que « ce qui est
//  écrit dans la réponse doit pinger normalement ».
//
//  Il ne suffit pas. Une commande est ouverte à tous par défaut : il suffit
//  qu'une personne ayant le droit d'en créer une fabrique un `/faq` dont le
//  texte contient `@everyone` pour que n'importe quel membre notifie ensuite
//  tout le serveur, autant de fois qu'il veut.
//
//  ─── La règle ───────────────────────────────────────────────────────────────
//
//  Les mentions qu'une commande personnalisée peut déclencher sont celles que
//  LA PERSONNE QUI LA DÉCLENCHE pourrait faire elle-même.
//
//  Trois candidats étaient possibles, et les deux autres sont faux :
//
//   • La permission du CRÉATEUR. Elle n'est pas lisible au moment du
//     déclenchement — il a peut-être quitté le serveur ou perdu son rôle — et
//     une commande créée par un administrateur deviendrait un droit de pinger
//     tout le monde, transmissible à n'importe qui.
//   • Un blocage TOTAL. Il casserait les commandes légitimes : un `/raid` qui
//     ping le rôle « Événement » est exactement l'usage pour lequel les
//     commandes personnalisées existent.
//   • La permission du DÉCLENCHEUR. Elle est lisible, elle est à jour, et elle
//     ne donne à personne un pouvoir qu'il n'avait pas déjà. C'est celle-là.
// ═══════════════════════════════════════════════════════════════

const { PermissionFlagsBits } = require('discord.js');

// Discord plafonne `allowed_mentions.users` et `.roles` à 100 entrées : au-delà,
// l'API rejette le MESSAGE ENTIER. On tronque à la construction plutôt que de
// laisser un envoi échouer au moment du ping.
const MAX_MENTIONS = 100;

// Mentions telles qu'un client les écrit. `<@!id>` est la forme héritée d'une
// mention de membre avec pseudonyme : certains clients la produisent encore, et
// l'ignorer ferait cesser de notifier une mention parfaitement légitime.
const MENTION_UTILISATEUR = /<@!?(\d{5,})>/g;
const MENTION_ROLE = /<@&(\d{5,})>/g;

/**
 * La personne à l'origine de l'interaction peut-elle notifier tout le monde ?
 *
 * MentionEveryone couvre `@everyone`, `@here` ET les rôles non mentionnables.
 * Des permissions illisibles répondent « non » : transformer un « je ne sais
 * pas » en droit de notifier tout le serveur serait le pire des replis.
 */
function peutMentionnerTous(interaction) {
    const perms = interaction?.memberPermissions || interaction?.member?.permissions;
    return typeof perms?.has === 'function' && perms.has(PermissionFlagsBits.MentionEveryone);
}

/** Identifiants d'un motif, dédoublonnés et plafonnés. */
function extraireIdentifiants(contenu, motif) {
    const trouves = new Set();
    for (const correspondance of String(contenu).matchAll(motif)) trouves.add(correspondance[1]);
    return [...trouves].slice(0, MAX_MENTIONS);
}

/**
 * Le rôle est-il mentionnable par un membre ordinaire ?
 *
 * ⚠️ Un rôle INCONNU du cache est traité comme mentionnable. C'est délibéré : un
 * rôle créé à l'instant ne doit pas faire taire un ping légitime. Le cas
 * dangereux — `@everyone` — ne passe jamais par ici.
 */
function estRoleMentionnable(interaction, roleId) {
    const role = interaction?.guild?.roles?.cache?.get(String(roleId));
    return role ? Boolean(role.mentionable) : true;
}

/**
 * `allowedMentions` pour le texte libre d'une commande personnalisée.
 *
 * Deux formes sont rendues, et le choix n'est pas cosmétique : Discord REFUSE un
 * `parse` non vide combiné à une liste `users` ou `roles` non vide.
 *
 *   • La personne a MentionEveryone — elle peut déjà tout notifier à la main. On
 *     ouvre par catégories, rien n'est restreint.
 *   • Elle ne l'a pas. On ferme les catégories et on n'ouvre QUE les
 *     identifiants qu'elle pourrait mentionner. `@everyone` et `@here` restent
 *     écrits dans le message, en clair, sans notifier personne — ce qui est
 *     exactement ce que produirait sa propre saisie.
 */
function mentionsAutoriseesPour(interaction, contenu) {
    if (peutMentionnerTous(interaction)) return { parse: ['users', 'roles', 'everyone'] };
    return {
        parse: [],
        users: extraireIdentifiants(contenu, MENTION_UTILISATEUR),
        roles: extraireIdentifiants(contenu, MENTION_ROLE).filter(id => estRoleMentionnable(interaction, id)),
    };
}

/**
 * Restreint un verrou DÉJÀ CONSTRUIT à ce que la personne pourrait faire.
 *
 * Sert au chemin embed, où les mentions sont celles cochées SUR L'EMBED et
 * rejouées dans un `content` (buildMentionPayload). Les mentions d'un embed ne
 * notifient pas ; cette ligne de rejeu, elle, si.
 *
 * On RETIRE, on n'ajoute jamais : une configuration qui ne demande pas
 * `@everyone` ne doit pas se le voir accorder parce que la personne en a le droit.
 */
function restreindreMentions(mentions, interaction) {
    const verrou = {
        parse: [...(mentions?.parse || [])],
        users: [...(mentions?.users || [])],
        roles: [...(mentions?.roles || [])],
    };
    if (peutMentionnerTous(interaction)) return verrou;

    verrou.parse = verrou.parse.filter(categorie => categorie !== 'everyone');
    verrou.roles = verrou.roles.filter(id => estRoleMentionnable(interaction, id));
    return verrou;
}

module.exports = { mentionsAutoriseesPour, restreindreMentions, peutMentionnerTous, MAX_MENTIONS };
