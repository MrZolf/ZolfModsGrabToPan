(() => {
  'use strict';

  const MOD_NAME = 'Zolf Mods Grab To Pan';
  const PREF_PREFIX = 'zolf-grab-to-pan.';
  const defaults = {
    enabled: true,
    modifier: 'Alt',
    mouseButton: 0,
    cursor: true,
    invertX: false,
    invertY: false,
    ignoreInteractive: true
  };
  const prefs = {};
  const pressed = new Set();
  const attachedDocs = new Set();
  const docStates = new WeakMap();
  const CURSOR_STYLE_ID = 'zolf-grab-to-pan-cursor-style';

  function readPref(key) {
    const name = PREF_PREFIX + key;
    const fallback = defaults[key];
    if (typeof fallback === 'boolean') return Services.prefs.getBoolPref(name, fallback);
    // Zen/Sine dropdown preferences are stored as strings, including numeric choices.
    const value = Services.prefs.getStringPref(name, String(fallback));
    return typeof fallback === 'number' ? Number.parseInt(value, 10) : value;
  }
  function loadPrefs() {
    for (const key of Object.keys(defaults)) {
      try { prefs[key] = readPref(key); }
      catch (error) { prefs[key] = defaults[key]; console.warn(`[${MOD_NAME}] Preference read failed: ${key}`, error); }
    }
  }
  loadPrefs();

  function modifierPressed() {
    switch (prefs.modifier) {
      case 'Ctrl': return pressed.has('Control');
      case 'Shift': return pressed.has('Shift');
      case 'Space': return pressed.has('Space');
      default: return pressed.has('Alt');
    }
  }
  function eventModifierPressed(e) {
    switch (prefs.modifier) {
      case 'Ctrl': return e.ctrlKey || pressed.has('Control');
      case 'Shift': return e.shiftKey || pressed.has('Shift');
      case 'Space': return pressed.has('Space');
      default: return e.altKey || pressed.has('Alt');
    }
  }
  function setKey(e, down) {
    const key = e.key;
    if (['Alt', 'Control', 'Shift'].includes(key)) {
      if (down) pressed.add(key); else pressed.delete(key);
    }
    if (e.code === 'Space' || key === ' ') {
      if (down) pressed.add('Space'); else pressed.delete('Space');
    }
  }
  function isInteractive(el) {
    return !!el?.closest?.('a,button,input,textarea,select,option,[contenteditable="true"],video,audio,[draggable="true"],summary');
  }
  function ensureCursorStyle(doc) {
    if (!doc?.documentElement) return null;
    let style = doc.getElementById(CURSOR_STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = CURSOR_STYLE_ID;
      (doc.head || doc.documentElement).appendChild(style);
    }
    return style;
  }
  function showCursor(doc, cursor) {
    if (!prefs.cursor || !doc?.documentElement) return;
    const style = ensureCursorStyle(doc);
    if (style) style.textContent = `html, html *, html *::before, html *::after { cursor: ${cursor} !important; }`;
  }
  function clearCursor(doc) { doc?.getElementById(CURSOR_STYLE_ID)?.remove(); }
  function updateAllCursors() {
    for (const doc of attachedDocs) {
      if (!prefs.enabled || !prefs.cursor || !modifierPressed()) clearCursor(doc);
      else showCursor(doc, docStates.has(doc) ? 'grabbing' : 'grab');
    }
  }
  function getScrollTarget(start, doc) {
    for (let el = start; el && el !== doc.documentElement; el = el.parentElement) {
      if (el.nodeType !== 1) continue;
      const cs = doc.defaultView.getComputedStyle(el);
      const canY = /^(auto|scroll|overlay)$/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
      const canX = /^(auto|scroll|overlay)$/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
      if (canX || canY) return el;
    }
    return doc.defaultView;
  }
  function getScroll(target) {
    return target === target.window ? { x: target.scrollX, y: target.scrollY } : { x: target.scrollLeft, y: target.scrollTop };
  }
  function setScroll(target, x, y) {
    if (target === target.window) target.scrollTo(x, y);
    else { target.scrollLeft = x; target.scrollTop = y; }
  }
  function finishPan(doc) {
    const state = docStates.get(doc);
    if (!state) return;
    doc.removeEventListener('mousemove', state.move, true);
    doc.removeEventListener('mouseup', state.up, true);
    doc.removeEventListener('mouseleave', state.leave, true);
    doc.documentElement.style.removeProperty('user-select');
    if (state.oldSelect) doc.documentElement.style.setProperty('user-select', state.oldSelect, state.oldSelectPriority);
    docStates.delete(doc);
    if (prefs.enabled && prefs.cursor && modifierPressed()) showCursor(doc, 'grab');
    else clearCursor(doc);
  }
  function beginPan(e, doc) {
    if (!prefs.enabled || !eventModifierPressed(e) || e.button !== prefs.mouseButton || docStates.has(doc)) return;
    if (prefs.ignoreInteractive && isInteractive(e.target)) return;
    const target = getScrollTarget(e.target, doc);
    const origin = getScroll(target);
    const startX = e.clientX, startY = e.clientY;
    const root = doc.documentElement;
    const oldSelect = root.style.getPropertyValue('user-select');
    const oldSelectPriority = root.style.getPropertyPriority('user-select');
    e.preventDefault();
    e.stopPropagation();
    root.style.setProperty('user-select', 'none', 'important');
    showCursor(doc, 'grabbing');
    const state = { target, origin, startX, startY, oldSelect, oldSelectPriority, move: null, up: null, leave: null };
    state.move = ev => {
      if (!prefs.enabled || !modifierPressed()) return finishPan(doc);
      const dx = (ev.clientX - startX) * (prefs.invertX ? -1 : 1);
      const dy = (ev.clientY - startY) * (prefs.invertY ? -1 : 1);
      setScroll(target, origin.x - dx, origin.y - dy);
      ev.preventDefault();
    };
    state.up = ev => { if (ev.button === prefs.mouseButton) finishPan(doc); };
    state.leave = ev => { if (!ev.relatedTarget) finishPan(doc); };
    docStates.set(doc, state);
    doc.addEventListener('mousemove', state.move, true);
    doc.addEventListener('mouseup', state.up, true);
    doc.addEventListener('mouseleave', state.leave, true);
  }
  function attach(doc) {
    if (!doc || attachedDocs.has(doc) || !doc.documentElement) return;
    attachedDocs.add(doc);
    // Content-document listeners are essential: keyboard events from a web page
    // do not reliably cross into the browser chrome window's event boundary.
    doc.addEventListener('keydown', e => {
      setKey(e, true);
      updateAllCursors();
    }, true);
    doc.addEventListener('keyup', e => {
      setKey(e, false);
      updateAllCursors();
      if (!modifierPressed()) finishPan(doc);
    }, true);
    doc.addEventListener('mousemove', e => {
      if (!prefs.enabled || !prefs.cursor) return;
      if (eventModifierPressed(e)) showCursor(doc, docStates.has(doc) ? 'grabbing' : 'grab');
      else if (!docStates.has(doc)) clearCursor(doc);
    }, true);
    doc.addEventListener('mousedown', e => beginPan(e, doc), true);
    doc.addEventListener('blur', () => finishPan(doc), true);
  }
  function scanBrowser(browser) {
    try {
      const doc = browser.contentDocument;
      attach(doc);
      for (const frame of doc.querySelectorAll('iframe,frame')) {
        try { attach(frame.contentDocument); } catch {}
      }
    } catch {}
  }
  function scanAll() {
    if (!gBrowser) return;
    for (const browser of gBrowser.browsers) scanBrowser(browser);
  }

  // Listen at browser-window level so key presses are detected even when focus is in page UI/frames.
  window.addEventListener('keydown', e => {
    setKey(e, true);
    if (prefs.enabled && prefs.modifier === 'Alt' && e.key === 'Alt') e.preventDefault();
    updateAllCursors();
  }, true);
  window.addEventListener('keyup', e => {
    setKey(e, false);
    updateAllCursors();
    if (!modifierPressed()) for (const doc of attachedDocs) finishPan(doc);
  }, true);
  window.addEventListener('blur', () => {
    pressed.clear();
    for (const doc of attachedDocs) finishPan(doc);
    updateAllCursors();
  }, true);

  const onLoad = e => { if (e.target?.contentDocument) scanBrowser(e.target); };
  gBrowser.addEventListener('load', onLoad, true);
  gBrowser.addEventListener('TabSelect', scanAll);
  scanAll();
  const interval = setInterval(scanAll, 1000);

  const prefObserver = {
    observe(_subject, _topic, prefName) {
      const key = prefName.slice(PREF_PREFIX.length);
      if (!(key in defaults)) return;
      try { prefs[key] = readPref(key); }
      catch (error) { console.warn(`[${MOD_NAME}] Preference update failed: ${key}`, error); prefs[key] = defaults[key]; }
      if (!prefs.enabled || key === 'modifier' || key === 'mouseButton') {
        for (const doc of attachedDocs) finishPan(doc);
      }
      updateAllCursors();
    }
  };
  try { Services.prefs.addObserver(PREF_PREFIX, prefObserver); }
  catch (err) { console.warn(`[${MOD_NAME}] Could not observe settings`, err); }
  window.addEventListener('unload', () => {
    clearInterval(interval);
    try { Services.prefs.removeObserver(PREF_PREFIX, prefObserver); } catch {}
    for (const doc of attachedDocs) { finishPan(doc); clearCursor(doc); }
    gBrowser.removeEventListener('load', onLoad, true);
    gBrowser.removeEventListener('TabSelect', scanAll);
  }, { once: true });

  console.info(`[${MOD_NAME}] Loaded v1.3.0; browser-window keyboard listeners active.`);
})();
