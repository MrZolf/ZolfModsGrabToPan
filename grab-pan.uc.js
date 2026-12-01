(() => {
  'use strict';

  const PREF = 'zen-grab-pan.';
  const defaults = {
    enabled: true,
    modifier: 'Alt',       // Alt | Ctrl | Shift | Space
    mouseButton: 0,       // 0 = left, 1 = middle, 2 = right
    cursor: true,
    invertX: false,
    invertY: false,
    ignoreInteractive: true
  };

  const prefs = {};
  const prefSvc = Services.prefs;
  const read = (key, fallback) => {
    const name = PREF + key;
    try {
      if (typeof fallback === 'boolean') return prefSvc.getBoolPref(name, fallback);
      if (typeof fallback === 'number') return prefSvc.getIntPref(name, fallback);
      return prefSvc.getStringPref(name, fallback);
    } catch { return fallback; }
  };
  Object.keys(defaults).forEach(k => prefs[k] = read(k, defaults[k]));

  // Sine exposes these preferences in this mod's settings panel. Observe changes
  // so configuration updates take effect immediately without editing about:config.
  const prefObserver = {
    observe(_subject, _topic, prefName) {
      const key = prefName.slice(PREF.length);
      if (Object.prototype.hasOwnProperty.call(defaults, key)) {
        prefs[key] = read(key, defaults[key]);
        for (const doc of attachedDocs) {
          const state = states.get(doc);
          if (state?.finish && (!prefs.enabled || key === 'modifier' || key === 'mouseButton')) state.finish();
          if (!prefs.enabled || !prefs.cursor) restoreCursor(doc);
        }
      }
    }
  };
  try { prefSvc.addObserver(PREF, prefObserver); } catch {}

  const states = new WeakMap();
  const attached = new WeakSet();
  const attachedDocs = new Set();
  const cursorOriginals = new WeakMap();
  const keyHeld = new Set();
  const modifierDown = () => {
    switch (prefs.modifier) {
      case 'Ctrl': return keyHeld.has('Control') || keyHeld.has('ControlLeft') || keyHeld.has('ControlRight');
      case 'Shift': return keyHeld.has('Shift') || keyHeld.has('ShiftLeft') || keyHeld.has('ShiftRight');
      case 'Space': return keyHeld.has(' ');
      default: return keyHeld.has('Alt') || keyHeld.has('AltLeft') || keyHeld.has('AltRight');
    }
  };

  function isInteractive(el) {
    if (!el || !el.closest) return false;
    return !!el.closest('a,button,input,textarea,select,option,[contenteditable="true"],video,audio,[draggable="true"]');
  }
  function scrollable(el) {
    try {
      const cs = el.ownerDocument.defaultView.getComputedStyle(el);
      const oy = cs.overflowY, ox = cs.overflowX;
      return ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) ||
             ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1);
    } catch { return false; }
  }
  function findScrollTarget(start, doc) {
    for (let el = start; el && el !== doc.documentElement; el = el.parentElement) {
      if (el.nodeType === 1 && scrollable(el)) return el;
    }
    const win = doc.defaultView;
    if (win && (doc.documentElement.scrollHeight > win.innerHeight || doc.documentElement.scrollWidth > win.innerWidth)) return win;
    return doc.scrollingElement || doc.documentElement;
  }
  function getPos(target) {
    if (target && target.window === target) return { x: target.scrollX, y: target.scrollY };
    return { x: target.scrollLeft, y: target.scrollTop };
  }
  function moveTo(target, x, y) {
    if (target && target.window === target) target.scrollTo(x, y);
    else { target.scrollLeft = x; target.scrollTop = y; }
  }
  function setCursor(doc, value) {
    if (!prefs.cursor || !doc?.documentElement) return;
    if (!cursorOriginals.has(doc)) cursorOriginals.set(doc, { value: doc.documentElement.style.getPropertyValue('cursor'), priority: doc.documentElement.style.getPropertyPriority('cursor') });
    doc.documentElement.style.setProperty('cursor', value, 'important');
  }
  function restoreCursor(doc) {
    if (!doc?.documentElement) return;
    const old = cursorOriginals.get(doc);
    if (old?.value) doc.documentElement.style.setProperty('cursor', old.value, old.priority);
    else doc.documentElement.style.removeProperty('cursor');
    cursorOriginals.delete(doc);
  }

  function onMouseDown(e, doc) {
    if (!prefs.enabled || !modifierDown() || e.button !== prefs.mouseButton || e.isTrusted === false) return;
    if (prefs.ignoreInteractive && isInteractive(e.target)) return;
    const target = findScrollTarget(e.target, doc);
    const pos = getPos(target);
    const root = doc.documentElement;
    const oldCursor = { value: root.style.getPropertyValue('cursor'), priority: root.style.getPropertyPriority('cursor') };
    const oldSelect = root.style.getPropertyValue('user-select');
    const oldSelectPriority = root.style.getPropertyPriority('user-select');
    let moved = false;
    const startX = e.screenX, startY = e.screenY;
    const state = { doc, target, pos, startX, startY, oldCursor, oldSelect, oldSelectPriority, moved };
    states.set(doc, state);
    setCursor(doc, 'grabbing');
    root.style.setProperty('user-select', 'none', 'important');
    e.preventDefault();
    e.stopPropagation();

    const onMove = ev => {
      if (!modifierDown()) return finish();
      const dx = (ev.screenX - startX) * (prefs.invertX ? -1 : 1);
      const dy = (ev.screenY - startY) * (prefs.invertY ? -1 : 1);
      if (Math.abs(dx) + Math.abs(dy) > 2) state.moved = true;
      moveTo(target, pos.x - dx, pos.y - dy);
      ev.preventDefault();
    };
    const finish = () => {
      doc.removeEventListener('mousemove', onMove, true);
      doc.removeEventListener('mouseup', onUp, true);
      doc.removeEventListener('mouseleave', onLeave, true);
      restoreCursor(doc);
      if (oldSelect) root.style.setProperty('user-select', oldSelect, oldSelectPriority);
      else root.style.removeProperty('user-select');
      states.delete(doc);
    };
    state.finish = finish;
    const onUp = ev => { if (ev.button === prefs.mouseButton) finish(); };
    const onLeave = ev => { if (!ev.relatedTarget) finish(); };
    doc.addEventListener('mousemove', onMove, true);
    doc.addEventListener('mouseup', onUp, true);
    doc.addEventListener('mouseleave', onLeave, true);
  }

  function attach(doc) {
    if (!doc || attached.has(doc) || !doc.documentElement) return;
    attached.add(doc);
    attachedDocs.add(doc);
    doc.addEventListener('mousedown', e => onMouseDown(e, doc), true);
    doc.addEventListener('keydown', e => { keyHeld.add(e.key); if (modifierDown() && prefs.cursor && !states.has(doc)) setCursor(doc, 'grab'); }, true);
    doc.addEventListener('keyup', e => { keyHeld.delete(e.key); if (!modifierDown() && !states.has(doc)) restoreCursor(doc); }, true);
    doc.addEventListener('blur', () => keyHeld.clear(), true);
    doc.addEventListener('mousemove', () => {
      if (prefs.enabled && modifierDown() && prefs.cursor && !states.has(doc)) setCursor(doc, 'grab');
      else if (!modifierDown() && !states.has(doc)) restoreCursor(doc);
    }, true);
    doc.defaultView.addEventListener('pagehide', () => keyHeld.clear(), { once: true });
  }

  function scanBrowser(browser) {
    try {
      const doc = browser.contentDocument;
      attach(doc);
      // Same-origin-accessible nested frames. Cross-origin frame docs are also
      // reachable from privileged browser chrome in Firefox, but may be blocked.
      for (const frame of doc.querySelectorAll('iframe,frame')) {
        try { attach(frame.contentDocument); } catch {}
      }
    } catch {}
  }
  function scanAll() {
    if (!globalThis.gBrowser) return;
    for (const browser of gBrowser.browsers) scanBrowser(browser);
  }

  const onTabLoad = e => {
    const browser = e.target;
    if (browser?.contentDocument) scanBrowser(browser);
  };
  gBrowser.addEventListener('load', onTabLoad, true);
  gBrowser.addEventListener('TabSelect', scanAll);
  scanAll();
  const timer = setInterval(scanAll, 1200);
  window.addEventListener('unload', () => {
    clearInterval(timer);
    try { prefSvc.removeObserver(PREF, prefObserver); } catch {}
    for (const doc of attachedDocs) {
      const state = states.get(doc);
      if (state?.finish) state.finish();
      restoreCursor(doc);
    }
    attachedDocs.clear();
    gBrowser.removeEventListener('load', onTabLoad, true);
    gBrowser.removeEventListener('TabSelect', scanAll);
  }, { once: true });

  console.info('[Grab to Pan] Loaded. Configure it in Sine Mods → Grab to Pan settings.');
})();
