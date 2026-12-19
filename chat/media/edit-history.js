// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page's side of Undo and Redo from VS Code's Edit menu and the Command Palette while its chat tab is in front
 * (src/host/menu-undo.js). Asked { type: 'editHistory', id, command }, the page answers { type: 'editHistoryDone', id,
 * mine }, `mine` being whether the focus is its own, and when it is carries the command out as VS Code does in a webview
 * that has the focus: where nothing on the page has the focus and no words are selected, the element that had it last
 * takes it again, then the document runs the command (execCommand). Undo after words typed in the message box takes
 * them back there; with the focus on something else of the page it does what it does in the panels' pages.
 *
 * The focus is the page's while its frame has it, or the frame of VS Code that holds it does: closing the menu or the
 * palette gives the focus back to that frame, and the page's own frame takes it again only later.
 * The page loads it as window.EditHistory before chat.js, which attaches it; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditHistory = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const COMMANDS = Object.freeze(['undo', 'redo']);

  /* Whether the focus is in window `win`'s page: its frame has it, or the frame that holds the page does. */
  function focusedHere(win) {
    try { if (win.document.hasFocus()) return true; } catch (_) { /* no document */ }
    try { return !!win.parent && win.parent !== win && win.parent.document.hasFocus() === true; } catch (_) { return false; }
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

  /* Carries `command` out in `doc`, `last` the element that had the focus last. The element with the focus takes the
     frame's focus too, which closing the menu or the palette left with VS Code's frame, so typing goes on there. */
  function carryOut(doc, command, last, framed) {
    const back = refocusOf(doc, last);
    if (back) { try { back.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
    else if (!framed && editable(doc.activeElement)) { try { doc.activeElement.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
    try { return doc.execCommand(command) === true; } catch (_) { return false; }
  }

  /* Listens on window `win` with document `doc`, answering through post(message). */
  function attach({ win, doc, post }) {
    let last = null;
    doc.addEventListener('focusin', () => {
      const el = doc.activeElement;
      if (el && el !== doc.body && el !== doc.documentElement) last = el;
    }, true);
    win.addEventListener('message', (e) => {
      const m = (e && e.data) || {};
      if (m.type !== 'editHistory') return;
      const mine = COMMANDS.includes(m.command) && focusedHere(win);
      let framed = false;
      try { framed = doc.hasFocus(); } catch (_) { framed = false; }
      if (mine) carryOut(doc, m.command, last, framed);
      post({ type: 'editHistoryDone', id: m.id, mine });
    });
  }

  return { COMMANDS, focusedHere, refocusOf, editable, carryOut, attach };
}));
