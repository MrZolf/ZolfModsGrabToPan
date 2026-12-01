(() => {
  'use strict';

  const MOD_NAME = 'Zolf Mods Grab To Pan';
  const VERSION = '1.4.0-DIAGNOSTIC';
  const PREFIX = 'zolf-grab-to-pan.';
  const defaults = {
    enabled: true, modifier: 'Alt', mouseButton: 0, cursor: true,
    invertX: false, invertY: false, ignoreInteractive: true
  };
  const prefs = {};
  const pressed = new Set();
  const attachedDocs = new Set();
  const docStates = new WeakMap();
  const CURSOR_STYLE_ID = 'zolf-grab-to-pan-cursor-style';
  let diagnosticEnabled = true;
  let lastMoveLog = 0;
  let lastScanLog = 0;
  let eventCounts = { chromeKeyDown: 0, chromeKeyUp: 0, docKeyDown: 0, docKeyUp: 0, mouseDown: 0, mouseMove: 0, panStarted: 0, panSkipped: 0 };
  const startedAt = new Date().toISOString();

  function log(message, data) {
    if (!diagnosticEnabled) return;
    const stamp = new Date().toISOString().slice(11, 23);
    if (data !== undefined) console.info(`[${MOD_NAME} ${VERSION} ${stamp}] ${message}`, data);
    else console.info(`[${MOD_NAME} ${VERSION} ${stamp}] ${message}`);
  }
  function warn(message, data) {
    const stamp = new Date().toISOString().slice(11, 23);
    if (data !== undefined) console.warn(`[${MOD_NAME} ${VERSION} ${stamp}] ${message}`, data);
    else console.warn(`[${MOD_NAME} ${VERSION} ${stamp}] ${message}`);
  }
  function readPref(key) {
    const name = PREFIX + key;
    const fallback = defaults[key];
    if (typeof fallback === 'boolean') return Services.prefs.getBoolPref(name, fallback);
    const value = Services.prefs.getStringPref(name, String(fallback));
    return typeof fallback === 'number' ? Number.parseInt(value, 10) : value;
  }
  function loadPrefs() {
    for (const key of Object.keys(defaults)) {
      try { prefs[key] = readPref(key); }
      catch (error) { prefs[key] = defaults[key]; warn(`Preference read failed: ${key}; using default`, String(error)); }
    }
    log('PREFERENCES loaded', { ...prefs, prefBranch: PREFIX });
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
      case 'Ctrl': return !!e.ctrlKey || pressed.has('Control');
      case 'Shift': return !!e.shiftKey || pressed.has('Shift');
      case 'Space': return pressed.has('Space') || e.code === 'Space';
      default: return !!e.altKey || pressed.has('Alt');
    }
  }
  function setKey(e, down, source) {
    const key = e.key;
    if (['Alt', 'Control', 'Shift'].includes(key)) {
      if (down) pressed.add(key); else pressed.delete(key);
    }
    if (e.code === 'Space' || key === ' ') {
      if (down) pressed.add('Space'); else pressed.delete('Space');
    }
    if (prefs.modifier === key || (prefs.modifier === 'Ctrl' && key === 'Control') || (prefs.modifier === 'Space' && (key === ' ' || e.code === 'Space'))) {
      log(`${source} ${down ? 'keydown' : 'keyup'} activation-key`, { key, code: e.code, pressed: [...pressed], active: eventModifierPressed(e) });
    }
  }
  function isInteractive(el) {
    try { return !!el?.closest?.('a,button,input,textarea,select,option,[contenteditable="true"],video,audio,[draggable="true"],summary'); }
    catch { return false; }
  }
  function ensureCursorStyle(doc) {
    if (!doc?.documentElement) return null;
    let style = doc.getElementById(CURSOR_STYLE_ID);
    if (!style) {
      style = doc.createElement('style'); style.id = CURSOR_STYLE_ID;
      (doc.head || doc.documentElement).appendChild(style);
    }
    return style;
  }
  function showCursor(doc, cursor, reason = 'unspecified') {
    if (!prefs.cursor || !doc?.documentElement) return;
    const style = ensureCursorStyle(doc);
    if (style) style.textContent = `html, html * { cursor: ${cursor} !important; }`;
    log(`CURSOR set to ${cursor}`, { reason, url: safeDocURL(doc) });
  }
  function clearCursor(doc, reason = 'unspecified') {
    const style = doc?.getElementById?.(CURSOR_STYLE_ID);
    if (style) { style.remove(); log('CURSOR cleared', { reason, url: safeDocURL(doc) }); }
  }
  function safeDocURL(doc) { try { return doc.location.href; } catch { return '<unavailable>'; } }
  function updateAllCursors(reason = 'state-update') {
    for (const doc of attachedDocs) {
      if (!prefs.enabled || !prefs.cursor || !modifierPressed()) clearCursor(doc, reason);
      else showCursor(doc, docStates.has(doc) ? 'grabbing' : 'grab', reason);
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
  function targetDescription(target) {
    if (target === target?.window) return { type: 'window', scrollX: target.scrollX, scrollY: target.scrollY };
    return { type: 'element', tag: target?.tagName, id: target?.id, className: String(target?.className || '').slice(0, 120), scrollWidth: target?.scrollWidth, clientWidth: target?.clientWidth, scrollHeight: target?.scrollHeight, clientHeight: target?.clientHeight };
  }
  function getScroll(target) {
    return target === target.window ? { x: target.scrollX, y: target.scrollY } : { x: target.scrollLeft, y: target.scrollTop };
  }
  function setScroll(target, x, y) {
    if (target === target.window) target.scrollTo(x, y);
    else { target.scrollLeft = x; target.scrollTop = y; }
  }
  function finishPan(doc, reason = 'finish') {
    const state = docStates.get(doc);
    if (!state) return;
    doc.removeEventListener('mousemove', state.move, true);
    doc.removeEventListener('mouseup', state.up, true);
    doc.removeEventListener('mouseleave', state.leave, true);
    doc.documentElement.style.removeProperty('user-select');
    if (state.oldSelect) doc.documentElement.style.setProperty('user-select', state.oldSelect, state.oldSelectPriority);
    docStates.delete(doc);
    log('PAN finished', { reason, url: safeDocURL(doc), moves: state.moves, target: targetDescription(state.target) });
    if (prefs.enabled && prefs.cursor && modifierPressed()) showCursor(doc, 'grab', 'pan-finished');
    else clearCursor(doc, 'pan-finished');
  }
  function beginPan(e, doc) {
    const details = { button: e.button, configuredButton: prefs.mouseButton, key: prefs.modifier, eventAlt: e.altKey, eventCtrl: e.ctrlKey, eventShift: e.shiftKey, pressed: [...pressed], modifierActive: eventModifierPressed(e), target: e.target?.tagName, url: safeDocURL(doc) };
    eventCounts.mouseDown++;
    log('MOUSEDOWN received in content document', details);
    let skip = '';
    if (!prefs.enabled) skip = 'mod disabled';
    else if (!eventModifierPressed(e)) skip = 'activation key not detected';
    else if (e.button !== prefs.mouseButton) skip = 'mouse button does not match';
    else if (docStates.has(doc)) skip = 'pan already active';
    else if (prefs.ignoreInteractive && isInteractive(e.target)) skip = 'interactive element ignored';
    if (skip) { eventCounts.panSkipped++; log('PAN not started', { reason: skip, ...details }); return; }
    const target = getScrollTarget(e.target, doc);
    const origin = getScroll(target);
    const startX = e.clientX, startY = e.clientY;
    const root = doc.documentElement;
    const oldSelect = root.style.getPropertyValue('user-select');
    const oldSelectPriority = root.style.getPropertyPriority('user-select');
    e.preventDefault(); e.stopPropagation();
    root.style.setProperty('user-select', 'none', 'important');
    showCursor(doc, 'grabbing', 'pan-start');
    const state = { target, origin, startX, startY, oldSelect, oldSelectPriority, moves: 0, move: null, up: null, leave: null };
    state.move = ev => {
      if (!prefs.enabled || !modifierPressed()) return finishPan(doc, 'modifier-not-held-during-move');
      state.moves++; eventCounts.mouseMove++;
      const dx = (ev.clientX - startX) * (prefs.invertX ? -1 : 1);
      const dy = (ev.clientY - startY) * (prefs.invertY ? -1 : 1);
      setScroll(target, origin.x - dx, origin.y - dy);
      if (Date.now() - lastMoveLog > 300) {
        lastMoveLog = Date.now(); log('PAN mousemove', { dx, dy, scroll: getScroll(target), target: targetDescription(target) });
      }
      ev.preventDefault();
    };
    state.up = ev => { if (ev.button === prefs.mouseButton) finishPan(doc, 'mouse-up'); };
    state.leave = ev => { if (!ev.relatedTarget) finishPan(doc, 'document-leave'); };
    docStates.set(doc, state);
    doc.addEventListener('mousemove', state.move, true);
    doc.addEventListener('mouseup', state.up, true);
    doc.addEventListener('mouseleave', state.leave, true);
    eventCounts.panStarted++;
    log('PAN STARTED', { origin, startX, startY, target: targetDescription(target), url: safeDocURL(doc) });
  }
  function attach(doc, reason = 'scan') {
    if (!doc) { log('ATTACH skipped: document is null', { reason }); return; }
    if (attachedDocs.has(doc)) return;
    if (!doc.documentElement) { log('ATTACH deferred: documentElement missing', { reason, url: safeDocURL(doc) }); return; }
    attachedDocs.add(doc);
    log('ATTACHED content document', { reason, url: safeDocURL(doc), readyState: doc.readyState, title: doc.title, hasDefaultView: !!doc.defaultView });
    doc.addEventListener('keydown', e => { eventCounts.docKeyDown++; setKey(e, true, 'DOC'); updateAllCursors('doc-keydown'); }, true);
    doc.addEventListener('keyup', e => { eventCounts.docKeyUp++; setKey(e, false, 'DOC'); updateAllCursors('doc-keyup'); if (!modifierPressed()) finishPan(doc, 'doc-keyup'); }, true);
    doc.addEventListener('mousemove', e => {
      if (!prefs.enabled || !prefs.cursor) return;
      if (eventModifierPressed(e)) showCursor(doc, docStates.has(doc) ? 'grabbing' : 'grab', 'doc-mousemove');
      else if (!docStates.has(doc)) clearCursor(doc, 'doc-mousemove-no-modifier');
    }, true);
    doc.addEventListener('mousedown', e => beginPan(e, doc), true);
    doc.addEventListener('blur', () => finishPan(doc, 'doc-blur'), true);
  }
  function scanBrowser(browser, reason = 'scan') {
    const info = { reason, isRemoteBrowser: browser?.isRemoteBrowser, remoteType: browser?.remoteType, currentURI: String(browser?.currentURI?.spec || '') };
    try {
      const doc = browser.contentDocument;
      info.contentDocumentAvailable = !!doc;
      if (!doc) { log('SCAN: browser.contentDocument is null', info); return; }
      attach(doc, reason);
      const frames = doc.querySelectorAll('iframe,frame');
      info.frameCount = frames.length;
      for (const frame of frames) {
        try { attach(frame.contentDocument, 'frame-' + reason); }
        catch (error) { warn('SCAN frame access failed', { ...info, error: String(error) }); }
      }
      log('SCAN complete', info);
    } catch (error) { warn('SCAN browser access failed', { ...info, error: String(error) }); }
  }
  function scanAll(reason = 'periodic') {
    if (!gBrowser) { warn('gBrowser unavailable'); return; }
    const now = Date.now();
    if (now - lastScanLog > 5000) { lastScanLog = now; log('SCAN all browsers', { count: gBrowser.browsers.length, attachedDocuments: attachedDocs.size, reason }); }
    for (const browser of gBrowser.browsers) scanBrowser(browser, reason);
  }

  window.addEventListener('keydown', e => {
    eventCounts.chromeKeyDown++; setKey(e, true, 'CHROME');
    log('CHROME keydown', { key: e.key, code: e.code, altKey: e.altKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, active: eventModifierPressed(e), target: e.target?.localName || e.target?.nodeName });
    updateAllCursors('chrome-keydown');
  }, true);
  window.addEventListener('keyup', e => {
    eventCounts.chromeKeyUp++; setKey(e, false, 'CHROME');
    log('CHROME keyup', { key: e.key, code: e.code, active: modifierPressed(), pressed: [...pressed] });
    updateAllCursors('chrome-keyup');
    if (!modifierPressed()) for (const doc of attachedDocs) finishPan(doc, 'chrome-keyup');
  }, true);
  window.addEventListener('mousedown', e => log('CHROME mousedown', { button: e.button, target: e.target?.localName || e.target?.nodeName, altKey: e.altKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey }), true);
  window.addEventListener('blur', () => {
    log('CHROME window blur; clearing pressed keys'); pressed.clear();
    for (const doc of attachedDocs) finishPan(doc, 'chrome-window-blur'); updateAllCursors('chrome-blur');
  }, true);

  const onLoad = e => { if (e.target?.contentDocument) scanBrowser(e.target, 'browser-load'); };
  gBrowser.addEventListener('load', onLoad, true);
  gBrowser.addEventListener('TabSelect', () => scanAll('tab-select'));
  scanAll('initial');
  const interval = setInterval(() => scanAll('interval'), 1500);

  const prefObserver = {
    observe(_subject, _topic, prefName) {
      const key = prefName.slice(PREFIX.length);
      if (!(key in defaults)) return;
      try { prefs[key] = readPref(key); log('PREFERENCE CHANGED', { key, value: prefs[key] }); }
      catch (error) { warn(`Preference update failed: ${key}`, String(error)); prefs[key] = defaults[key]; }
      if (!prefs.enabled || key === 'modifier' || key === 'mouseButton') for (const doc of attachedDocs) finishPan(doc, 'preference-change');
      updateAllCursors('preference-change');
    }
  };
  try { Services.prefs.addObserver(PREFIX, prefObserver); log('Preference observer registered', PREFIX); }
  catch (error) { warn('Could not register preference observer', String(error)); }

  const debugAPI = {
    status() {
      const result = { name: MOD_NAME, version: VERSION, startedAt, process: Services.appinfo.processType, prefs: { ...prefs }, pressed: [...pressed], modifierActive: modifierPressed(), attachedDocuments: attachedDocs.size, activePanCount: [...attachedDocs].filter(d => docStates.has(d)).length, eventCounts: { ...eventCounts }, browsers: [] };
      try { result.browsers = gBrowser.browsers.map((b, i) => ({ index: i, isRemoteBrowser: b.isRemoteBrowser, remoteType: b.remoteType, currentURI: String(b.currentURI?.spec || ''), contentDocumentAvailable: !!b.contentDocument })); } catch (e) { result.browserInspectionError = String(e); }
      console.info(`[${MOD_NAME}] DEBUG STATUS`, result); return result;
    },
    dump() { this.status(); log('DEBUG: full document list', [...attachedDocs].map((d, i) => ({ index: i, url: safeDocURL(d), readyState: d.readyState, activePan: docStates.has(d) }))); },
    enable() { diagnosticEnabled = true; log('Diagnostics enabled'); },
    disable() { log('Diagnostics disabled'); diagnosticEnabled = false; },
    resetCounts() { for (const key of Object.keys(eventCounts)) eventCounts[key] = 0; log('Event counters reset'); },
    rescan() { scanAll('manual-debug-rescan'); return this.status(); }
  };
  window.ZolfGrabToPanDebug = debugAPI;
  window.addEventListener('unload', () => {
    clearInterval(interval);
    try { Services.prefs.removeObserver(PREFIX, prefObserver); } catch {}
    for (const doc of attachedDocs) { finishPan(doc, 'unload'); clearCursor(doc, 'unload'); }
    gBrowser.removeEventListener('load', onLoad, true);
    try { gBrowser.removeEventListener('TabSelect', scanAll); } catch {}
    try { delete window.ZolfGrabToPanDebug; } catch {}
  }, { once: true });

  log('LOADED. Diagnostics are ON. Run ZolfGrabToPanDebug.status() in Browser Console.', { processType: Services.appinfo.processType, prefs: { ...prefs }, userAgent: Services.appinfo.platformVersion });
})();
