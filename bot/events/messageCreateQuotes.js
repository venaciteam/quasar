const { Events } = require('discord.js');
const { traiterMessage } = require('../modules/quotes');

// Second écouteur de messages du bot, avec le salon piège (messageCreate.js). Hors d'un
// salon de citations, il ne coûte qu'une lecture de Map.
module.exports = {
    name: Events.MessageCreate,
    once: false,
    execute: traiterMessage,
};
