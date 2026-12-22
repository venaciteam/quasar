const { isContractRequired, hasAcceptedCurrent } = require('../../api/services/contract');

/**
 * Sur l'instance publique, une fonction que le contrat couvre ne s'active pas d'une
 * commande sans l'avoir accepté : le dashboard, lui, le demande déjà à l'entrée.
 *
 * @param {string} userId
 * @param {string} sujet  « les citations sont couvertes », « ces images sont couvertes »
 * @returns {null | { title: string, cause: string, action: string }}  à passer à `userError`
 */
function contratAAccepter(userId, sujet) {
    if (!isContractRequired() || hasAcceptedCurrent(userId)) return null;
    return {
        title: 'Contrat à accepter',
        cause: `Sur cette instance, ${sujet} par la dernière version du contrat de sous-traitance, que vous n'avez pas encore acceptée.`,
        action: 'Connectez-vous au dashboard avec un compte administrateur du serveur : le contrat s\'y affiche. Relancez ensuite la commande.',
    };
}

module.exports = { contratAAccepter };
