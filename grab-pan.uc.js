(() => {
  'use strict';

  const NAME = 'Zolf Mods Grab To Pan';
  const VERSION = '1.5.0';
  const PREFIX = 'zolf-grab-to-pan.';
  const MSG = 'ZolfGrabToPan:Settings';
  const REPORT = 'ZolfGrabToPan:Report';
  const defaults = {
    enabled: true, modifier: 'Alt', mouseButton: 0, cursor: true,
    invertX: false, invertY: false, ignoreInteractive: true
  };
  const prefs = {};
  const stats = { reports: 0, contentReady: 0, keyDown: 0, keyUp: 0, mouseDown: 0, panStarted: 0, panSkipped: 0, moves: 0, errors: 0 };
  const startedAt = new Date().toISOString();
  let frameScriptLoaded = false;

  const log = (type, data = {}) => console.info(`[${NAME} ${VERSION}] ${type}`, data);
  const warn = (type, data = {}) => console.warn(`[${NAME} ${VERSION}] ${type}`, data);

  function readPref(key) {
    const pref = PREFIX + key;
    const fallback = defaults[key];
    if (typeof fallback === 'boolean') return Services.prefs.getBoolPref(pref, fallback);
    const value = Services.prefs.getStringPref(pref, String(fallback));
    return typeof fallback === 'number' ? Number.parseInt(value, 10) : value;
  }
  function loadPrefs() {
    for (const key of Object.keys(defaults)) {
      try { prefs[key] = readPref(key); }
      catch (e) { prefs[key] = defaults[key]; warn('PREFERENCE FALLBACK', { key, error: String(e) }); }
    }
  }
  function sendSettings() {
    try {
      Services.mm.broadcastAsyncMessage(MSG, { ...prefs });
      log('SETTINGS BROADCAST', { ...prefs });
    } catch (e) { warn('SETTINGS BROADCAST FAILED', { error: String(e) }); }
  }

  // This script runs in the content process, next to each webpage document.
  // It intentionally avoids browser.contentDocument, which is null for remote tabs.
  const FRAME_SCRIPT = String.raw`(() => {
    'use strict';
    const MSG = 'ZolfGrabToPan:Settings';
    const REPORT = 'ZolfGrabToPan:Report';
    const STYLE_ID = 'zolf-grab-to-pan-frame-style';
    let cfg = { enabled: true, modifier: 'Alt', mouseButton: 0, cursor: true, invertX: false, invertY: false, ignoreInteractive: true };
    let keyHeld = false;
    let pan = null;
    let reportMoves = 0;
    const send = (type, data = {}) => { try { sendAsyncMessage(REPORT, { type, data, href: (() => { try { return content.location.href; } catch (_) { return ''; } })() }); } catch (_) {} };
    const win = content;
    const doc = win.document;
    const keyMatches = e => {
      if (cfg.modifier === 'Ctrl') return e.key === 'Control' || e.ctrlKey;
      if (cfg.modifier === 'Shift') return e.key === 'Shift' || e.shiftKey;
      if (cfg.modifier === 'Space') return e.code === 'Space' || e.key === ' ';
      return e.key === 'Alt' || e.altKey;
    };
    function cursor(value) {
      if (!cfg.cursor || !doc.documentElement) return;
      let style = doc.getElementById(STYLE_ID);
      if (!style) { style = doc.createElement('style'); style.id = STYLE_ID; (doc.head || doc.documentElement).appendChild(style); }
      style.textContent = 'html, html * { cursor: ' + value + ' !important; }';
    }
    function clearCursor() { doc.getElementById(STYLE_ID)?.remove(); }
    function interactive(el) {
      try { return !!el.closest('a,button,input,textarea,select,option,video,audio,[contenteditable="true"],[draggable="true"],summary,[role="button"]'); }
      catch (_) { return false; }
    }
    function scrollTarget(el) {
      for (let node = el; node && node !== doc.documentElement; node = node.parentElement) {
        const cs = win.getComputedStyle(node);
        const x = /(auto|scroll|overlay)/.test(cs.overflowX) && node.scrollWidth > node.clientWidth + 1;
        const y = /(auto|scroll|overlay)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 1;
        if (x || y) return node;
      }
      return win;
    }
    function coords(target) { return target === win ? { x: win.scrollX, y: win.scrollY } : { x: target.scrollLeft, y: target.scrollTop }; }
    function setCoords(target, x, y) { if (target === win) win.scrollTo(x, y); else { target.scrollLeft = x; target.scrollTop = y; } }
    function finish(reason) {
      if (!pan) return;
      doc.removeEventListener('mousemove', onMove, true);
      doc.removeEventListener('mouseup', onUp, true);
      doc.removeEventListener('mouseleave', onLeave, true);
      doc.documentElement?.style.removeProperty('user-select');
      const old = pan; pan = null;
      send('PAN_END', { reason, moves: old.moves, final: coords(old.target) });
      if (cfg.enabled && keyHeld) cursor('grab'); else clearCursor();
    }
    function onMove(e) {
      if (!pan) return;
      if (!keyHeld) { finish('activation-key-released'); return; }
      const dx = (e.clientX - pan.x) * (cfg.invertX ? -1 : 1);
      const dy = (e.clientY - pan.y) * (cfg.invertY ? -1 : 1);
      setCoords(pan.target, pan.origin.x - dx, pan.origin.y - dy);
      pan.moves++; reportMoves++;
      if (reportMoves % 20 === 1) send('PAN_MOVE', { dx, dy, scroll: coords(pan.target), moveCount: pan.moves });
      e.preventDefault(); e.stopPropagation();
    }
    function onUp(e) { if (pan && e.button === cfg.mouseButton) finish('mouse-up'); }
    function onLeave(e) { if (pan && !e.relatedTarget) finish('document-leave'); }
    function onDown(e) {
      if (!cfg.enabled || !keyHeld || e.button !== cfg.mouseButton || pan) return;
      const info = { button: e.button, configuredButton: cfg.mouseButton, target: e.target?.localName, keyHeld, url: win.location.href };
      send('MOUSEDOWN_MATCH', info);
      if (cfg.ignoreInteractive && interactive(e.target)) { send('PAN_SKIPPED', { reason: 'interactive-target', ...info }); return; }
      const target = scrollTarget(e.target);
      const origin = coords(target);
      const root = doc.documentElement;
      pan = { target, origin, x: e.clientX, y: e.clientY, moves: 0 };
      e.preventDefault(); e.stopPropagation();
      root.style.setProperty('user-select', 'none', 'important');
      cursor('grabbing');
      doc.addEventListener('mousemove', onMove, true);
      doc.addEventListener('mouseup', onUp, true);
      doc.addEventListener('mouseleave', onLeave, true);
      send('PAN_START', { origin, scrollTarget: target === win ? 'window' : (target.localName + (target.id ? '#' + target.id : '')), x: e.clientX, y: e.clientY, ...info });
    }
    function onKeyDown(e) {
      if (!cfg.enabled || !keyMatches(e)) return;
      keyHeld = true;
      if (!pan) cursor('grab');
      send('KEY_DOWN', { key: e.key, code: e.code, alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey });
    }
    function onKeyUp(e) {
      if (!keyMatches(e) && !(cfg.modifier === 'Ctrl' && e.key === 'Control') && !(cfg.modifier === 'Shift' && e.key === 'Shift') && !(cfg.modifier === 'Alt' && e.key === 'Alt') && !(cfg.modifier === 'Space' && e.code === 'Space')) return;
      keyHeld = false;
      finish('activation-key-up');
      clearCursor();
      send('KEY_UP', { key: e.key, code: e.code });
    }
    addMessageListener(MSG, message => {
      cfg = { ...cfg, ...message.data };
      if (!cfg.enabled) { keyHeld = false; finish('disabled'); clearCursor(); }
      send('FRAME_SETTINGS', { ...cfg });
    });
    win.addEventListener('keydown', onKeyDown, true);
    win.addEventListener('keyup', onKeyUp, true);
    win.addEventListener('blur', () => { keyHeld = false; finish('window-blur'); clearCursor(); }, true);
    doc.addEventListener('mousedown', onDown, true);
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) { keyHeld = false; finish('document-hidden'); clearCursor(); } }, true);
    send('FRAME_ATTACHED', { readyState: doc.readyState, title: doc.title, hasRoot: !!doc.documentElement });
  })();`;

  function onReport(message) {
    const { type, data, href } = message.data || {};
    stats.reports++;
    if (type === 'FRAME_ATTACHED') stats.contentReady++;
    if (type === 'KEY_DOWN') stats.keyDown++;
    if (type === 'KEY_UP') stats.keyUp++;
    if (type === 'MOUSEDOWN_MATCH') stats.mouseDown++;
    if (type === 'PAN_START') stats.panStarted++;
    if (type === 'PAN_SKIPPED') stats.panSkipped++;
    if (type === 'PAN_MOVE') stats.moves++;
    if (type === 'FRAME_ERROR') stats.errors++;
    log('CONTENT ' + type, { ...data, href });
  }

  try {
    loadPrefs();
    Services.mm.addMessageListener(REPORT, onReport);
    const frameURL = 'data:application/javascript;charset=UTF-8,' + encodeURIComponent(FRAME_SCRIPT);
    Services.mm.loadFrameScript(frameURL, true);
    frameScriptLoaded = true;
    log('FRAME SCRIPT LOADED', { process: Services.appinfo.processType, remoteTabsSupported: true });
    sendSettings();
  } catch (e) { warn('FRAME SCRIPT INITIALIZATION FAILED', { error: String(e), stack: e.stack }); }

  const observer = {
    observe(_subject, _topic, prefName) {
      const key = prefName.slice(PREFIX.length);
      if (!(key in defaults)) return;
      try { prefs[key] = readPref(key); } catch (e) { prefs[key] = defaults[key]; warn('PREFERENCE READ FAILED', { key, error: String(e) }); }
      log('PREFERENCE CHANGED', { key, value: prefs[key] });
      sendSettings();
    }
  };
  try { Services.prefs.addObserver(PREFIX, observer); } catch (e) { warn('PREFERENCE OBSERVER FAILED', { error: String(e) }); }

  window.addEventListener('keydown', e => {
    if (['Alt', 'Control', 'Shift', ' '].includes(e.key)) {
      try { Services.mm.broadcastAsyncMessage('ZolfGrabToPan:ChromeKey', { type: 'down', key: e.key, code: e.code }); } catch (_) {}
    }
  }, true);
  window.addEventListener('keyup', e => {
    if (['Alt', 'Control', 'Shift', ' '].includes(e.key)) {
      try { Services.mm.broadcastAsyncMessage('ZolfGrabToPan:ChromeKey', { type: 'up', key: e.key, code: e.code }); } catch (_) {}
    }
  }, true);

  window.ZolfGrabToPanDebug = {
    status() { return { name: NAME, version: VERSION, startedAt, frameScriptLoaded, prefs: { ...prefs }, stats: { ...stats }, processType: Services.appinfo.processType }; },
    reset() { for (const key of Object.keys(stats)) stats[key] = 0; log('COUNTERS RESET'); },
    testBroadcast() { sendSettings(); return 'Settings broadcast sent'; },
    disable() { prefs.enabled = false; sendSettings(); return 'Disabled until restart or preference re-enabled'; },
    enable() { prefs.enabled = true; sendSettings(); return 'Enabled until restart or preference disabled'; }
  };
  log('INITIALIZED', { version: VERSION, frameScriptLoaded, prefs: { ...prefs } });
})();
