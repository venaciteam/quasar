// ═══════════════════════════════════════════════════════════════
//  Citations — réglages et aperçu
//
//  L'aperçu est dessiné par js/cards.js, le moteur dont se sert le bot : ce qui
//  s'affiche ici est ce qui part dans le salon.
// ═══════════════════════════════════════════════════════════════

const QUOTE_COLORS = [
    ['#e879b9', 'Rose'], ['#8b7bff', 'Violet'], ['#5b8def', 'Bleu'], ['#2bb8a3', 'Turquoise'],
    ['#ffd23f', 'Jaune'], ['#d7263d', 'Rouge'], ['#e9e9ee', 'Blanc'],
];
const QUOTE_SAMPLE = 'Je ne suis pas en retard, c’est la réunion qui est en avance.';

/** Photo de la personne connectée, ou son initiale si elle n'est pas joignable. */
function loadQuotePhoto(user) {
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
        image.src = `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=512`;
    });
}

async function loadQuotes(container, guildId) {
    container.innerHTML = `
        <div class="main-header">
            <h1 class="main-title">💬 Citations</h1>
            <p class="main-subtitle">Un salon où chaque phrase devient une image</p>
        </div>
        <div id="quotes-content"><p style="color:var(--text-secondary)">Chargement...</p></div>
    `;

    const [state, channels, photo] = await Promise.all([
        API.get(`/api/guilds/${guildId}/quotes`),
        API.get(`/api/guilds/${guildId}/channels`).then(r => r || []),
        loadQuotePhoto(currentUser),
    ]);
    const root = document.getElementById('quotes-content');
    if (!root) return; // page quittée pendant le chargement
    if (!state?.config) {
        root.innerHTML = '<div class="card">Les réglages des citations n’ont pas pu être chargés. Rechargez la page pour réessayer.</div>';
        return;
    }

    const { STYLES, POLICES, TEXTE_MAX, dessiner, entreGuillemets } = QuasarCards;
    const form = { style: state.config.style, accent: state.config.accent || '', text: QUOTE_SAMPLE };
    const salons = channels.filter(c => c.type === 0);
    const inconnu = state.config.channel_id && !salons.some(c => c.id === state.config.channel_id);
    const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');

    root.innerHTML = `
        <div id="quotes-notices"></div>
        <div class="quotes-layout">
            <div class="card quotes-preview">
                <div class="card-title">Aperçu</div>
                <canvas id="quotes-canvas" role="img"></canvas>
                <p class="quotes-caption">Citation de <b>@${escapeHtml(currentUser.username)}</b></p>
                <label class="quotes-label" for="quotes-text">Phrase d'essai</label>
                <textarea class="input" id="quotes-text" rows="2" maxlength="${TEXTE_MAX}" style="resize:vertical">${escapeHtml(form.text)}</textarea>
                <p class="quotes-hint">Elle sert à l'aperçu, elle n'est ni envoyée ni enregistrée. Sur Discord, la photo est celle de la personne citée.</p>
            </div>
            <div class="card">
                <div class="card-title-row">
                    <div class="card-title">Réglages</div>
                    <span class="quotes-state" id="quotes-state"></span>
                    <label class="toggle"><input type="checkbox" id="quotes-enabled" aria-label="Activer les citations" ${state.config.enabled ? 'checked' : ''}><span class="toggle-slider"></span></label>
                </div>
                <label class="quotes-label" for="quotes-channel">Salon des citations</label>
                <select class="select" id="quotes-channel">
                    <option value="">Choisir un salon</option>
                    ${inconnu ? `<option value="${escapeHtml(state.config.channel_id)}">Salon introuvable</option>` : ''}
                    ${salons.map(c => `<option value="${escapeHtml(c.id)}">#${escapeHtml(c.name)}</option>`).join('')}
                </select>
                <p class="quotes-hint">Un salon réservé à cet usage : tout message écrit y est remplacé par une image.</p>

                <div class="quotes-label" id="quotes-style-label">Style</div>
                <div class="quotes-styles" id="quotes-styles" role="group" aria-labelledby="quotes-style-label">
                    ${Object.entries(STYLES).map(([key, s]) => `<button type="button" data-style="${key}"><canvas aria-hidden="true"></canvas>${escapeHtml(s.nom)}</button>`).join('')}
                </div>
                <p class="quotes-hint" id="quotes-style-note"></p>

                <div class="quotes-label" id="quotes-color-label">Couleur</div>
                <div class="quotes-colors" id="quotes-colors" role="group" aria-labelledby="quotes-color-label">
                    ${QUOTE_COLORS.map(([hex, nom]) => `<button type="button" class="quotes-swatch" data-color="${hex}" aria-label="${nom}" title="${nom}"><span style="background:${hex}"></span></button>`).join('')}
                    <label class="btn btn-secondary quotes-custom">Autre <input type="color" id="quotes-color"></label>
                    <button type="button" class="btn btn-secondary" id="quotes-color-reset">Couleur du style</button>
                </div>

                <button class="btn btn-primary" id="quotes-save" type="button">Enregistrer</button>
            </div>
        </div>
        <div class="card">
            <div class="card-title">Comment citer</div>
            <div class="quotes-rules">
                <div><b>Sans mention</b><p>La citation est signée par la personne qui écrit le message.</p></div>
                <div><b>Avec une mention au début ou à la fin</b><p>La citation est signée par la personne mentionnée. « Ajoutée par » indique qui a écrit le message.</p></div>
                <div><b>Retirer une citation</b><p>Le bouton « Retirer » répond à la personne citée, à celle qui a ajouté la citation et à l'équipe de modération.</p></div>
                <div><b>Ce qui reste un message</b><p>Les réponses, les fils et les messages avec un lien ou une pièce jointe ne sont pas transformés. Une phrase de plus de ${TEXTE_MAX} caractères non plus, ni celle d'une personne qui n'a pas accès au salon : elle ne pourrait pas la retirer.</p></div>
            </div>
        </div>
        ${renderCommandsBlock([
            ['/citations salon #salon', 'Choisir le salon et activer les citations'],
            ['/citations style', 'Changer l\'apparence des images'],
            ['/citations explication', 'Envoyer dans le salon un message qui explique comment faire'],
            ['/citations off', 'Arrêter les citations'],
        ])}
    `;

    const $ = id => document.getElementById(id);
    $('quotes-channel').value = state.config.channel_id || '';

    const notices = (s) => {
        const lignes = [...s.warnings];
        if (!s.images) lignes.push('La machine qui héberge Quasar ne sait pas fabriquer d\'images : les citations partiront en message Discord classique.');
        $('quotes-notices').innerHTML = lignes.map(l => `<div class="card quotes-notice" role="status">⚠️ ${escapeHtml(l)}</div>`).join('');
    };

    const contenu = () => ({
        texte: entreGuillemets(form.text.trim() || QUOTE_SAMPLE), nom: currentUser.username, serveur: currentGuild.name,
        date, detail: date, legende: currentGuild.name, rubrique: 'Citation', photo,
    });

    // L'état est écrit : un interrupteur éteint se remarque mal, et les réglages
    // s'enregistrent aussi bien arrêtés qu'activés.
    const showState = () => { $('quotes-state').textContent = $('quotes-enabled').checked ? 'Activées' : 'Arrêtées'; };
    $('quotes-enabled').addEventListener('change', showState);

    let later = 0;
    const render = () => {
        if (!$('quotes-canvas')) return;
        const c = contenu();
        const accent = form.accent || STYLES[form.style].accent;
        $('quotes-canvas').setAttribute('aria-label', `${c.texte} ${c.nom}, ${date}`);
        dessiner($('quotes-canvas'), c, { style: form.style, accent });
        $('quotes-style-note').textContent = STYLES[form.style].note;
        $('quotes-color').value = accent;
        $('quotes-color-reset').disabled = !form.accent;
        for (const b of $('quotes-styles').children) b.setAttribute('aria-pressed', String(b.dataset.style === form.style));
        for (const b of $('quotes-colors').querySelectorAll('.quotes-swatch')) b.setAttribute('aria-pressed', String(b.dataset.color === accent.toLowerCase()));
        // Les six vignettes attendent une pause : l'aperçu principal suit la saisie.
        clearTimeout(later);
        later = setTimeout(() => {
            if (!$('quotes-styles')) return;
            for (const b of $('quotes-styles').children) dessiner(b.firstElementChild, c, { style: b.dataset.style, accent: b.dataset.style === form.style ? accent : '', echelle: 0.36 });
        }, 160);
    };

    $('quotes-text').addEventListener('input', (e) => { form.text = e.target.value; render(); });
    $('quotes-styles').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) { form.style = b.dataset.style; form.accent = ''; render(); }
    });
    $('quotes-colors').addEventListener('click', (e) => {
        const b = e.target.closest('.quotes-swatch');
        if (b) { form.accent = b.dataset.color; render(); }
    });
    $('quotes-color').addEventListener('input', (e) => { form.accent = e.target.value; render(); });
    $('quotes-color-reset').addEventListener('click', () => { form.accent = ''; render(); });
    $('quotes-save').addEventListener('click', (e) => withDebounce(e.currentTarget, async () => {
        const result = await API.put(`/api/guilds/${guildId}/quotes`, {
            enabled: $('quotes-enabled').checked,
            channel_id: $('quotes-channel').value || null,
            style: form.style,
            accent: form.accent || null,
        });
        if (!result?.success) return showToast(result?.error || 'L\'enregistrement a échoué', 'error');
        notices(result);
        showToast(result.config.enabled ? 'Citations activées' : 'Réglages enregistrés, citations arrêtées. Pour les lancer : l\'interrupteur, puis « Enregistrer ».');
    }));

    notices(state);
    showState();
    render();
    // Un canvas n'attend pas ses polices : premier dessin avec celles de repli, second avec les bonnes.
    Promise.all(POLICES.map(p => document.fonts.load(p, `Éà«œ${currentUser.username}${currentGuild.name}`))).then(render, () => {});
}
