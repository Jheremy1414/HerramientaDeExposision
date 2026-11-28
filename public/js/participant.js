(function (global) {
  'use strict';

  const { client, REACTION_EMOJIS, escapeHtml, fetchInitialSessionBundle } = global.UATFApp;
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  const SENDER_COLORS = ['#8C1022', '#0E6633', '#1D4ED8', '#B45309', '#0F766E', '#6D28D9'];

  const state = {
    session: null,
    questions: [],
    votes: [],
    notes: [],
    noteReactions: [],
    deviceHash: '',
    submittingVote: false,
    submittingNote: false,
    reactingNoteIds: new Set()
  };

  const els = {
    btnRetractInfo: document.getElementById('btn-retract-info'),
    infoCollapsible: document.getElementById('mobile-info-collapsible'),
    connText: document.getElementById('conn-status-text'),
    panelVote: document.getElementById('panel-vote'),
    panelNotes: document.getElementById('panel-notes'),
    voteCategory: document.getElementById('vote-category'),
    voteCounterBadge: document.getElementById('vote-counter-badge'),
    votePrompt: document.getElementById('vote-prompt'),
    voteImageWrap: document.getElementById('vote-image-wrap'),
    voteImage: document.getElementById('vote-image'),
    modalMobileImage: document.getElementById('modal-mobile-image'),
    mobileZoomImg: document.getElementById('mobile-zoom-img'),
    btnCloseMobileImg: document.getElementById('btn-close-mobile-img'),
    voteOptions: document.getElementById('vote-options-container'),
    voteStatusBanner: document.getElementById('vote-status-banner'),
    voteExplanation: document.getElementById('vote-explanation-box'),
    mobileNotesCount: document.getElementById('mobile-notes-count'),
    waMessagesList: document.getElementById('wa-messages-list'),
    waEmptyMsg: document.getElementById('wa-empty-msg'),
    waEmojiStrip: document.getElementById('wa-emoji-strip'),
    noteForm: document.getElementById('note-form'),
    noteAlias: document.getElementById('note-alias'),
    noteMessage: document.getElementById('note-message'),
    noteSubmitBtn: document.getElementById('note-submit-btn'),
    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2500);
  }

  function getSenderColor(name) {
    let sum = 0;
    const str = String(name || 'Anónimo');
    for (let i = 0; i < str.length; i++) sum += str.charCodeAt(i);
    return SENDER_COLORS[sum % SENDER_COLORS.length];
  }

  function syncStageView() {
    const activeStage = state.session?.active_stage === 'notes' ? 'notes' : 'votes';
    els.panelVote.classList.toggle('hidden', activeStage !== 'votes');
    els.panelNotes.classList.toggle('hidden', activeStage !== 'notes');
    if (activeStage === 'notes') {
      requestAnimationFrame(() => {
        els.waMessagesList.scrollTop = els.waMessagesList.scrollHeight;
      });
    }
  }

  function getActiveQuestion() {
    if (!state.session || !state.questions.length) return null;
    return (
      state.questions.find((q) => q.id === state.session.active_question_id) ||
      state.questions[0]
    );
  }

  function renderVotePanel() {
    const q = getActiveQuestion();
    if (!q) {
      els.voteCategory.textContent = 'PREGUNTA';
      els.votePrompt.textContent = 'Sin pregunta activa.';
      els.voteOptions.innerHTML = '';
      return;
    }

    const qVotes = state.votes.filter((v) => v.question_id === q.id);
    const totalVotes = qVotes.length;
    const myVote = qVotes.find((v) => v.device_hash === state.deviceHash);
    const showResults = Boolean(state.session?.show_vote_results);

    els.voteCategory.textContent = q.category;
    els.votePrompt.textContent = q.prompt;
    els.voteCounterBadge.textContent = `${totalVotes} ${totalVotes === 1 ? 'voto' : 'votos'}`;

    if (q.image_url) {
      els.voteImageWrap.classList.remove('hidden');
      els.voteImage.src = q.image_url;
    } else {
      els.voteImageWrap.classList.add('hidden');
      els.voteImage.removeAttribute('src');
    }

    const options = Array.isArray(q.options) ? q.options : [];
    const counts = options.map((_, idx) => qVotes.filter((v) => v.option_index === idx).length);

    els.voteOptions.innerHTML = options
      .map((optText, idx) => {
        const isSelected = myVote && myVote.option_index === idx;
        const isCorrect = showResults && q.correct_index === idx;
        const count = counts[idx] || 0;
        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

        const classes = ['mobile-vote-option'];
        if (isSelected) classes.push('selected');
        if (isCorrect) classes.push('is-correct');

        return `
          <button
            type="button"
            class="${classes.join(' ')}"
            data-opt-index="${idx}"
            ${myVote || state.submittingVote ? 'disabled' : ''}
          >
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px;">
              <div style="display: flex; align-items: center; gap: 10px;">
                <span class="option-letter">${LETTERS[idx] || idx + 1}</span>
                <span>${escapeHtml(optText)}</span>
              </div>
              ${
                showResults
                  ? `<span style="font-weight: 800; color: ${isCorrect ? 'var(--uatf-green-text)' : 'var(--uatf-crimson)'}; white-space: nowrap;">${pct}%</span>`
                  : isSelected
                    ? `<span style="font-size: 0.78rem; font-weight: 800; color: var(--uatf-crimson); white-space: nowrap;">✓</span>`
                    : ''
              }
            </div>
            ${
              showResults
                ? `<div class="vote-bar-track" style="height: 8px; margin-top: 8px;"><div class="vote-bar-fill ${isCorrect ? 'is-correct' : ''}" style="width: ${pct}%;"></div></div>`
                : ''
            }
          </button>
        `;
      })
      .join('');

    if (myVote && !showResults) {
      els.voteStatusBanner.classList.remove('hidden');
      els.voteStatusBanner.innerHTML = '<strong>✓ Voto registrado</strong>';
    } else {
      els.voteStatusBanner.classList.add('hidden');
    }

    if (showResults && q.explanation) {
      els.voteExplanation.classList.remove('hidden');
      els.voteExplanation.innerHTML = `<strong>Análisis:</strong> ${escapeHtml(q.explanation)}`;
    } else {
      els.voteExplanation.classList.add('hidden');
    }
  }

  function renderNotesPanel() {
    const visibleNotes = state.notes.filter((n) => !n.is_hidden);
    els.mobileNotesCount.textContent = `${visibleNotes.length} ${visibleNotes.length === 1 ? 'mensaje' : 'mensajes'}`;
    els.waEmptyMsg.classList.toggle('hidden', visibleNotes.length > 0);

    const existingBubbles = els.waMessagesList.querySelectorAll('.wa-bubble-row');
    existingBubbles.forEach((el) => el.remove());

    if (visibleNotes.length === 0) return;

    const fragment = document.createDocumentFragment();
    visibleNotes.forEach((n) => {
      const isMine = n.device_hash === state.deviceHash;
      const reactions = state.noteReactions.filter((r) => r.note_id === n.id);
      // Máximo 1 reacción por usuario por mensaje
      const myReaction = reactions.find((r) => r.device_hash === state.deviceHash);
      const isPending = state.reactingNoteIds.has(n.id);

      const row = document.createElement('div');
      row.className = `wa-bubble-row ${isMine ? 'is-mine' : ''}`;

      const reactButtons = REACTION_EMOJIS.map((em) => {
        const count = reactions.filter((r) => r.emoji === em).length;
        const isMyEmoji = myReaction && myReaction.emoji === em;
        return `
          <button
            type="button"
            class="wa-react-btn ${isMyEmoji ? 'reacted' : ''}"
            data-react-note="${n.id}"
            data-react-emoji="${em}"
            ${myReaction || isPending ? 'disabled' : ''}
          >${em}${count > 0 ? ` <span>${count}</span>` : ''}</button>
        `;
      }).join('');

      const senderColor = getSenderColor(n.author_alias);

      row.innerHTML = `
        <div class="wa-bubble">
          <div class="wa-sender" style="color: ${senderColor};">${isMine ? `Tú (${escapeHtml(n.author_alias)})` : escapeHtml(n.author_alias)}</div>
          <p class="wa-text">${escapeHtml(n.message)}</p>
          <div class="wa-meta-row">
            <span>${new Date(n.created_at).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</span>
            ${isMine ? '<span class="wa-checks">✓✓</span>' : ''}
          </div>
          <div class="wa-reactions-bar">${reactButtons}</div>
        </div>
      `;
      fragment.appendChild(row);
    });

    els.waMessagesList.appendChild(fragment);
    els.waMessagesList.scrollTop = els.waMessagesList.scrollHeight;
  }

  async function submitVote(optionIndex) {
    const q = getActiveQuestion();
    if (!q || !state.session || state.submittingVote) return;

    state.submittingVote = true;
    renderVotePanel();

    const { data, error } = await client
      .from('votes')
      .insert({
        session_id: state.session.id,
        question_id: q.id,
        device_hash: state.deviceHash,
        option_index: optionIndex
      })
      .select()
      .single();

    state.submittingVote = false;
    if (error && error.code !== '23505') {
      showToast('Error: ' + error.message);
      renderVotePanel();
      return;
    }

    if (data && !state.votes.some((v) => v.id === data.id)) {
      state.votes.push(data);
    } else if (error?.code === '23505') {
      const { data: freshVotes } = await client
        .from('votes')
        .select('id, question_id, device_hash, option_index, created_at')
        .eq('session_id', state.session.id);
      if (freshVotes) state.votes = freshVotes;
    }

    showToast('Voto registrado');
    renderVotePanel();
  }

  async function submitNote(e) {
    e.preventDefault();
    if (!state.session || state.submittingNote) return;

    const message = els.noteMessage.value.trim();
    const alias = els.noteAlias.value.trim() || 'Anónimo';

    if (message.length < 4) {
      showToast('Escribe al menos 4 caracteres');
      return;
    }

    // Impedir mensajes con solo emojis (requiere al menos 2 letras o números)
    const alnumMatches = message.match(/[A-Za-z0-9áéíóúÁÉÍÓÚüÜñÑ]/g) || [];
    if (alnumMatches.length < 2) {
      showToast('Escribe palabras en tu mensaje, no solo emojis');
      return;
    }

    state.submittingNote = true;
    els.noteSubmitBtn.disabled = true;

    try {
      global.localStorage.setItem('uatf_participant_alias', els.noteAlias.value.trim());
    } catch {
      // ignore
    }

    const { data, error } = await client
      .from('notes')
      .insert({
        session_id: state.session.id,
        device_hash: state.deviceHash,
        author_alias: alias,
        message,
        tactic: 'Otro'
      })
      .select()
      .single();

    state.submittingNote = false;
    els.noteSubmitBtn.disabled = false;

    if (error) {
      showToast('No se pudo enviar: escribe un mensaje con texto');
      return;
    }

    if (data && !state.notes.some((n) => n.id === data.id)) {
      state.notes.push(data);
    }

    els.noteMessage.value = '';
    renderNotesPanel();
  }

  async function reactToNote(noteId, emoji) {
    const already = state.noteReactions.some(
      (r) => r.note_id === noteId && r.device_hash === state.deviceHash
    );
    if (already || state.reactingNoteIds.has(noteId)) return;

    state.reactingNoteIds.add(noteId);
    renderNotesPanel();

    const { data, error } = await client
      .from('note_reactions')
      .insert({
        note_id: noteId,
        device_hash: state.deviceHash,
        emoji
      })
      .select()
      .single();

    state.reactingNoteIds.delete(noteId);

    if (!error && data && !state.noteReactions.some((r) => r.id === data.id)) {
      state.noteReactions.push(data);
    } else if (error?.code === '23505') {
      showToast('Solo puedes poner una reacción por mensaje');
      const { data: freshReacts } = await client
        .from('note_reactions')
        .select('id, note_id, device_hash, emoji');
      if (freshReacts) state.noteReactions = freshReacts;
    }
    renderNotesPanel();
  }

  function subscribeRealtime() {
    const sid = state.session.id;

    const roomChannel = client.channel(`room-${sid}`, {
      config: {
        presence: {
          key: state.deviceHash
        }
      }
    });

    roomChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await roomChannel.track({
          role: 'participant',
          device_hash: state.deviceHash,
          online_at: new Date().toISOString()
        });
      }
    });

    global.addEventListener('beforeunload', () => {
      roomChannel.untrack();
    });

    client
      .channel(`participant-${sid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `id=eq.${sid}` },
        (payload) => {
          if (payload.new) {
            state.session = payload.new;
            syncStageView();
            renderVotePanel();
            renderNotesPanel();
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'questions', filter: `session_id=eq.${sid}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            if (!state.questions.some((q) => q.id === payload.new.id)) {
              state.questions.push(payload.new);
              state.questions.sort((a, b) => a.order_index - b.order_index);
            }
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            state.questions = state.questions.map((q) => (q.id === payload.new.id ? payload.new : q));
          }
          renderVotePanel();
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
          renderVotePanel();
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
          renderNotesPanel();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'note_reactions' },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            if (!state.noteReactions.some((r) => r.id === payload.new.id)) {
              state.noteReactions.push(payload.new);
              renderNotesPanel();
            }
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          els.connText.textContent = 'EN VIVO';
        }
      });
  }

  function bindEvents() {
    els.btnRetractInfo.addEventListener('click', () => {
      const isHidden = els.infoCollapsible.classList.toggle('hidden');
      els.btnRetractInfo.setAttribute('aria-expanded', String(!isHidden));
      els.btnRetractInfo.textContent = isHidden ? '▼ Info UATF' : '▲ Ocultar info';
    });

    els.voteImage.addEventListener('click', () => {
      if (!els.voteImage.src) return;
      els.mobileZoomImg.src = els.voteImage.src;
      els.modalMobileImage.classList.add('open');
    });

    els.btnCloseMobileImg.addEventListener('click', () => {
      els.modalMobileImage.classList.remove('open');
    });

    els.modalMobileImage.addEventListener('click', (e) => {
      if (e.target === els.modalMobileImage) {
        els.modalMobileImage.classList.remove('open');
      }
    });

    els.voteOptions.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-opt-index]');
      if (!btn || btn.disabled) return;
      submitVote(Number(btn.dataset.optIndex));
    });

    els.waEmojiStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-emoji]');
      if (!btn) return;
      els.noteMessage.value = (els.noteMessage.value + ' ' + btn.dataset.emoji).trimStart().slice(0, 280);
      els.noteMessage.focus();
    });

    els.waMessagesList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-react-note]');
      if (!btn || btn.disabled) return;
      reactToNote(btn.dataset.reactNote, btn.dataset.reactEmoji);
    });

    els.noteForm.addEventListener('submit', submitNote);

    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && state.session) {
        try {
          const bundle = await fetchInitialSessionBundle();
          state.session = bundle.session;
          state.questions = bundle.questions;
          state.votes = bundle.votes;
          state.notes = bundle.notes;
          state.noteReactions = bundle.noteReactions;
          syncStageView();
          renderVotePanel();
          renderNotesPanel();
        } catch {
          // ignore
        }
      }
    });
  }

  async function init() {
    bindEvents();

    try {
      const savedAlias = global.localStorage.getItem('uatf_participant_alias');
      if (savedAlias) els.noteAlias.value = savedAlias;
    } catch {
      // ignore
    }

    try {
      const bundle = await fetchInitialSessionBundle();
      state.session = bundle.session;
      state.questions = bundle.questions;
      state.votes = bundle.votes;
      state.notes = bundle.notes;
      state.noteReactions = bundle.noteReactions;

      const telemetry = await global.UATFTelemetry.sendSilentTelemetry(client, state.session.id);
      state.deviceHash = telemetry.device_hash;

      syncStageView();
      renderVotePanel();
      renderNotesPanel();
      subscribeRealtime();
    } catch (err) {
      els.connText.textContent = 'ERROR';
      els.votePrompt.textContent = 'Sin conexión: ' + (err.message || err);
    }
  }

  init();
})(window);
