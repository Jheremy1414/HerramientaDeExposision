(function (global) {
  'use strict';

  const cfg = global.UATF_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseKey) {
    console.error('Falta configuración de Supabase en public/config.js');
    return;
  }

  if (!global.supabase || typeof global.supabase.createClient !== 'function') {
    console.error('No se cargó @supabase/supabase-js');
    return;
  }

  const client = global.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    realtime: {
      params: {
        eventsPerSecond: 10
      }
    }
  });

  const REACTION_EMOJIS = ['👍', '😮', '😂', '🔥', '🎯'];

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function fetchInitialSessionBundle() {
    const { data: session, error: sessionErr } = await client
      .from('sessions')
      .select('*')
      .eq('code', cfg.sessionCode)
      .eq('is_active', true)
      .single();

    if (sessionErr || !session) {
      throw new Error(sessionErr?.message || 'No se encontró la sesión activa');
    }

    const [sectionsRes, questionsRes, votesRes, notesRes, reactionsRes, telemetryRes] = await Promise.all([
      client
        .from('question_sections')
        .select('*')
        .eq('session_id', session.id)
        .order('order_index', { ascending: true }),
      client
        .from('questions')
        .select('*')
        .eq('session_id', session.id)
        .order('order_index', { ascending: true }),
      client
        .from('votes')
        .select('id, question_id, device_hash, option_index, created_at')
        .eq('session_id', session.id),
      client
        .from('notes')
        .select('*')
        .eq('session_id', session.id)
        .order('created_at', { ascending: true }),
      client
        .from('note_reactions')
        .select('id, note_id, device_hash, emoji'),
      client
        .from('device_telemetry')
        .select('*')
        .eq('session_id', session.id)
        .order('created_at', { ascending: false })
    ]);

    return {
      session,
      sections: sectionsRes.data || [],
      questions: questionsRes.data || [],
      votes: votesRes.data || [],
      notes: notesRes.data || [],
      noteReactions: reactionsRes.data || [],
      telemetry: telemetryRes.data || []
    };
  }

  async function callPresenterAction(pin, action, payload = {}) {
    const { data, error } = await client.rpc('presenter_action', {
      p_session_code: cfg.sessionCode,
      p_pin: pin,
      p_action: action,
      p_payload: payload
    });
    if (error) return { ok: false, error: error.message };
    return data || { ok: false, error: 'Respuesta vacía' };
  }

  async function callManageQuestion(pin, mode, payload = {}) {
    const { data, error } = await client.rpc('manage_question', {
      p_session_code: cfg.sessionCode,
      p_pin: pin,
      p_mode: mode,
      p_payload: payload
    });
    if (error) return { ok: false, error: error.message };
    return data || { ok: false, error: 'Respuesta vacía' };
  }

  async function callManageSections(pin, mode, payload = {}) {
    const { data, error } = await client.rpc('manage_sections', {
      p_session_code: cfg.sessionCode,
      p_pin: pin,
      p_mode: mode,
      p_payload: payload
    });
    if (error) return { ok: false, error: error.message };
    return data || { ok: false, error: 'Respuesta vacía' };
  }

  async function compressImageIfNeeded(file) {
    if (!file || !file.type.startsWith('image/')) {
      throw new Error('Selecciona un archivo de imagen válido');
    }
    if (file.type === 'image/gif') {
      return { blob: file, ext: 'gif', contentType: 'image/gif' };
    }
    return new Promise((resolve) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const maxDim = 1400;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve({ blob, ext: 'webp', contentType: 'image/webp' });
            else resolve({ blob: file, ext: 'png', contentType: file.type });
          },
          'image/webp',
          0.88
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve({ blob: file, ext: 'png', contentType: file.type });
      };
      img.src = objUrl;
    });
  }

  async function uploadQuestionImage(file) {
    const { blob, ext, contentType } = await compressImageIfNeeded(file);
    const filename = `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await client.storage
      .from('question-images')
      .upload(filename, blob, { contentType, upsert: false });

    if (error) {
      throw new Error(error.message || 'No se pudo subir la imagen');
    }

    const { data } = client.storage.from('question-images').getPublicUrl(filename);
    return data.publicUrl;
  }

  global.UATFApp = {
    client,
    config: cfg,
    REACTION_EMOJIS,
    escapeHtml,
    fetchInitialSessionBundle,
    callPresenterAction,
    callManageQuestion,
    callManageSections,
    uploadQuestionImage
  };
})(window);
