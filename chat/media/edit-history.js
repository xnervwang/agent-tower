// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's side of Undo and Redo from VS Code's Edit menu and the Command Palette while its chat tab is in front
 * (src/host/menu-undo.js). Told { type: 'editHistory', command }, the page carries the command out when the focus is
 * its own, as VS Code does in a webview that has the focus: where nothing on the page has the focus and no words are
 * selected, the element that had it last takes it again, then the document runs the command (execCommand). Undo after
 * words typed in the message box takes them back there; with the focus on something else of the page it does what it
 * does in the panels' pages.
 *
 * The focus is the page's while its frame has it, or the frame of VS Code that holds the page does. As the palette
 * closes, VS Code gives the focus to that holding frame, and a moment later moves it on into the page; it skips that
 * second move when the holding frame's last report of losing the focus reaches it late, which leaves the focus in
 * the holding frame. So the page keeps track of the holding frame's own focus and blur, and when the focus is there
 * and not in the page it makes that move itself (it focuses its own window) before it carries the command out. The
 * focus leaving the webview for another part of VS Code blurs the holding frame first, so the command is not taken
 * then. A page without the focus waits up to WAIT_MS for it to come, and carries the command out then; a press on
 * the page meanwhile is the user's, not the focus coming back, and the command is dropped. Commands are taken in the
 * order they come.
 * The page loads it as window.EditHistory before chat.js, which attaches it; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditHistory = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const COMMANDS = Object.freeze(['undo', 'redo']);
  /* How long a page without the focus waits for the closing menu or palette to give it back. */
  const WAIT_MS = 600;
  /* How often it looks meanwhile: the frame that holds the page has no event of its own for the page to hear. */
  const LOOK_MS = 20;

  /* Whether the focus is in window `win`'s page: its frame has it, or the frame that holds the page does, as
     `held()` tells from that frame's focus and blur events (holdingFrame()); without it, as that frame says. */
  function focusedHere(win, held = null) {
    try { if (win.document.hasFocus()) return true; } catch (_) { /* no document */ }
    if (typeof held === 'function' && held()) return true;
    try { return !!win.parent && win.parent !== win && win.parent.document.hasFocus() === true; } catch (_) { return false; }
  }

  /* Whether the frame that holds window `win`'s page has the focus, kept from that frame's focus and blur events:
     { held(), dispose() }. Where the page is its own top frame, or that frame is out of reach, held() is false. */
  function holdingFrame(win) {
    let on = false;
    let up = null;
    try { up = win.parent && win.parent !== win ? win.parent : null; } catch (_) { up = null; }
    if (!up) return { held: () => false, dispose() {} };
    const focus = () => { on = true; };
    const blur = () => { on = false; };
    try {
      on = up.document.hasFocus() === true;
      up.addEventListener('focus', focus);
      up.addEventListener('blur', blur);
    } catch (_) { return { held: () => false, dispose() {} }; }
    return {
      held: () => on,
      dispose() { try { up.removeEventListener('focus', focus); up.removeEventListener('blur', blur); } catch (_) { /* gone */ } },
    };
  }

  /* The element of `doc` that takes the focus again before the command runs: `last`, the one that had it last, when
     nothing has it now and no words are selected, as VS Code's webview does before it runs an editing command. */
  function refocusOf(doc, last) {
    const active = doc.activeElement;
    if (active && active !== doc.body && active !== doc.documentElement) return null;
    const sel = typeof doc.getSelection === 'function' ? doc.getSelection() : null;
    if (sel && !sel.isCollapsed) return null;
    return last && last.isConnected && last.ownerDocument === doc ? last : null;
  }

  /* Whether element `el` takes typing: a text box or editable content. */
  function editable(el) {
    if (!el || typeof el !== 'object') return false;
    const tag = String(el.tagName || '').toLowerCase();
    return tag === 'textarea' || tag === 'input' || el.isContentEditable === true;
  }

  /* Carries `command` out in `doc` of window `win`, `last` the element that had the focus last. Where the focus is in
     the frame that holds the page and not in the page, the page's window takes it first, as VS Code would have
     moved it on; the element with the focus takes it too, so that typing goes on there. */
  function carryOut(doc, command, last, win = null) {
    let framed = false;
    try { framed = doc.hasFocus(); } catch (_) { framed = false; }
    if (!framed && win && typeof win.focus === 'function') {
      try { win.focus(); } catch (_) { /* not allowed */ }
      try { framed = doc.hasFocus(); } catch (_) { framed = false; }
    }
    const back = refocusOf(doc, last);
    if (back) { try { back.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
    else if (!framed && editable(doc.activeElement)) { try { doc.activeElement.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
    try { return doc.execCommand(command) === true; } catch (_) { return false; }
  }

  const clock = () => (typeof performance === 'object' && performance && typeof performance.now === 'function' ? performance.now() : Date.now());

  /* Resolves true once the focus is in window `win`'s page, false after `ms`, or once `pressed()`, the time of the last
     press on the page, is not before `since`: the user's own press, not the focus coming back. */
  function focusBack(win, ms, { since = -Infinity, pressed = () => -Infinity, held = null, look = LOOK_MS } = {}) {
    return new Promise((resolve) => {
      let timer = null, end = null;
      const done = (yes) => {
        clearInterval(timer);
        clearTimeout(end);
        win.removeEventListener('focus', onFocus);
        resolve(yes);
      };
      const now = () => {
        if (pressed() >= since) return false;
        return focusedHere(win, held) ? true : null;
      };
      const onFocus = () => done(now() === true);
      const first = now();
      if (first !== null) { resolve(first); return; }
      win.addEventListener('focus', onFocus);
      timer = setInterval(() => { const n = now(); if (n !== null) done(n); }, look);
      end = setTimeout(() => done(false), ms);
    });
  }

  /* Listens on window `win` with document `doc`. `waitMs` is WAIT_MS; `done(command, ran)` hears what came of each. */
  function attach({ win, doc, waitMs = WAIT_MS, done = () => {} }) {
    let last = null;
    let pressedAt = -Infinity;
    let queue = Promise.resolve();
    const holding = holdingFrame(win);
    doc.addEventListener('focusin', () => {
      const el = doc.activeElement;
      if (el && el !== doc.body && el !== doc.documentElement) last = el;
    }, true);
    win.addEventListener('pointerdown', () => { pressedAt = clock(); }, true);
    win.addEventListener('message', (e) => {
      const m = (e && e.data) || {};
      if (m.type !== 'editHistory' || !COMMANDS.includes(m.command)) return;
      const since = clock();
      queue = queue.then(() => focusBack(win, waitMs, { since, pressed: () => pressedAt, held: holding.held })).then((here) => {
        const ran = here ? carryOut(doc, m.command, last, win) : false;
        done(m.command, here && ran);
      }).catch(() => {});
    });
  }

  return { COMMANDS, WAIT_MS, focusedHere, holdingFrame, refocusOf, editable, carryOut, focusBack, attach };
}));
