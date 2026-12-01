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
  const prefService = Services.prefs;

  function readPref(key) {
    const name = PREF_PREFIX + key;
    const fallback = defaults[key];
    if (typeof fallback === 'boolean') return prefService.getBoolPref(name, fallback);
    if (typeof fallback === 'number') return prefService.getIntPref(name, fallback);
    return prefService.getStringPref(name, fallback);
  }
  function loadPrefs() {
    for (const key of Object.keys(defaults)) prefs[key] = readPref(key);
  }
  loadPrefs();

  const attachedDocs = new Set();
  const docStates = new WeakMap();
  const docKeyStates = new WeakMap();
  const CURSOR_STYLE_ID = 'zolf-grab-to-pan-cursor-style';

  function keyIsDown(doc) {
    const keys = docKeyStates.get(doc) || new Set();
    switch (prefs.modifier) {
      case 'Ctrl': return keys.has('Control');
      case 'Shift': return keys.has('Shift');
      case 'Space': return keys.has('Space');
      default: return keys.has('Alt');
    }
  }
  function eventHasModifier(e) {
    switch (prefs.modifier) {
      case 'Ctrl': return e.ctrlKey;
      case 'Shift': return e.shiftKey;
      case 'Space': return keyIsDown(e.target?.ownerDocument || e.target?.document || e.currentTarget);
      default: return e.altKey;
    }
  }
  function isInteractive(el) {
    return !!el?.closest?.('a,button,input,textarea,select,option,[contenteditable="true"],video,audio,[draggable="true"],summary');
  }
  function getStyle(doc) {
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
    if (!prefs.cursor) return;
    const style = getStyle(doc);
    if (style) style.textContent = `html, html *, html *::before, html *::after { cursor: ${cursor} !important; }`;
  }
  function clearCursor(doc) {
    doc.getElementById(CURSOR_STYLE_ID)?.remove();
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
    if (target === target.window) target.scrollTo({ left: x, top: y, behavior: 'instant' });
    else { target.scrollLeft = x; target.scrollTop = y; }
  }

  function finishPan(doc) {
    const state = docStates.get(doc);
    if (!state) return;
    doc.removeEventListener('mousemove', state.move, true);
    doc.removeEventListener('mouseup', state.up, true);
    doc.removeEventListener('mouseleave', state.leave, true);
    doc.removeEventListener('keydown', state.keydown, true);
    doc.documentElement.style.removeProperty('user-select');
    if (state.oldSelect) doc.documentElement.style.setProperty('user-select', state.oldSelect, state.oldSelectPriority);
    if (keyIsDown(doc) && prefs.enabled) showCursor(doc, 'grab');
    else clearCursor(doc);
    docStates.delete(doc);
  }

  function beginPan(e, doc) {
    if (!prefs.enabled || !keyIsDown(doc) || e.button !== prefs.mouseButton || docStates.has(doc)) return;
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

    const state = { target, origin, startX, startY, oldSelect, oldSelectPriority, move: null, up: null, leave: null, keydown: null };
    state.move = ev => {
      if (!keyIsDown(doc)) return finishPan(doc);
      const dx = (ev.clientX - startX) * (prefs.invertX ? -1 : 1);
      const dy = (ev.clientY - startY) * (prefs.invertY ? -1 : 1);
      setScroll(target, origin.x - dx, origin.y - dy);
      ev.preventDefault();
    };
    state.up = ev => { if (ev.button === prefs.mouseButton) finishPan(doc); };
    state.leave = ev => { if (!ev.relatedTarget) finishPan(doc); };
    state.keydown = ev => {
      const wanted = prefs.modifier === 'Ctrl' ? 'Control' : prefs.modifier === 'Shift' ? 'Shift' : prefs.modifier === 'Space' ? ' ' : 'Alt';
      if (ev.key === wanted || (wanted === ' ' && ev.code === 'Space')) finishPan(doc);
    };
    docStates.set(doc, state);
    doc.addEventListener('mousemove', state.move, true);
    doc.addEventListener('mouseup', state.up, true);
    doc.addEventListener('mouseleave', state.leave, true);
    doc.addEventListener('keydown', state.keydown, true);
  }

  function attach(doc) {
    if (!doc || attachedDocs.has(doc) || !doc.documentElement) return;
    attachedDocs.add(doc);
    docKeyStates.set(doc, new Set());
    doc.addEventListener('keydown', e => {
      const keys = docKeyStates.get(doc);
      if (e.key === 'Alt' || e.key === 'Control' || e.key === 'Shift' || e.key === ' ') keys.add(e.key);
      if (e.code === 'Space') keys.add('Space');
      if (prefs.enabled && keyIsDown(doc)) {
        if (prefs.modifier === 'Alt') e.preventDefault();
        showCursor(doc, 'grab');
      }
    }, true);
    doc.addEventListener('keyup', e => {
      const keys = docKeyStates.get(doc);
      keys.delete(e.key);
      if (e.code === 'Space') keys.delete('Space');
      if (!keyIsDown(doc)) clearCursor(doc);
    }, true);
    doc.addEventListener('blur', () => { docKeyStates.get(doc)?.clear(); finishPan(doc); clearCursor(doc); }, true);
    doc.addEventListener('mousemove', e => {
      if (!prefs.enabled || !prefs.cursor) return;
      if (keyIsDown(doc) || eventHasModifier(e)) showCursor(doc, docStates.has(doc) ? 'grabbing' : 'grab');
      else if (!docStates.has(doc)) clearCursor(doc);
    }, true);
    doc.addEventListener('mousedown', e => beginPan(e, doc), true);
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
  const onLoad = e => { if (e.target?.contentDocument) scanBrowser(e.target); };
  gBrowser.addEventListener('load', onLoad, true);
  gBrowser.addEventListener('TabSelect', scanAll);
  scanAll();
  const interval = setInterval(scanAll, 1000);

  const prefObserver = {
    observe(_subject, _topic, prefName) {
      const key = prefName.slice(PREF_PREFIX.length);
      if (!(key in defaults)) return;
      prefs[key] = readPref(key);
      for (const doc of attachedDocs) {
        if (!prefs.enabled || key === 'modifier' || key === 'mouseButton') finishPan(doc);
        if (!prefs.enabled || !prefs.cursor) clearCursor(doc);
      }
    }
  };
  try { prefService.addObserver(PREF_PREFIX, prefObserver); } catch (err) { console.warn(`[${MOD_NAME}] Could not observe settings`, err); }

  window.addEventListener('unload', () => {
    clearInterval(interval);
    try { prefService.removeObserver(PREF_PREFIX, prefObserver); } catch {}
    for (const doc of attachedDocs) { finishPan(doc); clearCursor(doc); }
    gBrowser.removeEventListener('load', onLoad, true);
    gBrowser.removeEventListener('TabSelect', scanAll);
  }, { once: true });

  console.info(`[${MOD_NAME}] Loaded; settings are read from Sine preferences.`);
})();
