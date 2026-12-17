// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines of a file's change on a Claude Code page, on a call's row and on a request card, while the page is laid
 * out for a screen reader (its body has SPOKEN, as VS Code sets it), as the Claude Code panel's new look lays them out
 * then, so that each reads as one paragraph (claude-line-cut.css):
 *
 * - Each line is a paragraph (role="paragraph").
 * - An added or a removed line with a number, but not a whole file's line, has its number and sign in one part, the
 *   sign's (span.diff-sign.diff-n-sign), saying "<number> <sign> ".
 * - Any other line says its number with a space after it, and its sign with a space after it where it has one.
 *
 * Laid out otherwise, the lines are as media/chat.js draws them. media/chat.js lays out each change's lines with lay as
 * it draws them, and follow lays out again every change's lines on the page as SPOKEN comes or goes. The tests require
 * this file; the page loads it as window.ClaudeDiffSpoken before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeDiffSpoken = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SPOKEN = 'vscode-using-screen-reader';
  const JOINED = 'diff-n-sign';
  /* A change's lines, in rows of their own or in the cells of rows side by side. */
  const LINES = ':scope > .diff-row:is(.d-add, .d-del, .d-ctx), :scope > .diff-split > .diff-cell:is(.d-add, .d-del, .d-ctx)';

  /* Whether document `doc` is laid out for a screen reader. */
  const spokenIn = (doc) => !!(doc && doc.body && doc.body.classList && doc.body.classList.contains(SPOKEN));

  /* Gives line `line` back as media/chat.js drew it: its number and sign apart, each without a space after it. */
  function plain(doc, line) {
    line.removeAttribute('role');
    const sign = line.querySelector(':scope > .diff-sign');
    if (sign && sign.classList.contains(JOINED)) {
      const n = doc.createElement('span');
      n.className = 'diff-n';
      n.textContent = sign.dataset.number || '';
      sign.before(n);
      sign.classList.remove(JOINED);
      sign.textContent = sign.dataset.sign || '';
      delete sign.dataset.number;
      delete sign.dataset.sign;
      return;
    }
    const num = line.querySelector(':scope > .diff-n');
    if (num && num.dataset.number !== undefined) { num.textContent = num.dataset.number; delete num.dataset.number; }
    if (sign && sign.dataset.sign !== undefined) { sign.textContent = sign.dataset.sign; delete sign.dataset.sign; }
  }

  /* Lays out line `line` for a screen reader, `joins` whether its number and sign may be one part. */
  function spoken(line, joins) {
    plain(line.ownerDocument, line);
    line.setAttribute('role', 'paragraph');
    const num = line.querySelector(':scope > .diff-n');
    const sign = line.querySelector(':scope > .diff-sign');
    const number = num ? num.textContent : '';
    const mark = sign ? sign.textContent : '';
    if (joins && num && number && sign && !line.classList.contains('d-ctx')) {
      sign.dataset.number = number;
      sign.dataset.sign = mark;
      sign.classList.add(JOINED);
      sign.textContent = `${number} ${mark} `;
      num.remove();
      return;
    }
    if (num && number) { num.dataset.number = number; num.textContent = `${number} `; }
    if (sign && mark) { sign.dataset.sign = mark; sign.textContent = `${mark} `; }
  }

  /* Lays out the lines of a change's rows `list` (its .diff-rows) for a screen reader while document `doc` is laid out
     for one, else as they were drawn. */
  function lay(list, doc = list && list.ownerDocument) {
    if (!list || typeof list.querySelectorAll !== 'function') return;
    const on = spokenIn(doc);
    const joins = !list.classList.contains('whole-file');
    for (const line of list.querySelectorAll(LINES)) {
      if (on) spoken(line, joins); else plain(doc, line);
    }
  }

  /* Lays out every change's lines on the page of window `win` again as it comes to be laid out for a screen reader or
     stops being so. */
  function follow(win) {
    const doc = win.document;
    let was = spokenIn(doc);
    if (typeof win.MutationObserver === 'function' && doc.body) {
      new win.MutationObserver(() => {
        const now = spokenIn(doc);
        if (now === was) return;
        was = now;
        for (const list of doc.querySelectorAll(':is(.tool-diff.cc-row, .perm-diff.cc-card) > .diff-rows')) lay(list, doc);
      }).observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    }
    return { lay: (list) => lay(list, doc) };
  }

  return { SPOKEN, JOINED, spokenIn, lay, follow };
}));
