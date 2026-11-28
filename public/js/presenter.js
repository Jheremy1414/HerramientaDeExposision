(function (global) {
  'use strict';

  const {
    client,
    config,
    REACTION_EMOJIS,
    escapeHtml,
    fetchInitialSessionBundle,
    callPresenterAction,
    callManageQuestion,
    callManageSections,
    uploadQuestionImage
  } = global.UATFApp;

  const PIN_STORAGE_KEY = 'uatf_presenter_pin_v1';
  const QR_URL_STORAGE_KEY = 'uatf_custom_qr_url_v1';
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const SENDER_COLORS = ['#8C1022', '#0E6633', '#1D4ED8', '#B45309', '#0F766E', '#6D28D9'];

  const state = {
    session: null,
    sections: [],
    questions: [],
    votes: [],
    notes: [],
    noteReactions: [],
    telemetry: [],
    onlineCount: 0,
    pin: '',
    isUnlocked: false,
    activeStage: 'votes',
    selectedSectionId: null,
    sectionsMenuOpen: false,
    drawerOpen: false,
    editorMode: 'update',
    editingQuestionId: null,
    editorImageUrl: '',
    sectionEditorMode: 'create',
    editingSectionId: null,
    lastOnlineCount: 0,
    lastVoteCount: 0
  };

  const els = {
    infoDock: document.getElementById('info-dock'),
    btnOpenInfoDrawer: document.getElementById('btn-open-info-drawer'),
    btnCloseInfoDrawer: document.getElementById('btn-close-info-drawer'),

    badgeDeviceCount: document.getElementById('badge-device-count'),
    headerDeviceCount: document.getElementById('header-device-count'),
    tabBadgeVotes: document.getElementById('tab-badge-votes'),
    tabBadgeNotes: document.getElementById('tab-badge-notes'),
    surpriseCountLabel: document.getElementById('surprise-count-label'),

    qrContainer: document.getElementById('qr-container'),
    qrModalContainer: document.getElementById('qr-modal-container'),
    btnExpandQr: document.getElementById('btn-expand-qr'),

    btnFullscreenApp: document.getElementById('btn-fullscreen-app'),
    btnOpenPin: document.getElementById('btn-open-pin'),
    btnLogoutPresenter: document.getElementById('btn-logout-presenter'),
    btnLogoutModal: document.getElementById('btn-logout-modal'),
    customQrUrlInput: document.getElementById('custom-qr-url-input'),
    btnSaveQrUrl: document.getElementById('btn-save-qr-url'),

    stageVotes: document.getElementById('stage-votes'),
    stageNotes: document.getElementById('stage-notes'),

    sectionsDropdownWrap: document.getElementById('sections-dropdown-wrap'),
    btnToggleSections: document.getElementById('btn-toggle-sections'),
    activeSectionLabel: document.getElementById('active-section-label'),
    sectionsPopover: document.getElementById('sections-popover'),
    sectionsList: document.getElementById('sections-list'),
    sectionsAdminControls: document.getElementById('sections-admin-controls'),
    btnMoveSecPrev: document.getElementById('btn-move-sec-prev'),
    btnMoveSecNext: document.getElementById('btn-move-sec-next'),
    btnRenameSection: document.getElementById('btn-rename-section'),
    btnNewSection: document.getElementById('btn-new-section'),

    questionStepper: document.getElementById('question-stepper'),
    questionStageBody: document.getElementById('question-stage-body'),
    questionShowcase: document.getElementById('question-showcase'),
    qCategory: document.getElementById('presenter-q-category'),
    qPrompt: document.getElementById('presenter-q-prompt'),
    qImageWrap: document.getElementById('presenter-q-image-wrap'),
    qImage: document.getElementById('presenter-q-image'),
    liveVotesPill: document.getElementById('presenter-live-votes-pill'),
    btnPrevQ: document.getElementById('btn-prev-q'),
    btnNextQ: document.getElementById('btn-next-q'),
    btnOrderPrev: document.getElementById('btn-order-prev'),
    btnOrderNext: document.getElementById('btn-order-next'),
    btnEditQ: document.getElementById('btn-edit-q'),
    btnNewQ: document.getElementById('btn-new-q'),
    btnToggleVoteResults: document.getElementById('btn-toggle-vote-results'),
    voteBars: document.getElementById('presenter-vote-bars'),
    qExplanation: document.getElementById('presenter-q-explanation'),

    notesEmpty: document.getElementById('notes-empty-state'),
    notesGrid: document.getElementById('presenter-notes-grid'),

    btnOpenQrSurprise: document.getElementById('btn-open-qr-surprise'),
    telemetryKpis: document.getElementById('telemetry-kpis'),
    telemetryChartsGrid: document.getElementById('telemetry-charts-grid'),
    telemetryTableBody: document.getElementById('telemetry-table-body'),

    pinForm: document.getElementById('pin-form'),
    pinInput: document.getElementById('pin-input'),
    pinError: document.getElementById('pin-error-msg'),

    qeBadge: document.getElementById('qe-badge'),
    qeTitle: document.getElementById('qe-title'),
    qeForm: document.getElementById('question-editor-form'),
    qeSection: document.getElementById('qe-section'),
    qeCategory: document.getElementById('qe-category'),
    qePrompt: document.getElementById('qe-prompt'),
    qeImageFile: document.getElementById('qe-image-file'),
    qeUploadStatus: document.getElementById('qe-upload-status'),
    qeImageRemove: document.getElementById('qe-image-remove'),
    qeImagePreviewWrap: document.getElementById('qe-image-preview-wrap'),
    qeImagePreview: document.getElementById('qe-image-preview'),
    qeOptionsList: document.getElementById('qe-options-list'),
    qeAddOption: document.getElementById('qe-add-option'),
    qeNoCorrect: document.getElementById('qe-no-correct'),
    qeExplanation: document.getElementById('qe-explanation'),
    qeSaveBtn: document.getElementById('qe-save-btn'),

    seBadge: document.getElementById('se-badge'),
    seTitle: document.getElementById('se-title'),
    seForm: document.getElementById('section-editor-form'),
    seNameInput: document.getElementById('se-name-input'),

    changePinForm: document.getElementById('change-pin-form'),
    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2400);
  }

  function triggerBump(el) {
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  function getSenderColor(name) {
    let sum = 0;
    const str = String(name || 'Anónimo');
    for (let i = 0; i < str.length; i++) sum += str.charCodeAt(i);
    return SENDER_COLORS[sum % SENDER_COLORS.length];
  }

  function openModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.add('open');
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.remove('open');
  }

  function setDrawerOpen(isOpen) {
    state.drawerOpen = isOpen;
    els.infoDock.classList.toggle('open', isOpen);
    els.btnOpenInfoDrawer.setAttribute('aria-expanded', String(isOpen));
  }

  function setSectionsMenuOpen(isOpen) {
    state.sectionsMenuOpen = isOpen;
    els.sectionsPopover.classList.toggle('hidden', !isOpen);
    els.btnToggleSections.setAttribute('aria-expanded', String(isOpen));
  }

  async function switchStage(stage, syncToPhones = true) {
    state.activeStage = stage;
    document.querySelectorAll('.stage-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.stage === stage);
    });
    els.stageVotes.classList.toggle('hidden', stage !== 'votes');
    els.stageNotes.classList.toggle('hidden', stage !== 'notes');
    els.sectionsDropdownWrap.classList.toggle('hidden', stage !== 'votes');
    setSectionsMenuOpen(false);

    if (syncToPhones && state.isUnlocked && state.session) {
      const res = await callPresenterAction(state.pin, 'set_active_stage', { stage });
      if (res.ok) state.session.active_stage = stage;
    }
  }

  function updateFullscreenButton() {
    const isFs = Boolean(document.fullscreenElement);
    els.btnFullscreenApp.textContent = isFs ? '✕ Salir' : '⛶ Ampliar';
  }

  function toggleFullscreenApp() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        showToast('El navegador no permitió pantalla completa');
      });
    } else {
      document.exitFullscreen?.();
    }
  }

  function resolveJoinUrl() {
    let custom = '';
    try {
      custom = global.localStorage.getItem(QR_URL_STORAGE_KEY) || '';
    } catch {
      custom = '';
    }
    const baseOverride = (custom || config.publicJoinUrlOverride || '').trim();
    if (baseOverride) return baseOverride;

    const origin = global.location.origin;
    if (origin === 'null' || global.location.protocol === 'file:') {
      return 'https://TU-USUARIO.github.io/TU-REPO/join.html?src=qr';
    }
    const pathname = global.location.pathname || '/';
    const pathDir = pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : /\.[a-z0-9]+$/i.test(pathname)
        ? pathname.replace(/\/[^/]*$/, '')
        : pathname;
    return `${origin}${pathDir}/join.html?src=qr`;
  }

  function renderQrCodes() {
    const url = resolveJoinUrl();
    if (els.customQrUrlInput && !els.customQrUrlInput.value) {
      els.customQrUrlInput.value = url;
    }

    if (typeof global.qrcode === 'function') {
      const qr = global.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      els.qrContainer.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
      els.qrModalContainer.innerHTML = qr.createSvgTag({ cellSize: 9, margin: 2, scalable: true });
    }
  }

  function getActiveQuestion() {
    if (!state.session || !state.questions.length) return null;
    return (
      state.questions.find((q) => q.id === state.session.active_question_id) ||
      state.questions[0]
    );
  }

  function getActiveSectionId() {
    const q = getActiveQuestion();
    if (state.selectedSectionId && state.sections.some((s) => s.id === state.selectedSectionId)) {
      return state.selectedSectionId;
    }
    if (q && q.section_id && state.sections.some((s) => s.id === q.section_id)) {
      return q.section_id;
    }
    return state.sections[0]?.id || null;
  }

  function getQuestionsInSection(sectionId) {
    if (!sectionId) return state.questions;
    return state.questions.filter((q) => q.section_id === sectionId);
  }

  function logoutPresenter() {
    state.pin = '';
    state.isUnlocked = false;
    try {
      global.sessionStorage.removeItem(PIN_STORAGE_KEY);
    } catch {
      // ignore
    }
    closeModal('modal-settings');
    closeModal('modal-question-editor');
    closeModal('modal-section-editor');
    closeModal('modal-qr-surprise');
    setSectionsMenuOpen(false);
    updateUnlockUI();
    renderAll();
    showToast('Sesión cerrada');
  }

  function updateUnlockUI() {
    document.querySelectorAll('.presenter-only').forEach((el) => {
      el.disabled = !state.isUnlocked;
    });
    els.btnLogoutPresenter.classList.toggle('hidden', !state.isUnlocked);
    els.sectionsAdminControls.classList.toggle('hidden', !state.isUnlocked);
    els.btnOrderPrev.classList.toggle('hidden', !state.isUnlocked);
    els.btnOrderNext.classList.toggle('hidden', !state.isUnlocked);

    els.btnOpenPin.textContent = state.isUnlocked ? 'Ajustes' : '🔒 Controles';
    els.btnOpenPin.classList.toggle('btn-success', state.isUnlocked);
    els.btnOpenPin.classList.toggle('btn-outline', !state.isUnlocked);
  }

  function renderHeaderStats() {
    const activeQ = getActiveQuestion();
    const activeVotesCount = activeQ
      ? state.votes.filter((v) => v.question_id === activeQ.id).length
      : 0;
    const visibleNotesCount = state.notes.filter((n) => !n.is_hidden).length;

    if (state.onlineCount !== state.lastOnlineCount) {
      triggerBump(els.badgeDeviceCount);
      state.lastOnlineCount = state.onlineCount;
    }
    if (activeVotesCount !== state.lastVoteCount) {
      triggerBump(els.tabBadgeVotes);
      state.lastVoteCount = activeVotesCount;
    }

    els.headerDeviceCount.textContent = String(state.onlineCount);
    els.tabBadgeVotes.textContent = String(activeVotesCount);
    els.tabBadgeNotes.textContent = String(visibleNotesCount);
    els.surpriseCountLabel.textContent = String(state.telemetry.length);
  }

  function renderSectionsAndVoting() {
    const activeSectionId = getActiveSectionId();
    state.selectedSectionId = activeSectionId;

    const activeSecObj = state.sections.find((s) => s.id === activeSectionId);
    els.activeSectionLabel.textContent = activeSecObj ? activeSecObj.title : 'Secciones';

    els.sectionsList.innerHTML = state.sections
      .map((sec) => {
        const count = getQuestionsInSection(sec.id).length;
        return `
          <button
            type="button"
            class="section-pill ${sec.id === activeSectionId ? 'active' : ''}"
            data-select-section="${sec.id}"
          >${escapeHtml(sec.title)} (${count})</button>
        `;
      })
      .join('');

    const secIndex = state.sections.findIndex((s) => s.id === activeSectionId);
    if (state.isUnlocked) {
      els.btnMoveSecPrev.disabled = secIndex <= 0;
      els.btnMoveSecNext.disabled = secIndex < 0 || secIndex >= state.sections.length - 1;
      els.btnRenameSection.disabled = !activeSectionId;
    }

    const q = getActiveQuestion();
    const sectionQuestions = getQuestionsInSection(activeSectionId);

    if (sectionQuestions.length === 0) {
      els.questionStepper.innerHTML = '<span style="font-size: 0.84rem; color: var(--uatf-muted);">Sección vacía</span>';
    } else {
      els.questionStepper.innerHTML = sectionQuestions
        .map((item, idx) => `
          <button
            type="button"
            class="q-step-pill ${q && item.id === q.id ? 'active' : ''}"
            data-jump-q="${item.id}"
            ${state.isUnlocked ? '' : 'disabled'}
          >P${idx + 1}</button>
        `)
        .join('');
    }

    const qIdxInSec = q ? sectionQuestions.findIndex((item) => item.id === q.id) : -1;
    if (state.isUnlocked) {
      els.btnPrevQ.disabled = qIdxInSec <= 0;
      els.btnNextQ.disabled = qIdxInSec < 0 || qIdxInSec >= sectionQuestions.length - 1;
      els.btnOrderPrev.disabled = qIdxInSec <= 0;
      els.btnOrderNext.disabled = qIdxInSec < 0 || qIdxInSec >= sectionQuestions.length - 1;
      els.btnEditQ.disabled = !q;
    }

    if (!q) return;

    const qVotes = state.votes.filter((v) => v.question_id === q.id);
    const total = qVotes.length;
    const showAnswer = Boolean(state.session?.show_vote_results);

    els.qCategory.textContent = q.category;
    els.qPrompt.textContent = q.prompt;
    els.liveVotesPill.textContent = `${total} ${total === 1 ? 'voto' : 'votos'}`;

    const hasImg = Boolean(q.image_url);
    els.questionShowcase.classList.toggle('has-image', hasImg);

    if (hasImg) {
      els.qImageWrap.classList.remove('hidden');
      els.qImage.src = q.image_url;
    } else {
      els.qImageWrap.classList.add('hidden');
      els.qImage.removeAttribute('src');
    }

    els.btnToggleVoteResults.textContent = showAnswer ? 'Ocultar' : 'Revelar';
    els.btnToggleVoteResults.classList.toggle('btn-success', showAnswer);
    els.btnToggleVoteResults.classList.toggle('btn-primary', !showAnswer);

    const options = Array.isArray(q.options) ? q.options : [];
    const counts = options.map((_, idx) => qVotes.filter((v) => v.option_index === idx).length);
    const maxCount = Math.max(0, ...counts);

    els.voteBars.innerHTML = options
      .map((opt, idx) => {
        const count = counts[idx] || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const isCorrect = showAnswer && q.correct_index === idx;
        const isLeading = total > 0 && count === maxCount && !isCorrect;

        const classes = ['vote-option-presenter'];
        if (isCorrect) classes.push('is-correct');
        else if (isLeading) classes.push('is-leading');

        return `
          <div class="${classes.join(' ')}">
            <div class="vote-option-row">
              <div style="display: flex; align-items: center; gap: 11px;">
                <span class="option-letter">${LETTERS[idx] || idx + 1}</span>
                <span>${escapeHtml(opt)} ${isCorrect ? '✓' : ''}</span>
              </div>
              <span class="vote-pct">${pct}% <small style="font-weight: 600; color: var(--uatf-muted);">(${count})</small></span>
            </div>
            <div class="vote-bar-track">
              <div class="vote-bar-fill ${isCorrect ? 'is-correct' : ''}" style="width: ${pct}%;"></div>
            </div>
          </div>
        `;
      })
      .join('');

    if (showAnswer && q.explanation) {
      els.qExplanation.classList.remove('hidden');
      els.qExplanation.innerHTML = `<strong>Análisis:</strong> ${escapeHtml(q.explanation)}`;
    } else {
      els.qExplanation.classList.add('hidden');
    }
  }

  function renderNotesSection() {
    const visibleNotes = state.notes.filter((n) => !n.is_hidden);
    els.notesEmpty.classList.toggle('hidden', visibleNotes.length > 0);
    els.notesGrid.classList.toggle('hidden', visibleNotes.length === 0);

    els.notesGrid.innerHTML = visibleNotes
      .map((n) => {
        const reactionsForNote = state.noteReactions.filter((r) => r.note_id === n.id);
        const counts = {};
        REACTION_EMOJIS.forEach((em) => {
          const c = reactionsForNote.filter((r) => r.emoji === em).length;
          if (c > 0) counts[em] = c;
        });

        const reactionPills = Object.entries(counts)
          .map(([em, c]) => `<span class="wa-react-pill-readonly">${em} ${c}</span>`)
          .join('');

        const controlsHtml = state.isUnlocked
          ? `
            <div style="display: flex; gap: 6px;">
              <button type="button" class="btn btn-ghost-crimson btn-sm" data-highlight-note="${n.id}">
                Destacar
              </button>
              <button type="button" class="btn btn-outline btn-sm" data-hide-note="${n.id}">
                Ocultar
              </button>
            </div>
          `
          : '';

        const senderColor = getSenderColor(n.author_alias);

        return `
          <div class="wa-bubble-row">
            <article class="wa-bubble ${n.is_highlighted ? 'is-highlighted' : ''}">
              <div class="wa-bubble-header">
                <span class="wa-sender" style="color: ${senderColor};">${escapeHtml(n.author_alias)}</span>
                ${controlsHtml}
              </div>
              <p class="wa-text">${escapeHtml(n.message)}</p>
              <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; margin-top: 6px; flex-wrap: wrap;">
                <div class="wa-reactions-bar" style="margin-top: 0;">${reactionPills}</div>
                <div class="wa-meta-row" style="margin-top: 0; margin-left: auto;">
                  <span>${new Date(n.created_at).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</span>
                  <span class="wa-checks">✓✓</span>
                </div>
              </div>
            </article>
          </div>
        `;
      })
      .join('');

    requestAnimationFrame(() => {
      els.notesGrid.scrollTop = els.notesGrid.scrollHeight;
    });

    const highlighted = visibleNotes.find((n) => n.is_highlighted);
    if (highlighted) {
      document.getElementById('highlight-note-author').textContent = highlighted.author_alias;
      document.getElementById('highlight-note-text').textContent = highlighted.message;
      openModal('modal-highlight-note');
    } else {
      closeModal('modal-highlight-note');
    }
  }

  function buildDistributionCard(title, itemsMap) {
    const entries = Object.entries(itemsMap).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((acc, [, v]) => acc + v, 0);
    if (total === 0) {
      return `
        <div class="uatf-subcard">
          <div class="uatf-label-upper" style="margin-bottom: 8px;">${escapeHtml(title)}</div>
          <div style="font-size: 0.85rem; color: var(--uatf-muted);">Sin datos aún</div>
        </div>
      `;
    }

    const rows = entries.slice(0, 5).map(([label, count]) => {
      const pct = Math.round((count / total) * 100);
      return `
        <div style="margin-bottom: 9px;">
          <div style="display: flex; justify-content: space-between; gap: 8px; font-size: 0.81rem; font-weight: 700;">
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(label)}</span>
            <span style="color: var(--uatf-crimson); white-space: nowrap;">${pct}% (${count})</span>
          </div>
          <div class="vote-bar-track" style="height: 8px; margin-top: 4px;">
            <div class="vote-bar-fill" style="width: ${pct}%;"></div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="uatf-subcard">
        <div class="uatf-label-upper" style="margin-bottom: 10px;">${escapeHtml(title)}</div>
        ${rows}
      </div>
    `;
  }

  function renderQrSurpriseModal() {
    const totalDevices = state.telemetry.length;
    const uniqueCanvas = new Set(state.telemetry.map((t) => t.canvas_hash).filter(Boolean)).size;
    const uniqueGpus = new Set(state.telemetry.map((t) => t.gpu_renderer).filter((g) => g && g !== 'No expuesto')).size;
    const batteryExposed = state.telemetry.filter((t) => t.battery_info && t.battery_info !== 'No expuesto').length;

    els.telemetryKpis.innerHTML = `
      <div class="telemetry-kpi-box">
        <div class="num">${totalDevices}</div>
        <div class="lbl">Dispositivos guardados</div>
      </div>
      <div class="telemetry-kpi-box">
        <div class="num">${uniqueCanvas}</div>
        <div class="lbl">Firmas Canvas únicas</div>
      </div>
      <div class="telemetry-kpi-box">
        <div class="num">${uniqueGpus}</div>
        <div class="lbl">GPUs / Chips detectados</div>
      </div>
      <div class="telemetry-kpi-box">
        <div class="num">${batteryExposed}</div>
        <div class="lbl">Con estado de batería</div>
      </div>
    `;

    const countBy = (fn) => {
      const map = {};
      state.telemetry.forEach((t) => {
        const key = fn(t) || 'No expuesto';
        map[key] = (map[key] || 0) + 1;
      });
      return map;
    };

    els.telemetryChartsGrid.innerHTML = [
      buildDistributionCard('Sistemas Operativos', countBy((t) => t.os_name)),
      buildDistributionCard('GPU / Tarjeta Gráfica', countBy((t) => t.gpu_renderer)),
      buildDistributionCard('Navegadores / WebViews', countBy((t) => t.browser_name)),
      buildDistributionCard('Red y Zona Horaria', countBy((t) => `${t.connection_detail !== 'No expuesto' ? t.connection_detail : t.network_type} • ${t.timezone}`))
    ].join('');

    els.telemetryTableBody.innerHTML = state.telemetry
      .slice(0, 40)
      .map(
        (t) => `
        <tr>
          <td>
            <div class="mono" style="font-weight: 700; color: var(--uatf-crimson);">#${escapeHtml(t.device_hash.slice(0, 8))}</div>
            <div class="mono" style="font-size: 0.72rem; color: var(--uatf-muted);">${escapeHtml(t.canvas_hash || 'n/d')}</div>
          </td>
          <td>
            <div><strong>${escapeHtml(t.device_type)}</strong> • ${escapeHtml(t.os_name)}</div>
            <div style="font-size: 0.75rem; color: var(--uatf-muted);">${escapeHtml(t.browser_name)}</div>
          </td>
          <td>
            <div style="font-weight: 700;">${escapeHtml(t.gpu_renderer || 'No expuesto')}</div>
            <div style="font-size: 0.74rem; color: var(--uatf-muted);">${escapeHtml(t.hardware_signals || '')}</div>
          </td>
          <td class="mono">${escapeHtml(t.screen_res)} (${escapeHtml(t.pixel_ratio)})</td>
          <td>
            <div>${escapeHtml(t.battery_info || 'No expuesto')}</div>
            <div style="font-size: 0.74rem; color: var(--uatf-muted);">${escapeHtml(t.connection_detail !== 'No expuesto' ? t.connection_detail : t.network_type)}</div>
          </td>
          <td>
            <div>${escapeHtml(t.timezone)}</div>
            <div style="font-size: 0.74rem; color: var(--uatf-muted);">${escapeHtml(t.language)} • ${escapeHtml(t.color_scheme)}</div>
          </td>
        </tr>
      `
      )
      .join('');
  }

  function renderAll() {
    renderHeaderStats();
    renderSectionsAndVoting();
    renderNotesSection();
  }

  function renderOptionEditorRows(options, correctIdx) {
    els.qeOptionsList.innerHTML = options
      .map(
        (optText, idx) => `
        <div class="opt-edit-row">
          <input
            type="radio"
            name="qe-correct-radio"
            value="${idx}"
            ${correctIdx === idx ? 'checked' : ''}
            ${els.qeNoCorrect.checked ? 'disabled' : ''}
          />
          <input
            type="text"
            class="input qe-option-input"
            value="${escapeHtml(optText)}"
            placeholder="Opción ${idx + 1}"
            required
          />
          <button
            type="button"
            class="btn btn-outline btn-sm qe-remove-opt"
            data-opt-idx="${idx}"
            ${options.length <= 2 ? 'disabled' : ''}
          >✕</button>
        </div>
      `
      )
      .join('');
  }

  function readEditorOptions() {
    return Array.from(els.qeOptionsList.querySelectorAll('.qe-option-input')).map((i) => i.value);
  }

  function updateEditorImagePreview(url) {
    state.editorImageUrl = url || '';
    if (state.editorImageUrl) {
      els.qeImagePreview.src = state.editorImageUrl;
      els.qeImagePreviewWrap.classList.remove('hidden');
      els.qeImageRemove.classList.remove('hidden');
    } else {
      els.qeImagePreview.removeAttribute('src');
      els.qeImagePreviewWrap.classList.add('hidden');
      els.qeImageRemove.classList.add('hidden');
    }
  }

  function openQuestionEditor(mode) {
    if (!state.isUnlocked) {
      openModal('modal-pin');
      return;
    }

    els.qeSection.innerHTML = state.sections
      .map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`)
      .join('');

    els.qeImageFile.value = '';
    els.qeUploadStatus.textContent = '';

    state.editorMode = mode;
    if (mode === 'update') {
      const q = getActiveQuestion();
      if (!q) return;
      state.editingQuestionId = q.id;
      els.qeBadge.textContent = 'EDITAR PREGUNTA';
      els.qeTitle.textContent = 'Editar Pregunta';
      els.qeSection.value = q.section_id || getActiveSectionId() || '';
      els.qeCategory.value = q.category || '';
      els.qePrompt.value = q.prompt || '';
      els.qeExplanation.value = q.explanation || '';
      updateEditorImagePreview(q.image_url || '');
      const opts = Array.isArray(q.options) && q.options.length >= 2 ? q.options : ['', ''];
      const noCorrect = q.correct_index === null || q.correct_index === undefined;
      els.qeNoCorrect.checked = noCorrect;
      renderOptionEditorRows(opts, noCorrect ? 0 : q.correct_index);
    } else {
      state.editingQuestionId = null;
      els.qeBadge.textContent = 'NUEVA PREGUNTA';
      els.qeTitle.textContent = 'Nueva Pregunta';
      els.qeSection.value = getActiveSectionId() || '';
      els.qeCategory.value = 'Pregunta en Vivo';
      els.qePrompt.value = '';
      els.qeExplanation.value = '';
      updateEditorImagePreview('');
      els.qeNoCorrect.checked = true;
      renderOptionEditorRows(['Opción A', 'Opción B', 'Opción C'], 0);
    }

    openModal('modal-question-editor');
  }

  function openSectionEditor(mode) {
    if (!state.isUnlocked) {
      openModal('modal-pin');
      return;
    }
    state.sectionEditorMode = mode;
    if (mode === 'rename') {
      const sec = state.sections.find((s) => s.id === getActiveSectionId());
      if (!sec) return;
      state.editingSectionId = sec.id;
      els.seBadge.textContent = 'RENOMBRAR SECCIÓN';
      els.seTitle.textContent = 'Renombrar Sección';
      els.seNameInput.value = sec.title;
    } else {
      state.editingSectionId = null;
      els.seBadge.textContent = 'NUEVA SECCIÓN';
      els.seTitle.textContent = 'Crear Sección';
      els.seNameInput.value = `Sección ${state.sections.length + 1} • `;
    }
    openModal('modal-section-editor');
    setTimeout(() => els.seNameInput.focus(), 60);
  }

  async function runPresenterAction(action, payload = {}) {
    if (!state.isUnlocked) {
      openModal('modal-pin');
      return null;
    }
    const res = await callPresenterAction(state.pin, action, payload);
    if (!res.ok) {
      showToast('⚠️ ' + (res.error || 'Error'));
      if (String(res.error || '').toLowerCase().includes('pin')) {
        logoutPresenter();
        openModal('modal-pin');
      }
      return null;
    }
    return res;
  }

  function subscribeRealtime() {
    const sid = state.session.id;

    const roomChannel = client.channel(`room-${sid}`);
    const syncPresenceCount = () => {
      const pState = roomChannel.presenceState();
      const participantKeys = new Set();
      Object.entries(pState).forEach(([key, entries]) => {
        if (Array.isArray(entries) && entries.some((e) => e.role === 'participant')) {
          participantKeys.add(key);
        }
      });
      state.onlineCount = participantKeys.size;
      renderHeaderStats();
    };

    roomChannel
      .on('presence', { event: 'sync' }, syncPresenceCount)
      .on('presence', { event: 'join' }, syncPresenceCount)
      .on('presence', { event: 'leave' }, syncPresenceCount)
      .subscribe();

    client
      .channel(`presenter-${sid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `id=eq.${sid}` },
        (payload) => {
          if (payload.new) {
            state.session = payload.new;
            const activeQ = getActiveQuestion();
            if (activeQ && activeQ.section_id) {
              state.selectedSectionId = activeQ.section_id;
            }
            if (payload.new.active_stage && payload.new.active_stage !== state.activeStage) {
              switchStage(payload.new.active_stage, false);
            }
            renderAll();
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'question_sections', filter: `session_id=eq.${sid}` },
        async () => {
          const bundle = await fetchInitialSessionBundle();
          state.sections = bundle.sections;
          state.questions = bundle.questions;
          renderAll();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'questions', filter: `session_id=eq.${sid}` },
        async () => {
          const bundle = await fetchInitialSessionBundle();
          state.questions = bundle.questions;
          renderAll();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'votes', filter: `session_id=eq.${sid}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            if (!state.votes.some((v) => v.id === payload.new.id)) {
              state.votes.push(payload.new);
            }
          } else if (payload.eventType === 'DELETE') {
            if (payload.old?.id) {
              state.votes = state.votes.filter((v) => v.id !== payload.old.id);
            } else {
              state.votes = [];
            }
          }
          renderAll();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notes', filter: `session_id=eq.${sid}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            if (!state.notes.some((n) => n.id === payload.new.id)) {
              state.notes.push(payload.new);
            }
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            state.notes = state.notes.map((n) => (n.id === payload.new.id ? payload.new : n));
          } else if (payload.eventType === 'DELETE') {
            if (payload.old?.id) {
              state.notes = state.notes.filter((n) => n.id !== payload.old.id);
            } else {
              state.notes = [];
            }
          }
          renderAll();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'note_reactions' },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            if (!state.noteReactions.some((r) => r.id === payload.new.id)) {
              state.noteReactions.push(payload.new);
              renderNotesSection();
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'device_telemetry', filter: `session_id=eq.${sid}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            if (!state.telemetry.some((t) => t.id === payload.new.id)) {
              state.telemetry.unshift(payload.new);
            }
          } else if (payload.eventType === 'DELETE') {
            if (payload.old?.id) {
              state.telemetry = state.telemetry.filter((t) => t.id !== payload.old.id);
            } else {
              state.telemetry = [];
            }
          }
          renderHeaderStats();
          if (document.getElementById('modal-qr-surprise').classList.contains('open')) {
            renderQrSurpriseModal();
          }
        }
      )
      .subscribe();
  }

  function bindEvents() {
    els.btnFullscreenApp.addEventListener('click', toggleFullscreenApp);
    document.addEventListener('fullscreenchange', updateFullscreenButton);

    els.btnOpenInfoDrawer.addEventListener('click', () => setDrawerOpen(!state.drawerOpen));
    els.btnCloseInfoDrawer.addEventListener('click', () => setDrawerOpen(false));

    els.btnToggleSections.addEventListener('click', (e) => {
      e.stopPropagation();
      setSectionsMenuOpen(!state.sectionsMenuOpen);
    });

    document.addEventListener('click', (e) => {
      if (state.sectionsMenuOpen && !els.sectionsDropdownWrap.contains(e.target)) {
        setSectionsMenuOpen(false);
      }
    });

    document.querySelectorAll('.stage-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchStage(btn.dataset.stage, true));
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg && bg.id !== 'modal-highlight-note') {
          bg.classList.remove('open');
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setSectionsMenuOpen(false);
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
      }
    });

    els.btnOpenPin.addEventListener('click', () => {
      if (state.isUnlocked) {
        openModal('modal-settings');
      } else {
        els.pinError.classList.add('hidden');
        openModal('modal-pin');
        setTimeout(() => els.pinInput.focus(), 60);
      }
    });

    els.btnLogoutPresenter.addEventListener('click', logoutPresenter);
    els.btnLogoutModal.addEventListener('click', logoutPresenter);

    els.pinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = els.pinInput.value.trim();
      const res = await callPresenterAction(pin, 'verify_pin');
      if (!res.ok) {
        els.pinError.textContent = res.error || 'PIN incorrecto';
        els.pinError.classList.remove('hidden');
        return;
      }
      state.pin = pin;
      state.isUnlocked = true;
      try {
        global.sessionStorage.setItem(PIN_STORAGE_KEY, pin);
      } catch {
        // ignore
      }
      els.pinInput.value = '';
      closeModal('modal-pin');
      updateUnlockUI();
      await callPresenterAction(state.pin, 'set_active_stage', { stage: state.activeStage });
      renderAll();
      showToast('Controles desbloqueados');
    });

    els.btnExpandQr.addEventListener('click', () => openModal('modal-qr'));

    els.qImage.addEventListener('click', () => {
      if (!els.qImage.src) return;
      document.getElementById('zoom-image-el').src = els.qImage.src;
      openModal('modal-image-zoom');
    });

    els.btnOpenQrSurprise.addEventListener('click', async () => {
      closeModal('modal-settings');
      const { data: freshTel } = await client
        .from('device_telemetry')
        .select('*')
        .eq('session_id', state.session.id)
        .order('created_at', { ascending: false });
      if (freshTel) state.telemetry = freshTel;
      renderQrSurpriseModal();
      openModal('modal-qr-surprise');
    });

    els.btnSaveQrUrl.addEventListener('click', () => {
      const val = els.customQrUrlInput.value.trim();
      try {
        if (val) global.localStorage.setItem(QR_URL_STORAGE_KEY, val);
        else global.localStorage.removeItem(QR_URL_STORAGE_KEY);
      } catch {
        // ignore
      }
      renderQrCodes();
      showToast('QR actualizado');
    });

    els.btnToggleVoteResults.addEventListener('click', async () => {
      const next = !state.session?.show_vote_results;
      const res = await runPresenterAction('toggle_vote_results', { value: next });
      if (res) {
        state.session.show_vote_results = res.show_vote_results;
        renderSectionsAndVoting();
      }
    });

    els.sectionsList.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-select-section]');
      if (!btn) return;
      const secId = btn.dataset.selectSection;
      state.selectedSectionId = secId;
      setSectionsMenuOpen(false);
      const secQuestions = getQuestionsInSection(secId);
      if (state.isUnlocked && secQuestions.length > 0) {
        const res = await runPresenterAction('set_active_question', {
          questionId: secQuestions[0].id,
          resetReveal: true
        });
        if (res) {
          state.session.active_question_id = secQuestions[0].id;
          state.session.show_vote_results = false;
        }
      }
      renderSectionsAndVoting();
      renderHeaderStats();
    });

    els.btnNewSection.addEventListener('click', () => {
      setSectionsMenuOpen(false);
      openSectionEditor('create');
    });
    els.btnRenameSection.addEventListener('click', () => {
      setSectionsMenuOpen(false);
      openSectionEditor('rename');
    });

    els.btnMoveSecPrev.addEventListener('click', async () => {
      const secId = getActiveSectionId();
      if (!secId) return;
      const res = await callManageSections(state.pin, 'move', { sectionId: secId, direction: 'prev' });
      if (res.ok) {
        const bundle = await fetchInitialSessionBundle();
        state.sections = bundle.sections;
        renderSectionsAndVoting();
      }
    });

    els.btnMoveSecNext.addEventListener('click', async () => {
      const secId = getActiveSectionId();
      if (!secId) return;
      const res = await callManageSections(state.pin, 'move', { sectionId: secId, direction: 'next' });
      if (res.ok) {
        const bundle = await fetchInitialSessionBundle();
        state.sections = bundle.sections;
        renderSectionsAndVoting();
      }
    });

    els.seForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.isUnlocked) return;
      const title = els.seNameInput.value.trim();
      const res = await callManageSections(state.pin, state.sectionEditorMode, {
        sectionId: state.editingSectionId,
        title
      });
      if (!res.ok) {
        showToast('⚠️ ' + (res.error || 'Error'));
        return;
      }
      closeModal('modal-section-editor');
      const bundle = await fetchInitialSessionBundle();
      state.sections = bundle.sections;
      if (res.section_id) state.selectedSectionId = res.section_id;
      renderSectionsAndVoting();
      showToast('Sección guardada');
    });

    els.questionStepper.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-jump-q]');
      if (!btn || btn.disabled) return;
      const qid = btn.dataset.jumpQ;
      const res = await runPresenterAction('set_active_question', { questionId: qid, resetReveal: true });
      if (res) {
        state.session.active_question_id = qid;
        state.session.show_vote_results = false;
        els.questionStageBody.classList.remove('anim-question');
        void els.questionStageBody.offsetWidth;
        els.questionStageBody.classList.add('anim-question');
        renderAll();
      }
    });

    els.btnPrevQ.addEventListener('click', async () => {
      const list = getQuestionsInSection(getActiveSectionId());
      const q = getActiveQuestion();
      const idx = list.findIndex((i) => i.id === q?.id);
      if (idx > 0) {
        const target = list[idx - 1];
        const res = await runPresenterAction('set_active_question', { questionId: target.id, resetReveal: true });
        if (res) {
          state.session.active_question_id = target.id;
          state.session.show_vote_results = false;
          renderAll();
        }
      }
    });

    els.btnNextQ.addEventListener('click', async () => {
      const list = getQuestionsInSection(getActiveSectionId());
      const q = getActiveQuestion();
      const idx = list.findIndex((i) => i.id === q?.id);
      if (idx >= 0 && idx < list.length - 1) {
        const target = list[idx + 1];
        const res = await runPresenterAction('set_active_question', { questionId: target.id, resetReveal: true });
        if (res) {
          state.session.active_question_id = target.id;
          state.session.show_vote_results = false;
          renderAll();
        }
      }
    });

    els.btnOrderPrev.addEventListener('click', async () => {
      const q = getActiveQuestion();
      if (!q) return;
      const res = await callManageQuestion(state.pin, 'move', { questionId: q.id, direction: 'prev' });
      if (res.ok) {
        const bundle = await fetchInitialSessionBundle();
        state.questions = bundle.questions;
        renderSectionsAndVoting();
        showToast('Orden actualizado');
      }
    });

    els.btnOrderNext.addEventListener('click', async () => {
      const q = getActiveQuestion();
      if (!q) return;
      const res = await callManageQuestion(state.pin, 'move', { questionId: q.id, direction: 'next' });
      if (res.ok) {
        const bundle = await fetchInitialSessionBundle();
        state.questions = bundle.questions;
        renderSectionsAndVoting();
        showToast('Orden actualizado');
      }
    });

    els.btnEditQ.addEventListener('click', () => openQuestionEditor('update'));
    els.btnNewQ.addEventListener('click', () => openQuestionEditor('create'));

    els.qeImageFile.addEventListener('change', async () => {
      const file = els.qeImageFile.files?.[0];
      if (!file) return;
      els.qeUploadStatus.textContent = 'Subiendo...';
      els.qeSaveBtn.disabled = true;
      try {
        const url = await uploadQuestionImage(file);
        updateEditorImagePreview(url);
        els.qeUploadStatus.textContent = 'Lista';
      } catch (err) {
        els.qeUploadStatus.textContent = 'Error';
        showToast('⚠️ ' + (err.message || 'No se pudo subir'));
      } finally {
        els.qeSaveBtn.disabled = false;
      }
    });

    els.qeImageRemove.addEventListener('click', () => {
      els.qeImageFile.value = '';
      els.qeUploadStatus.textContent = '';
      updateEditorImagePreview('');
    });

    els.qeNoCorrect.addEventListener('change', () => {
      const checkedRadio = els.qeOptionsList.querySelector('input[name="qe-correct-radio"]:checked');
      const idx = checkedRadio ? Number(checkedRadio.value) : 0;
      renderOptionEditorRows(readEditorOptions(), idx);
    });

    els.qeAddOption.addEventListener('click', () => {
      const opts = readEditorOptions();
      if (opts.length >= 6) {
        showToast('Máximo 6 opciones');
        return;
      }
      const checkedRadio = els.qeOptionsList.querySelector('input[name="qe-correct-radio"]:checked');
      const idx = checkedRadio ? Number(checkedRadio.value) : 0;
      opts.push('');
      renderOptionEditorRows(opts, idx);
    });

    els.qeOptionsList.addEventListener('click', (e) => {
      const rem = e.target.closest('.qe-remove-opt');
      if (!rem || rem.disabled) return;
      const removeIdx = Number(rem.dataset.optIdx);
      const opts = readEditorOptions().filter((_, i) => i !== removeIdx);
      renderOptionEditorRows(opts, 0);
    });

    els.qeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.isUnlocked) return;

      const options = readEditorOptions().map((s) => s.trim()).filter(Boolean);
      if (options.length < 2) {
        showToast('Agrega al menos 2 opciones válidas');
        return;
      }

      const checkedRadio = els.qeOptionsList.querySelector('input[name="qe-correct-radio"]:checked');
      const correctIndex = els.qeNoCorrect.checked ? null : (checkedRadio ? Number(checkedRadio.value) : 0);

      const targetSectionId = els.qeSection.value || getActiveSectionId();
      const res = await callManageQuestion(state.pin, state.editorMode, {
        questionId: state.editingQuestionId,
        sectionId: targetSectionId,
        category: els.qeCategory.value.trim(),
        prompt: els.qePrompt.value.trim(),
        options,
        correctIndex,
        explanation: els.qeExplanation.value.trim(),
        imageUrl: state.editorImageUrl
      });

      if (!res.ok) {
        showToast('⚠️ ' + (res.error || 'No se pudo guardar'));
        return;
      }

      closeModal('modal-question-editor');
      const bundle = await fetchInitialSessionBundle();
      state.session = bundle.session;
      state.sections = bundle.sections;
      state.questions = bundle.questions;
      state.selectedSectionId = targetSectionId;
      renderAll();
      showToast(state.editorMode === 'update' ? 'Pregunta actualizada' : 'Pregunta creada');
    });

    els.notesGrid.addEventListener('click', async (e) => {
      const hlBtn = e.target.closest('button[data-highlight-note]');
      if (hlBtn) {
        await runPresenterAction('highlight_note', { noteId: hlBtn.dataset.highlightNote, value: true });
        return;
      }
      const hideBtn = e.target.closest('button[data-hide-note]');
      if (hideBtn) {
        const res = await runPresenterAction('hide_note', { noteId: hideBtn.dataset.hideNote, value: true });
        if (res) {
          state.notes = state.notes.map((n) =>
            n.id === hideBtn.dataset.hideNote ? { ...n, is_hidden: true, is_highlighted: false } : n
          );
          renderAll();
        }
      }
    });

    document.getElementById('btn-close-highlight').addEventListener('click', async () => {
      if (state.isUnlocked) {
        const highlighted = state.notes.find((n) => n.is_highlighted);
        if (highlighted) {
          await runPresenterAction('highlight_note', { noteId: highlighted.id, value: false });
        }
      }
      closeModal('modal-highlight-note');
    });

    document.querySelectorAll('[data-reset-scope]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const scope = btn.dataset.resetScope;
        const res = await runPresenterAction('reset_session', { scope });
        if (res) {
          const bundle = await fetchInitialSessionBundle();
          state.session = bundle.session;
          state.votes = bundle.votes;
          state.notes = bundle.notes;
          state.noteReactions = bundle.noteReactions;
          state.telemetry = bundle.telemetry;
          renderAll();
          showToast('Datos limpiados');
        }
      });
    });

    els.changePinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPin = document.getElementById('new-pin-input').value.trim();
      const res = await runPresenterAction('change_pin', { newPin });
      if (res) {
        state.pin = newPin;
        try {
          global.sessionStorage.setItem(PIN_STORAGE_KEY, newPin);
        } catch {
          // ignore
        }
        document.getElementById('new-pin-input').value = '';
        showToast('PIN actualizado');
      }
    });
  }

  async function init() {
    renderQrCodes();
    bindEvents();
    updateFullscreenButton();

    try {
      const savedPin = global.sessionStorage.getItem(PIN_STORAGE_KEY);
      if (savedPin) {
        const check = await callPresenterAction(savedPin, 'verify_pin');
        if (check.ok) {
          state.pin = savedPin;
          state.isUnlocked = true;
        }
      }
    } catch {
      // ignore
    }

    updateUnlockUI();

    try {
      const bundle = await fetchInitialSessionBundle();
      state.session = bundle.session;
      state.sections = bundle.sections;
      state.questions = bundle.questions;
      state.votes = bundle.votes;
      state.notes = bundle.notes;
      state.noteReactions = bundle.noteReactions;
      state.telemetry = bundle.telemetry;

      const activeQ = getActiveQuestion();
      state.selectedSectionId = activeQ?.section_id || state.sections[0]?.id || null;
      await switchStage(state.session.active_stage || 'votes', false);

      renderAll();
      subscribeRealtime();
    } catch (err) {
      els.qPrompt.textContent = 'Error de conexión: ' + (err.message || err);
    }
  }

  init();
})(window);
