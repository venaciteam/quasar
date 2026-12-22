// ═══════════════════════════════════════════════════════════════
//  Choix du style et de la couleur d'une carte, avec son aperçu
//
//  Commun aux pages Citations et Welcome / Leave. L'aperçu est dessiné par
//  js/cards.js, le moteur dont se sert le bot : ce qui s'affiche ici est ce qui part
//  dans le salon.
// ═══════════════════════════════════════════════════════════════

const CARD_COLORS = [
    ['#e879b9', 'Rose'], ['#8b7bff', 'Violet'], ['#5b8def', 'Bleu'], ['#2bb8a3', 'Turquoise'],
    ['#ffd23f', 'Jaune'], ['#d7263d', 'Rouge'], ['#e9e9ee', 'Blanc'],
];

/** Photo de la personne connectée, ou son initiale si elle n'est pas joignable. */
function loadCardPhoto(user) {
    const initiale = () => {
        const c = document.createElement('canvas');
        c.width = c.height = 512;
        const x = c.getContext('2d');
        x.fillStyle = '#5865f2';
        x.fillRect(0, 0, 512, 512);
        x.fillStyle = '#fff';
        x.textAlign = 'center';
        x.font = '700 260px "Hanken Grotesk", sans-serif';
        x.fillText((Array.from(user.username || '?')[0]).toUpperCase(), 256, 348);
        return c;
    };
    if (!user.avatar) return Promise.resolve(initiale());
    return new Promise((resolve) => {
        const image = new Image();
        // Sans cela, le style « Grand écran », qui lit les pixels, serait refusé par le navigateur.
        image.crossOrigin = 'anonymous';
        image.onload = () => resolve(image);
        image.onerror = () => resolve(initiale());
        // Un CDN qui ne répond pas ne doit pas retenir toute la page.
        setTimeout(() => resolve(initiale()), 3000);
        image.src = `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=512`;
    });
}

/**
 * Pose les réglages dans `host` et dessine l'aperçu dans `canvas`.
 *
 * @param {object} options
 * @param {HTMLElement} options.host
 * @param {HTMLCanvasElement} options.canvas
 * @param {string} options.style
 * @param {string|null} options.accent   null : la couleur d'origine du style
 * @param {() => object} options.contenu  contenu de la carte, cf. cards.js
 * @returns {{ render: () => void, value: () => { style: string, accent: string|null } }}
 */
function createCardPicker({ host, canvas, style, accent, contenu }) {
    const { STYLES, STYLE_PAR_DEFAUT, POLICES, dessiner, estStyle } = QuasarCards;
    const form = { style: estStyle(style) ? style : STYLE_PAR_DEFAUT, accent: accent || '' };

    host.innerHTML = `
        <div class="cards-label">Style</div>
        <div class="cards-styles" role="group" aria-label="Style">
            ${Object.entries(STYLES).map(([key, s]) => `<button type="button" data-style="${key}"><canvas class="cards-canvas" aria-hidden="true"></canvas>${escapeHtml(s.nom)}</button>`).join('')}
        </div>
        <p class="cards-hint"></p>
        <div class="cards-label">Couleur</div>
        <div class="cards-colors" role="group" aria-label="Couleur">
            ${CARD_COLORS.map(([hex, nom]) => `<button type="button" class="cards-swatch" data-color="${hex}" aria-label="${nom}" title="${nom}"><span style="background:${hex}"></span></button>`).join('')}
            <label class="btn btn-secondary cards-custom">Autre <input type="color"></label>
            <button type="button" class="btn btn-secondary cards-reset">Couleur du style</button>
        </div>
    `;
    const styles = host.querySelector('.cards-styles'), note = host.querySelector('.cards-hint');
    const colors = host.querySelector('.cards-colors'), custom = colors.querySelector('input'), reset = colors.querySelector('.cards-reset');

    let later = 0;
    const render = () => {
        if (!canvas.isConnected) return; // page quittée
        const c = contenu();
        const couleur = form.accent || STYLES[form.style].accent;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `${c.texte} ${c.nom}, ${c.detail}`);
        dessiner(canvas, c, { style: form.style, accent: couleur });
        note.textContent = STYLES[form.style].note;
        custom.value = couleur;
        reset.disabled = !form.accent;
        for (const b of styles.children) b.setAttribute('aria-pressed', String(b.dataset.style === form.style));
        for (const b of colors.querySelectorAll('.cards-swatch')) b.setAttribute('aria-pressed', String(b.dataset.color === couleur.toLowerCase()));
        // Les six vignettes attendent une pause : l'aperçu principal suit la saisie.
        clearTimeout(later);
        later = setTimeout(() => {
            for (const b of styles.children) dessiner(b.firstElementChild, c, { style: b.dataset.style, accent: b.dataset.style === form.style ? couleur : '', echelle: 0.36 });
        }, 160);
    };

    styles.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) { form.style = b.dataset.style; form.accent = ''; render(); }
    });
    colors.addEventListener('click', (e) => {
        const b = e.target.closest('.cards-swatch');
        if (b) { form.accent = b.dataset.color; render(); }
    });
    custom.addEventListener('input', () => { form.accent = custom.value; render(); });
    reset.addEventListener('click', () => { form.accent = ''; render(); });

    render();
    // Un canvas n'attend pas ses polices : premier dessin avec celles de repli, second avec les bonnes.
    Promise.all(POLICES.map(p => document.fonts.load(p, `Éà«œ${currentUser.username}${currentGuild.name}`))).then(render, () => {});

    return { render, value: () => ({ style: form.style, accent: form.accent || null }) };
}

/** « 1er janvier 2027 » */
function cardDate() {
    return new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
}
