(function (global) {
  'use strict';

  const STORAGE_HASH_KEY = 'uatf_cyberlab_device_hash_v1';

  function detectOS(ua, platform) {
    const s = (ua || '') + ' ' + (platform || '');
    if (/Android\s*([0-9.]*)/i.test(ua)) {
      const m = ua.match(/Android\s*([0-9]+(?:\.[0-9]+)?)/i);
      return m && m[1] ? `Android ${m[1]}` : 'Android';
    }
    if (/iPhone|iPad|iPod/i.test(ua)) {
      const m = ua.match(/OS\s+([0-9_]+)/i);
      const ver = m && m[1] ? m[1].replace(/_/g, '.') : '';
      return /iPad/i.test(ua) ? `iPadOS ${ver}`.trim() : `iOS ${ver}`.trim();
    }
    if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10/11';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Mac OS X/i.test(s)) return 'macOS';
    if (/Linux/i.test(s)) return 'Linux';
    return 'Otro SO';
  }

  function detectBrowser(ua) {
    if (!ua) return 'Desconocido';
    if (/FBAN|FBAV|Instagram|WhatsApp/i.test(ua)) return 'WebView App (WhatsApp/RRSS)';
    if (/wv\)/i.test(ua) && /Android/i.test(ua)) return 'Android WebView (Lector QR)';
    if (/EdgA|EdgiOS|Edg\//i.test(ua)) return 'Microsoft Edge';
    if (/OPR|Opera/i.test(ua)) return 'Opera';
    if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
    if (/CriOS/i.test(ua)) return 'Chrome (iOS)';
    if (/FxiOS|Firefox/i.test(ua)) return 'Firefox';
    if (/Chrome|Chromium/i.test(ua) && !/Edg/i.test(ua)) return 'Google Chrome';
    if (/Safari/i.test(ua) && !/Chrome|Chromium/i.test(ua)) return 'Apple Safari';
    return 'Navegador Estándar';
  }

  function detectDeviceType(ua) {
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
      return 'Tablet';
    }
    if (/Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
      return 'Móvil';
    }
    if (/Windows|Macintosh|Linux/i.test(ua)) {
      return 'Escritorio';
    }
    return 'Otro';
  }

  function fastHashHex(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  async function sha256Short(text) {
    if (global.crypto && global.crypto.subtle && global.TextEncoder) {
      const data = new TextEncoder().encode(text);
      const hashBuffer = await global.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 24);
    }
    return ('fp_' + fastHashHex(text) + '_' + Date.now().toString(36)).slice(0, 24);
  }

  function getWebGLGpu() {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) return 'WebGL no disponible';
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      let raw = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      raw = String(raw || 'GPU Genérica').replace(/^ANGLE\s*\((.+)\)$/i, '$1').trim();
      return raw.slice(0, 140) || 'GPU Genérica';
    } catch {
      return 'No expuesto';
    }
  }

  function getCanvasFingerprint() {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 48;
      const ctx = canvas.getContext('2d');
      if (!ctx) return 'cv:no-ctx';
      ctx.textBaseline = 'top';
      ctx.font = '15px Arial, sans-serif';
      ctx.fillStyle = '#f60';
      ctx.fillRect(10, 4, 80, 22);
      ctx.fillStyle = '#8C1022';
      ctx.fillText('UATF-Audit-2026', 6, 8);
      ctx.fillStyle = 'rgba(14, 102, 51, 0.7)';
      ctx.arc(190, 24, 14, 0, Math.PI * 2);
      ctx.fill();
      const dataUrl = canvas.toDataURL();
      return ('cv:' + fastHashHex(dataUrl)).slice(0, 32);
    } catch {
      return 'cv:bloqueado';
    }
  }

  async function getBatteryInfo() {
    try {
      if (typeof global.navigator?.getBattery !== 'function') return 'No expuesto';
      const bat = await Promise.race([
        global.navigator.getBattery(),
        new Promise((resolve) => setTimeout(() => resolve(null), 600))
      ]);
      if (!bat || typeof bat.level !== 'number') return 'No expuesto';
      const pct = Math.round(bat.level * 100);
      return `${pct}% • ${bat.charging ? 'Cargando' : 'En batería'}`.slice(0, 48);
    } catch {
      return 'No expuesto';
    }
  }

  async function getOrCreateDeviceHash(passiveTraits) {
    try {
      const existing = global.localStorage.getItem(STORAGE_HASH_KEY);
      if (existing && existing.length >= 10 && existing.length <= 128) {
        return existing;
      }
    } catch {
      // ignore storage errors
    }

    const salt = (global.crypto && typeof global.crypto.randomUUID === 'function')
      ? global.crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);

    const raw = [
      passiveTraits.os_name,
      passiveTraits.browser_name,
      passiveTraits.screen_res,
      passiveTraits.canvas_hash,
      passiveTraits.timezone,
      salt
    ].join('|');

    const hash = await sha256Short(raw);
    const safeHash = hash.length >= 10 ? hash : (hash + 'uatf2026').slice(0, 24);
    try {
      global.localStorage.setItem(STORAGE_HASH_KEY, safeHash);
    } catch {
      // ignore
    }
    return safeHash;
  }

  async function collectPassiveTelemetry() {
    const nav = global.navigator || {};
    const scr = global.screen || {};
    const ua = nav.userAgent || '';
    const platform = nav.platform || '';

    let timezone = 'No expuesto';
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'No expuesto';
    } catch {
      timezone = 'No expuesto';
    }

    const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
    let networkType = 'No expuesto';
    let connectionDetail = 'No expuesto';
    if (conn) {
      const parts = [];
      if (conn.type && conn.type !== 'unknown') parts.push(String(conn.type).toUpperCase());
      if (conn.effectiveType) parts.push(String(conn.effectiveType).toUpperCase());
      if (parts.length > 0) networkType = parts.join(' • ');

      const details = [];
      if (conn.effectiveType) details.push(String(conn.effectiveType).toUpperCase());
      if (Number.isFinite(conn.downlink)) details.push(`~${conn.downlink} Mbps`);
      if (Number.isFinite(conn.rtt) && conn.rtt > 0) details.push(`${conn.rtt}ms RTT`);
      if (conn.saveData) details.push('Ahorro datos');
      if (details.length > 0) connectionDetail = details.join(' • ');
    }

    const cores = Number.isFinite(nav.hardwareConcurrency)
      ? Math.min(256, Math.max(1, Math.round(nav.hardwareConcurrency)))
      : null;

    const deviceMemory = Number.isFinite(nav.deviceMemory)
      ? `~${nav.deviceMemory} GB`
      : 'No expuesto';

    const prefersDark = Boolean(
      global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches
    );

    const urlParams = new URLSearchParams(global.location.search || '');
    const entrySource = String(urlParams.get('src') || 'qr').slice(0, 32);

    const rawType = detectDeviceType(ua);
    const device_type = ['Móvil', 'Tablet', 'Escritorio', 'Otro'].includes(rawType) ? rawType : 'Otro';

    const orientation = (scr.width || 0) >= (scr.height || 0) ? 'Horizontal' : 'Vertical';
    const touchPts = nav.maxTouchPoints || 0;
    const hwParts = [];
    if (cores) hwParts.push(`${cores} CPU`);
    if (deviceMemory !== 'No expuesto') hwParts.push(`${deviceMemory} RAM`);
    hwParts.push(touchPts > 0 ? `Táctil (${touchPts} pts)` : 'Sin táctil');
    if (scr.colorDepth) hwParts.push(`${scr.colorDepth}-bit`);
    hwParts.push(orientation);

    const [batteryInfo] = await Promise.all([getBatteryInfo()]);
    const gpuRenderer = getWebGLGpu();
    const canvasHash = getCanvasFingerprint();

    const traits = {
      os_name: detectOS(ua, platform).slice(0, 60) || 'Desconocido',
      browser_name: detectBrowser(ua).slice(0, 60) || 'Desconocido',
      device_type,
      screen_res: `${scr.width || 0}×${scr.height || 0}`.slice(0, 32),
      viewport_res: `${global.innerWidth || 0}×${global.innerHeight || 0}`.slice(0, 32),
      pixel_ratio: `${Number(global.devicePixelRatio || 1).toFixed(1).replace(/\.0$/, '')}x`.slice(0, 16),
      timezone: String(timezone || 'No expuesto').slice(0, 64),
      language: String(nav.language || 'es').slice(0, 32),
      network_type: String(networkType || 'No expuesto').slice(0, 32),
      cpu_cores: cores,
      device_memory: String(deviceMemory).slice(0, 24),
      color_scheme: prefersDark ? 'Oscuro' : 'Claro',
      touch_support: Boolean(touchPts > 0),
      cookies_enabled: Boolean(nav.cookieEnabled),
      entry_source: entrySource || 'qr',
      gpu_renderer: gpuRenderer,
      canvas_hash: canvasHash,
      battery_info: batteryInfo,
      connection_detail: connectionDetail.slice(0, 80),
      hardware_signals: hwParts.join(' • ').slice(0, 120)
    };

    const device_hash = await getOrCreateDeviceHash(traits);
    return { ...traits, device_hash };
  }

  async function sendSilentTelemetry(client, sessionId) {
    const telemetry = await collectPassiveTelemetry();

    try {
      const { error } = await client.from('device_telemetry').insert({
        session_id: sessionId,
        ...telemetry
      });

      if (error && error.code !== '23505') {
        console.warn('No se pudo registrar telemetría:', error.message);
      }
    } catch (err) {
      console.warn('Error de red al guardar telemetría:', err);
    }

    return telemetry;
  }

  global.UATFTelemetry = {
    collectPassiveTelemetry,
    sendSilentTelemetry
  };
})(window);
