// ═══════════════════════════════════════════════════════════════════
//  Contrat de sous-traitance : les commandes qui règlent Quasar
//
//  L'article 2.3 du contrat dit que le refus bloque l'accès aux fonctions de
//  configuration. Le dashboard l'applique (api/middleware/requireContract.js),
//  Discord seulement pour trois commandes jusqu'à la v4.18.1.
//
//  La vérification est faite une fois, avant l'exécution de la commande
//  (bot/index.js) : une commande de réglage ajoutée plus tard n'a qu'à être
//  inscrite ici, et test/contract-commands.test.js échoue si elle ne l'est pas.
//
//  Hors instance publique, rien ne change : isContractRequired() y répond false.
// ═══════════════════════════════════════════════════════════════════

const { PermissionFlagsBits } = require('discord.js');
const { isContractRequired, hasAcceptedCurrent, listAcceptedCurrent } = require('../../api/services/contract');

// Ce qui met une fonction en route ou change ce qu'elle fait. `true` : toute la
// commande. Le reste demeure libre : consulter, arrêter, retirer, modérer, et l'usage
// courant (tickets, salons vocaux). Un contrat en attente ne doit ni désarmer une
// équipe de modération, ni empêcher d'arrêter un traitement.
const REGLAGES = {
    autorole: ['add'],
    citations: ['salon', 'style', 'explication'],
    cmd: ['create', 'edit'],
    embed: ['create', 'send', 'edit'],
    leave: ['channel', 'message', 'embed', 'image'],
    log: true,
    reactionrole: ['create', 'add'],
    tempvoice: ['setup', 'enable'],
    ticket: ['setup'],
    voicerole: ['set'],
    welcome: ['channel', 'message', 'embed', 'image'],
};

// Discord laisse trois secondes pour répondre à une commande.
const RECHERCHE_MS = 1500;
const LOT_MAX = 100; // limite de Discord par demande

const estReglage = (commande, sous) => REGLAGES[commande] === true || !!REGLAGES[commande]?.includes(sous);

const estAdmin = membre => !!membre?.permissions?.has(PermissionFlagsBits.Administrator);

/** Une personne administratrice de CE serveur a-t-elle accepté la version en vigueur ? */
async function serveurCouvert(guild) {
    const acceptants = listAcceptedCurrent();
    if (acceptants.includes(guild.ownerId)) return true;
    if (acceptants.some(id => estAdmin(guild.members.cache.get(id)))) return true;

    const fin = Date.now() + RECHERCHE_MS;
    const inconnus = acceptants.filter(id => !guild.members.cache.has(id));
    for (let i = 0; i < inconnus.length && Date.now() < fin; i += LOT_MAX) {
        // Sans réponse de Discord, la commande est refusée : comme sur le dashboard, un
        // incident technique ne vaut pas acceptation.
        const membres = await guild.members.fetch({ user: inconnus.slice(i, i + LOT_MAX), time: fin - Date.now() }).catch(() => null);
        if (membres?.some(estAdmin)) return true;
    }
    return false;
}

/**
 * Le contrat est conclu avec « la personne administratrice » du serveur (article 2.2).
 * Une personne administratrice l'accepte donc elle-même, comme sur le dashboard. Une
 * personne à qui un réglage a été confié sans ce droit n'a pas à s'engager pour le
 * serveur : elle est couverte dès qu'une personne administratrice l'a accepté.
 *
 * @returns {Promise<null | { title: string, cause: string, action: string }>}  à passer à `userError`
 */
async function contratAAccepter(interaction) {
    if (!interaction.guild || !isContractRequired()) return null;
    if (!estReglage(interaction.commandName, interaction.options?.getSubcommand?.(false))) return null;

    if (hasAcceptedCurrent(interaction.user.id)) return null;
    const admin = !!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
    if (!admin && await serveurCouvert(interaction.guild)) return null;

    const reste = 'Arrêter une fonction, consulter les réglages et modérer restent possibles.';
    return admin ? {
        title: 'Contrat à accepter',
        cause: `Sur cette instance, régler Quasar demande d'avoir accepté la version en vigueur du contrat de sous-traitance. ${reste}`,
        action: 'Connectez-vous au dashboard : le contrat s\'y affiche. Relancez ensuite la commande.',
    } : {
        title: 'Contrat à accepter',
        cause: `Sur cette instance, régler Quasar demande qu'une personne administratrice du serveur ait accepté la version en vigueur du contrat de sous-traitance. ${reste}`,
        action: 'Demandez à une personne administratrice de se connecter au dashboard : le contrat s\'y affiche. Relancez ensuite la commande.',
    };
}

module.exports = { contratAAccepter, REGLAGES };
