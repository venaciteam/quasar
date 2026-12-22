// ═══════════════════════════════════════════════════════════════
//  Partials de la vitrine — mini-moteur d'inclusion
//
//  La vitrine est en HTML statique (pas de moteur de template : Quasar est un
//  bot Discord auto-hébergeable, on ne lui ajoute pas EJS pour cinq pages). Mais
//  depuis le passage au chrome standard DS v2, le header et le menu « … »
//  représentent ~90 lignes de markup identique sur CHAQUE page vitrine — dont
//  les liens légaux, qui portent une obligation légale et ne doivent jamais
//  diverger d'une page à l'autre.
//
//  D'où ce moteur volontairement minuscule : il ne fait que deux choses, et
//  n'a pas vocation à en faire une troisième. Si un jour il en faut plus, c'est
//  le signal qu'il faut un vrai moteur de template, pas rallonger celui-ci.
//
//    1. Inclusion       {{> nom}}   -> public/partials/nom.html
//    2. Variable        {{ctx}}     -> valeur, échappée HTML
//
//  Les inclusions sont récursives (header inclut menu) avec une profondeur
//  bornée : un partial qui s'inclurait lui-même boucle à l'infini sinon.
//
//  Sécurité : les partials sont des fichiers du repo, jamais du contenu
//  utilisateur — leur HTML est donc injecté tel quel. En revanche les VALEURS
//  des variables sont échappées : elles viennent des pages (littéraux
//  aujourd'hui), et rien ne garantit qu'elles le resteront.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

const PARTIALS_DIR = path.join(__dirname, '..', '..', 'public', 'partials');

// Profondeur d'inclusion maximale. 4 est très large pour un chrome à deux
// niveaux (page -> header -> menu) : c'est un garde-fou contre la récursion
// infinie, pas une limite de conception.
const MAX_DEPTH = 4;

// Contenu brut des partials, lu une fois pour la vie du process (comme
// assetVersion) : les fichiers ne changent pas sans redéploiement.
const rawCache = new Map();

const INCLUDE = /\{\{>\s*([a-z0-9_-]+)\s*\}\}/gi;
const VARIABLE = /\{\{([a-z0-9_-]+)\}\}/gi;

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/** Lit un partial. Un partial introuvable rend une chaîne vide (jamais d'exception). */
function readPartial(name) {
    if (rawCache.has(name)) return rawCache.get(name);

    const filePath = path.join(PARTIALS_DIR, `${name}.html`);
    // Le nom vient du gabarit (fichier du repo), pas d'une requête, mais la
    // vérification coûte une ligne et ferme définitivement la traversée.
    if (!filePath.startsWith(PARTIALS_DIR + path.sep)) return '';

    let content = '';
    try {
        content = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
        console.error(`[Quasar] Partial « ${name} » illisible :`, err.message);
    }
    rawCache.set(name, content);
    return content;
}

/** Substitue les variables. */
function applyVariables(template, data) {
    return template.replace(VARIABLE, (match, name) => (
        // Une variable non fournie est laissée TELLE QUELLE plutôt que vidée :
        // un placeholder visible se remarque en relecture, une disparition
        // silencieuse non. Ne concerne pas les placeholders __MAJUSCULES__ des
        // autres étages (vnctDs / assetVersion), qui n'ont pas cette forme.
        Object.hasOwn(data, name) ? escapeHtml(data[name]) : match
    ));
}

/**
 * Rend un gabarit : inclusions, puis variables.
 *
 * @param {string} html — gabarit de page
 * @param {Record<string, unknown>} data — variables
 * @returns {string}
 */
function expand(html, data = {}) {
    return applyVariables(expandPartials(html, 0), data);
}

/**
 * Développe récursivement les {{> partial}}, SANS toucher aux variables : elles
 * sont résolues une seule fois, sur l'arbre complet (cf. expand). Les appliquer
 * à chaque niveau les ferait passer deux fois sur le markup des partials.
 *
 * @param {string} html
 * @param {number} depth — profondeur courante
 * @returns {string}
 */
function expandPartials(html, depth) {
    if (depth >= MAX_DEPTH) {
        console.error('[Quasar] Inclusion de partials trop profonde : récursion probable.');
        return html.replace(INCLUDE, '');
    }
    return html.replace(INCLUDE, (_match, name) => expandPartials(readPartial(name), depth + 1));
}

module.exports = { expand };
