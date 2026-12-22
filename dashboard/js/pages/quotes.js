// ═══════════════════════════════════════════════════════════════
//  Citations — réglages et aperçu
//
//  Le style, la couleur et l'aperçu viennent de js/cardPicker.js.
// ═══════════════════════════════════════════════════════════════

const QUOTE_SAMPLE = 'Je ne suis pas en retard, c’est la réunion qui est en avance.';

async function loadQuotes(container, guildId) {
    container.innerHTML = `
        <div class="main-header">
            <h1 class="main-title">💬 Citations</h1>
            <p class="main-subtitle">Un salon où chaque phrase devient une image</p>
        </div>
        <div id="quotes-content"><p style="color:var(--text-secondary)">Chargement...</p></div>
    `;

    const [state, channels] = await Promise.all([
        API.get(`/api/guilds/${guildId}/quotes`),
        API.get(`/api/guilds/${guildId}/channels`).then(r => r || []),
    ]);
    const root = document.getElementById('quotes-content');
    if (!root) return; // page quittée pendant le chargement
    if (!state?.config) {
        root.innerHTML = '<div class="card">Les réglages des citations n’ont pas pu être chargés. Rechargez la page pour réessayer.</div>';
        return;
    }

    const { TEXTE_MAX, entreGuillemets } = QuasarCards;
    const salons = channels.filter(c => c.type === 0);
    const inconnu = state.config.channel_id && !salons.some(c => c.id === state.config.channel_id);
    const date = cardDate();

    root.innerHTML = `
        <div id="quotes-notices"></div>
        <div class="quotes-layout">
            <div class="card quotes-preview">
                <div class="card-title">Aperçu</div>
                <canvas id="quotes-canvas" class="cards-canvas"></canvas>
                <p class="quotes-caption">Citation de <b>@${escapeHtml(currentUser.username)}</b></p>
                <label class="cards-label" for="quotes-text">Phrase d'essai</label>
                <textarea class="input" id="quotes-text" rows="2" maxlength="${TEXTE_MAX}" style="resize:vertical">${escapeHtml(QUOTE_SAMPLE)}</textarea>
                <p class="cards-hint">Elle sert à l'aperçu, elle n'est ni envoyée ni enregistrée. Sur Discord, la photo est celle de la personne citée.</p>
            </div>
            <div class="card">
                <div class="card-title-row">
                    <div class="card-title">Réglages</div>
                    <span class="quotes-state" id="quotes-state"></span>
                    <label class="toggle"><input type="checkbox" id="quotes-enabled" aria-label="Activer les citations" ${state.config.enabled ? 'checked' : ''}><span class="toggle-slider"></span></label>
                </div>
                <label class="cards-label" for="quotes-channel">Salon des citations</label>
                <select class="select" id="quotes-channel">
                    <option value="">Choisir un salon</option>
                    ${inconnu ? `<option value="${escapeHtml(state.config.channel_id)}">Salon introuvable</option>` : ''}
                    ${salons.map(c => `<option value="${escapeHtml(c.id)}">#${escapeHtml(c.name)}</option>`).join('')}
                </select>
                <p class="cards-hint">Un salon réservé à cet usage : tout message écrit y est remplacé par une image.</p>

                <div id="quotes-look"></div>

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

    // L'état est écrit : un interrupteur éteint se remarque mal, et les réglages
    // s'enregistrent aussi bien arrêtés qu'activés.
    const showState = () => { $('quotes-state').textContent = $('quotes-enabled').checked ? 'Activées' : 'Arrêtées'; };
    $('quotes-enabled').addEventListener('change', showState);

    const photo = cardPhoto(currentUser, () => look.render());
    const look = createCardPicker({
        host: $('quotes-look'), canvas: $('quotes-canvas'), style: state.config.style, accent: state.config.accent,
        contenu: () => ({
            texte: entreGuillemets($('quotes-text').value.trim() || QUOTE_SAMPLE), nom: currentUser.username, serveur: currentGuild.name,
            date, detail: date, legende: currentGuild.name, rubrique: 'Citation', photo: photo.image,
        }),
    });
    $('quotes-text').addEventListener('input', look.render);
    $('quotes-save').addEventListener('click', (e) => withDebounce(e.currentTarget, async () => {
        const result = await API.put(`/api/guilds/${guildId}/quotes`, {
            enabled: $('quotes-enabled').checked,
            channel_id: $('quotes-channel').value || null,
            ...look.value(),
        });
        if (!result?.success) return showToast(result?.error || 'L\'enregistrement a échoué', 'error');
        notices(result);
        showToast(result.config.enabled ? 'Citations activées' : 'Réglages enregistrés, citations arrêtées. Pour les lancer : l\'interrupteur, puis « Enregistrer ».');
    }));

    notices(state);
    showState();
}
