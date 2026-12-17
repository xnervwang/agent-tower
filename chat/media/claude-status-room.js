// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room a row's words at its right keep at the end of its folder's first line, on a Claude Code page, where the folder
 * is written whole from the root (a file outside the conversation's folders), as the Claude Code panel's new look keeps
 * it (claude-whole-folder.css lays the row out with it). chat.js paints it in fill() once the row's state has its words;
 * the tests require this file; the page loads it as window.ClaudeStatusRoom before chat.js.
 *
 * - The room is the row's --status-room, in the em of the row's small words: the width of those words with each figure
 *   a nought, measured at 11px in their own font and written in em, as the panel measures them.
 * - A Read's lines ("lines 1-5", "line 7"): that width and 4px, and at least 6em.
 * - An edit's, a write's or a notebook edit's words (a change's counts, Failed, how the call ended): the widest words the
 *   row has shown, an em more where they are a pill, the small icon more where an arrow follows them, and 12px.
 * - Any other words: 6em, as the panel leaves them, or their width and 4px (an em more for a pill) where that is more.
 * - None where the folder is not whole or shows nothing, or the row has no words at its right: the sheet's 6em then.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeStatusRoom = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const VAR = '--status-room';
  /* The panel's small icon: 1px less than the chat's text, rounded down to an even size, between 10px and 24px. */
  const ICON = 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)';
  /* The size the words are measured at. */
  const AT = 11;
  const LINES = /^lines? \d+(?:-\d+)?$/;
  /* A Claude Code tool's name or an OpenCode one's, which is in lower case. */
  const READ = /^Read$/i;
  const CHANGES = /^(?:Edit|MultiEdit|Write|NotebookEdit)$/i;

  /* Width `em` written as the panel writes it: two decimals. */
  const ems = (em) => `${(Math.max(0, Number(em) || 0)).toFixed(2)}em`;

  /* The room for the words of a row of tool `tool`: `words` as they show, `em` their width, `said` the widest the row has
     shown (a change's row), `pill` whether they are a pill, `arrow` whether an arrow follows them. '' for no words. */
  function roomOf(o = {}) {
    const words = typeof o.words === 'string' ? o.words.trim() : '';
    if (!words) return '';
    if (READ.test(String(o.tool || '')) && LINES.test(words)) return `max(6em, ${ems(o.em)} + 4px)`;
    if (CHANGES.test(String(o.tool || ''))) return `calc(${ems(Math.max(o.said || 0, o.em || 0))} + ${o.pill ? 1 : 0}em + ${o.arrow ? ICON : '0px'} + 12px)`;
    return `max(6em, ${ems(o.em)} + ${o.pill ? 1 : 0}em + 4px)`;
  }

  /* The width of `text` in em, each figure a nought, in font family `family`, measured on a canvas of document `doc`;
     about .55em a character where there is no canvas. */
  let ctx = null;
  let ctxFamily = '';
  function widthEm(text, family, doc) {
    const t = String(text || '').replace(/\d/g, '0');
    try {
      if (!ctx) { const c = doc && doc.createElement('canvas'); ctx = c && c.getContext ? c.getContext('2d') : null; ctxFamily = ''; }
      if (ctx && ctxFamily !== family) { ctx.font = `${AT}px ${family}`; ctxFamily = family; }
      if (ctx) return Math.round(ctx.measureText(t).width / AT * 100) / 100;
    } catch (_) { /* no canvas */ }
    return t.length * 0.55;
  }

  /* Row `entry`'s room (its head, its folder, its state, as chat.js keeps them) for call `item`, written on the head; the
     widest words of a change's row and whether they were a pill or had an arrow kept on the entry, as the panel keeps
     them for as long as the row is drawn. `measure(text, state)` gives a width in em (widthEm by default). */
  function paint(entry, item, measure) {
    if (!entry || !entry.head || !entry.state) return;
    const head = entry.head;
    const state = entry.state;
    const dir = entry.dir;
    const words = state.textContent || '';
    const whole = !!dir && !dir.hidden && dir.hasAttribute('data-whole');
    const tool = item && typeof item.name === 'string' ? item.name : '';
    const em = whole && words.trim() ? (measure || ((t, s) => widthEm(t, getComputedStyle(s).fontFamily, s.ownerDocument)))(words, state) : 0;
    const cls = state.classList;
    let seen = {
      said: em,
      pill: cls.contains('ef-word') || cls.contains('declined') || (!!item && item.state === 'aborted'),
      arrow: cls.contains('ended-fold') || (!!entry.diffBox && !entry.diffBox.hidden && !!entry.change),
    };
    if (em && CHANGES.test(tool)) {
      const k = entry.statusRoom || seen;
      seen = { said: Math.max(k.said, em), pill: k.pill || seen.pill, arrow: k.arrow || seen.arrow };
      entry.statusRoom = seen;
    }
    const room = whole ? roomOf({ tool, words, em, ...seen }) : '';
    if (room) { if (head.style.getPropertyValue(VAR) !== room) head.style.setProperty(VAR, room); }
    else if (head.style.getPropertyValue(VAR)) head.style.removeProperty(VAR);
  }

  return { roomOf, widthEm, paint, VAR, ICON };
}));
