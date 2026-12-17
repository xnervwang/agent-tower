// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a failed command printed, in its box on a Claude Code or OpenCode page, a line at a time as the Claude Code
 * panel's new look draws it (media/claude-call-marks.css draws the lines): each line wraps onto the rows it needs, the
 * rows after its first set in under it as a kept command's output is (ClaudeOutLines.hang), and its last line that has
 * words is the failing one, in the error text's colour.
 *
 * shapes has no DOM, so the tests can require it. The pages load it as window.ClaudeShellFailure.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeShellFailure = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const outLines = () => (typeof self !== 'undefined' && self.ClaudeOutLines) || (typeof require === 'function' ? require('./claude-out-lines.js') : null);

  /* The lines of `text`, each with its hang and whether it is the failing one: the last line with words in it. */
  function shapes(text) {
    const OL = outLines();
    const lines = String(text || '').replace(/\n$/, '').split('\n');
    let last = lines.length - 1;
    while (last >= 0 && !lines[last].trim()) last -= 1;
    return lines.map((line, i) => ({ line, hang: OL ? OL.hang(line) : 2, failing: i === last }));
  }

  /* Draws `text` in the entry's box a line at a time, once for the same text. */
  function paint(entry, text) {
    const pre = entry.outPre;
    if (!pre) return;
    const key = String(text || '');
    if (entry.failLined === key && pre.firstElementChild && pre.firstElementChild.classList.contains('fail-line')) return;
    const doc = pre.ownerDocument;
    const list = shapes(key);
    pre.replaceChildren(...list.map((s, i) => {
      const span = doc.createElement('span');
      span.className = s.failing ? 'fail-line fail-last' : 'fail-line';
      if (s.hang !== 2) span.style.setProperty('--hang', `${s.hang}ch`);
      span.textContent = i === list.length - 1 ? s.line : `${s.line}\n`;
      return span;
    }));
    entry.failLined = key;
  }

  return { shapes, paint };
}));
