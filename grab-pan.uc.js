(() => {
  'use strict';

  const NAME = 'Zolf Mods Grab To Pan';
  const VERSION = '1.6.0';
  const PREFIX = 'zolf-grab-to-pan.';
  const SETTINGS = 'ZolfGrabToPan:Settings';
  const REPORT = 'ZolfGrabToPan:Report';
  const defaults = {
    enabled: true, modifier: 'Alt', mouseButton: 0, cursor: true,
    invertX: false, invertY: false, ignoreInteractive: true
  };
  const prefs = {};
  const stats = { reports: 0, contentReady: 0, panStarted: 0, panSkipped: 0, panEnded: 0, errors: 0 };
  const startedAt = new Date().toISOString();
  let frameScriptLoaded = false;

  const log = (type, data = {}) => console.info(`[${NAME} ${VERSION}] ${type}`, data);
  const warn = (type, data = {}) => console.warn(`[${NAME} ${VERSION}] ${type}`, data);

  // ---------- preferences (parent process) ----------
  function coerce(key, v) {
    const fb = defaults[key];
    if (typeof fb === 'boolean') return v === true || v === 'true' || v === 1;
    if (typeof fb === 'number') { const n = Number(v); return Number.isFinite(n) ? n : fb; }
    return String(v);
  }
  function readPref(key) {
    const p = PREFIX + key, ps = Services.prefs;
    switch (ps.getPrefType(p)) {
      case ps.PREF_BOOL: return coerce(key, ps.getBoolPref(p));
      case ps.PREF_INT: return coerce(key, ps.getIntPref(p));
      case ps.PREF_STRING: return coerce(key, ps.getStringPref(p));
      default: return defaults[key];
    }
  }
  function loadPrefs() {
    for (const key of Object.keys(defaults)) {
      try { prefs[key] = readPref(key); }
      catch (e) { prefs[key] = defaults[key]; warn('PREFERENCE FALLBACK', { key, error: String(e) }); }
    }
  }
  function sendSettings() {
    try { Services.mm.broadcastAsyncMessage(SETTINGS, { ...prefs }); }
    catch (e) { warn('SETTINGS BROADCAST FAILED', { error: String(e) }); }
  }

  // ---------- frame script (runs next to every tab's content) ----------
  // Written as a normal function so it is easy to read; it is stringified and
  // loaded into every tab. Key differences from 1.5.0: listeners are attached to
  // the frame's own event target (NOT to content/document), so they survive page
  // navigation, and the modifier is read from the mouse event itself.
  function frameMain() {
    'use strict';
    const G = globalThis;
    if (G.__zolfGrabToPanLoaded) return;
    G.__zolfGrabToPanLoaded = true;

    const SETTINGS = 'ZolfGrabToPan:Settings';
    const REPORT = 'ZolfGrabToPan:Report';
    const BUTTON_MASK = { 0: 1, 1: 4, 2: 2 };
    let cfg = { enabled: true, modifier: 'Alt', mouseButton: 0, cursor: true, invertX: false, invertY: false, ignoreInteractive: true };
    let spaceHeld = false;
    let pan = null;
    let cursorState = null;
    let clickGuard = null;

    const send = (type, data = {}) => { try { sendAsyncMessage(REPORT, { type, data }); } catch (_) {} };
    const safe = (name, fn) => e => {
      try { fn(e); } catch (err) { send('FRAME_ERROR', { where: name, error: String(err), stack: String(err && err.stack) }); }
    };

    const modHeld = e => {
      switch (cfg.modifier) {
        case 'Ctrl': return !!e.ctrlKey;
        case 'Shift': return !!e.shiftKey;
        case 'Space': return spaceHeld;
        default: return !!e.altKey;
      }
    };
    const rawTarget = e => (e.composedPath && e.composedPath()[0]) || e.target;
    const elementOf = t => (t && t.nodeType === 1 ? t : (t && t.parentElement) || null);
    const winOf = t => {
      try {
        const d = t && (t.ownerDocument || (t.nodeType === 9 ? t : null));
        return (d && d.defaultView) || (t && t.window) || content;
      } catch (_) { return content; }
    };
    const isEditable = el => { try { return !!el && (el.isContentEditable || !!el.closest('input,textarea,select')); } catch (_) { return false; } };
    const isInteractive = el => {
      try { return !!el.closest('a,button,input,textarea,select,option,video,audio,summary,[contenteditable="true"],[draggable="true"],[role="button"]'); }
      catch (_) { return false; }
    };

    // ----- cursor (agent stylesheet: not blocked by page CSP) -----
    function clearCursor() {
      if (!cursorState) return;
      try {
        const wu = cursorState.win.windowUtils;
        wu.removeSheetUsingURIString(cursorState.uri, wu.AGENT_SHEET);
      } catch (_) {}
      cursorState = null;
    }
    function setCursor(win, kind) {
      if (cursorState && cursorState.win === win && cursorState.kind === kind) return;
      clearCursor();
      if (!kind || !win) return;
      try {
        const uri = 'data:text/css;charset=utf-8,' + encodeURIComponent('*, *::before, *::after { cursor: ' + kind + ' !important; }');
        const wu = win.windowUtils;
        wu.loadSheetUsingURIString(uri, wu.AGENT_SHEET);
        cursorState = { win, kind, uri };
      } catch (err) { send('FRAME_ERROR', { where: 'setCursor', error: String(err) }); }
    }
    function refreshCursor(e) {
      if (!cfg.enabled || !cfg.cursor) { clearCursor(); return; }
      if (pan) { setCursor(pan.win, 'grabbing'); return; }
      if (modHeld(e)) setCursor(winOf(rawTarget(e)), 'grab'); else clearCursor();
    }

    // ----- panning -----
    function scrollTargetOf(win, el) {
      const doc = win.document;
      for (let n = el; n && n !== doc.documentElement; n = n.parentElement) {
        const cs = win.getComputedStyle(n);
        const x = /(auto|scroll|overlay)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1;
        const y = /(auto|scroll|overlay)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1;
        if (x || y) return n;
      }
      return win;
    }
    const coordsOf = (win, t) => (t === win ? { x: win.scrollX, y: win.scrollY } : { x: t.scrollLeft, y: t.scrollTop });
    const scrollTo = (t, x, y) => t.scrollTo({ left: x, top: y, behavior: 'instant' });

    function dropClickGuard() {
      if (!clickGuard) return;
      for (const t of ['click', 'auxclick', 'contextmenu']) removeEventListener(t, clickGuard, true);
      clickGuard = null;
    }
    function installClickGuard() {
      dropClickGuard();
      const h = ev => { ev.preventDefault(); ev.stopPropagation(); dropClickGuard(); };
      clickGuard = h;
      for (const t of ['click', 'auxclick', 'contextmenu']) addEventListener(t, h, true);
    }

    function endPan(reason) {
      if (!pan) return;
      const old = pan; pan = null;
      if (old.moved) installClickGuard();
      clearCursor();
      send('PAN_END', { reason, moves: old.moves });
    }

    const onDown = safe('mousedown', e => {
      dropClickGuard();
      if (!cfg.enabled || pan || e.button !== cfg.mouseButton || !modHeld(e)) return;
      const t = rawTarget(e);
      const el = elementOf(t);
      if (!el) return;
      if (cfg.ignoreInteractive && isInteractive(el)) { send('PAN_SKIPPED', { reason: 'interactive-target', target: el.localName }); return; }
      const win = winOf(t);
      const target = scrollTargetOf(win, el);
      pan = { win, target, origin: coordsOf(win, target), x: e.clientX, y: e.clientY, moved: false, moves: 0 };
      e.preventDefault(); e.stopPropagation();
      setCursor(win, 'grabbing');
      send('PAN_START', { target: target === win ? 'window' : target.localName + (target.id ? '#' + target.id : ''), origin: pan.origin });
    });

    const onMove = safe('mousemove', e => {
      if (!pan) {
        if (!cfg.enabled || !cfg.cursor) { if (cursorState) clearCursor(); return; }
        if (!cursorState && !modHeld(e)) return;
        refreshCursor(e);
        return;
      }
      const mask = BUTTON_MASK[cfg.mouseButton] || 1;
      if (!modHeld(e)) { endPan('modifier-released'); return; }
      if (!(e.buttons & mask)) { endPan('button-released'); return; }
      const dx = (e.clientX - pan.x) * (cfg.invertX ? -1 : 1);
      const dy = (e.clientY - pan.y) * (cfg.invertY ? -1 : 1);
      if (Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true;
      scrollTo(pan.target, pan.origin.x - dx, pan.origin.y - dy);
      pan.moves++;
      e.preventDefault(); e.stopPropagation();
    });

    const onUp = safe('mouseup', e => { if (pan && e.button === cfg.mouseButton) endPan('mouse-up'); });

    const onKeyDown = safe('keydown', e => {
      if (!cfg.enabled) return;
      if (cfg.modifier === 'Space' && e.code === 'Space') {
        if (isEditable(elementOf(e.target))) return;
        spaceHeld = true;
        e.preventDefault();
      }
      refreshCursor(e);
    });
    const onKeyUp = safe('keyup', e => {
      if (e.code === 'Space') spaceHeld = false;
      if (pan && !modHeld(e)) endPan('modifier-released');
      refreshCursor(e);
    });
    const onBlur = safe('blur', e => {
      const t = e.target;
      if (t && t.nodeType && t.nodeType !== 9) return; // ignore element blur, keep window/document blur
      spaceHeld = false; endPan('blur'); clearCursor();
    });
    const onPageHide = () => { cursorState = null; pan = null; };

    // Frame-level listeners: persist across navigations.
    addEventListener('mousedown', onDown, true);
    addEventListener('mousemove', onMove, true);
    addEventListener('mouseup', onUp, true);
    addEventListener('keydown', onKeyDown, true);
    addEventListener('keyup', onKeyUp, true);
    addEventListener('blur', onBlur, true);
    addEventListener('pagehide', onPageHide, true);

    addMessageListener(SETTINGS, m => {
      cfg = { ...cfg, ...m.data };
      if (!cfg.enabled) { spaceHeld = false; endPan('disabled'); clearCursor(); }
    });
    send('FRAME_ATTACHED', {});
  }

  const FRAME_SCRIPT = '(' + frameMain.toString() + ')();';

  // ---------- parent side ----------
  function onReport(message) {
    const { type, data } = message.data || {};
    stats.reports++;
    if (type === 'FRAME_ATTACHED') {
      stats.contentReady++;
      try { message.target.messageManager.sendAsyncMessage(SETTINGS, { ...prefs }); } catch (_) {}
    }
    if (type === 'PAN_START') { stats.panStarted++; log('PAN_START', data); }
    if (type === 'PAN_SKIPPED') { stats.panSkipped++; log('PAN_SKIPPED', data); }
    if (type === 'PAN_END') stats.panEnded++;
    if (type === 'FRAME_ERROR') { stats.errors++; warn('FRAME_ERROR', data); }
  }

  try {
    loadPrefs();
    Services.mm.addMessageListener(REPORT, onReport);
    const frameURL = 'data:application/javascript;charset=UTF-8,' + encodeURIComponent(FRAME_SCRIPT);
    Services.mm.loadFrameScript(frameURL, true);
    frameScriptLoaded = true;
    sendSettings();
  } catch (e) { warn('FRAME SCRIPT INITIALIZATION FAILED', { error: String(e), stack: e.stack }); }

  const observer = {
    observe(_subject, _topic, prefName) {
      const key = String(prefName).slice(PREFIX.length);
      if (!(key in defaults)) return;
      try { prefs[key] = readPref(key); } catch (e) { prefs[key] = defaults[key]; }
      sendSettings();
    }
  };
  try { Services.prefs.addObserver(PREFIX, observer); } catch (e) { warn('PREFERENCE OBSERVER FAILED', { error: String(e) }); }

  window.addEventListener('unload', () => {
    try { Services.mm.removeMessageListener(REPORT, onReport); } catch (_) {}
    try { Services.prefs.removeObserver(PREFIX, observer); } catch (_) {}
  }, { once: true });

  window.ZolfGrabToPanDebug = {
    status() { return { name: NAME, version: VERSION, startedAt, frameScriptLoaded, prefs: { ...prefs }, stats: { ...stats } }; },
    reset() { for (const k of Object.keys(stats)) stats[k] = 0; return 'counters reset'; },
    testBroadcast() { sendSettings(); return 'Settings broadcast sent'; }
  };
  log('INITIALIZED', { frameScriptLoaded, prefs: { ...prefs } });
})();
