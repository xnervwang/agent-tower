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
 * - A line's code is not coloured by its kinds, as text alone with its changed words marked, unless the change's lines
 *   hold words of a script written right to left (RIGHT_TO_LEFT).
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
  /* Words of a script written right to left, as the panel tells them: Hebrew, Arabic and the scripts after them. */
  const RTL = '[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc\\u{10800}-\\u{10fff}\\u{1e800}-\\u{1efff}]+';
  const RIGHT_TO_LEFT = new RegExp(`(${RTL}(?:[,.!?]? ${RTL})*)`, 'u');
  /* A piece of a line's code in the colour of its kind (claude-card-diff.js). */
  const KIND = '[class^="cc-code-"], [class*=" cc-code-"]';
  /* Each line's code as it was drawn in colour, by its element, while it shows as text alone. */
  const coloured = new WeakMap();

  /* Whether document `doc` is laid out for a screen reader. */
  const spokenIn = (doc) => !!(doc && doc.body && doc.body.classList && doc.body.classList.contains(SPOKEN));

  /* Shows code `code` as text alone, keeping what it was drawn as; gives it back as drawn when `on` is false. */
  function asText(code, on) {
    if (!code) return;
    const was = coloured.get(code);
    if (!on) {
      if (was) { code.replaceChildren(...was); coloured.delete(code); }
      return;
    }
    if (was || !code.querySelector(KIND)) return;
    coloured.set(code, Array.from(code.childNodes).map((n) => n.cloneNode(true)));
    for (let k = code.querySelector(KIND); k; k = code.querySelector(KIND)) k.replaceWith(...Array.from(k.childNodes));
    code.normalize();
  }

  /* Gives line `line` back as media/chat.js drew it: its number and sign apart, each without a space after it, its code
     in colour. */
  function plain(doc, line) {
    line.removeAttribute('role');
    asText(line.querySelector(':scope > .diff-text'), false);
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

  /* Lays out line `line` for a screen reader, `joins` whether its number and sign may be one part, `text` whether its
     code shows as text alone. */
  function spoken(line, joins, text) {
    plain(line.ownerDocument, line);
    line.setAttribute('role', 'paragraph');
    if (text) asText(line.querySelector(':scope > .diff-text'), true);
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
    const lines = Array.from(list.querySelectorAll(LINES));
    const text = on && !lines.some((l) => RIGHT_TO_LEFT.test(String((l.querySelector(':scope > .diff-text') || {}).textContent || '')));
    for (const line of lines) {
      if (on) spoken(line, joins, text); else plain(doc, line);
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

  return { SPOKEN, JOINED, RIGHT_TO_LEFT, spokenIn, lay, follow };
}));
