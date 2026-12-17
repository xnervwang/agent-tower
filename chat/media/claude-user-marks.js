// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lists and the fenced code in a message you typed, as the Claude Code panel's new look draws such a message: its
 * words stay as you typed them, every character kept, and only these parts are drawn another way. Logic only, no DOM:
 * the tests require it, and the page loads it as window.ClaudeUserMarks before chat.js, which draws the parts
 * (userWords, claude-user-marks.css).
 *
 * - shapes(text, knows): the parts of `text` in order, each { shape, start, end } over it:
 *   - 'bullet': the - or * a list item starts with, drawn as a dot;
 *   - 'block': fenced code, from its opening fence to the end of its closing one. `body` is [from, to] of its lines from
 *     the first to the last that are not blank, `lang` the language its fence names ('' for none) at `langAt`, and
 *     `first` is set when nothing but white space comes before the block.
 *   `knows(id)` says whether a fence's language is one the panel has a name for; fenced code whose fence names another
 *   is left as it is typed.
 *
 * The panel leaves all the fenced code of a message as typed when a fence is not closed, when a closing fence has words
 * after it, or when a line outside the code has a fence in it that opens nothing; and it draws no list in a message with
 * a line that starts like a patch's (+ or @@) or opens a comment block (a slash and a star). It draws a list only
 * outside the fenced code.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeUserMarks = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* At most this many of each kind of part. */
  const MOST = 200;
  /* What stands for a character of fenced code while the list items are looked for, one for one. */
  const HIDDEN = '\ufffc';

  /* The fence a line is: up to 12 spaces or tabs, three backquotes or more and at most one space, then the rest of the
     line without a backquote; { ticks, info } with the rest trimmed, or null. */
  function fenceOf(line) {
    const m = /^[ \t]{0,12}(`{3,}) ?([^`]*)$/.exec(line);
    return m ? { ticks: m[1].length, info: m[2].trim() } : null;
  }
  /* Whether a line holds an odd number of runs of three backquotes, so that one of them opens or closes nothing. */
  const oddFence = (line) => line.split('```').length % 2 === 0;
  /* A line of a quote. */
  const quoted = (line) => /^ {0,3}>/.test(line);

  function blocks(s, knows) {
    if (!s.includes('`')) return [];
    const lead = s.search(/\S/);
    const out = [];
    /* The fence the block being read opened with ({ at, ticks, lang }), and whether a quote has opened a fence of its
       own that it has not closed. */
    let open = null;
    let inQuote = false;
    let at = 0;
    for (const line of s.split('\n')) {
      const end = at + line.length;
      const fence = fenceOf(line);
      if (open) {
        if (fence && fence.ticks >= open.ticks) {
          if (fence.info) return [];
          const head = s.indexOf('\n', open.at);
          const inner = s.slice(head, at);
          if (inner.trim() && (open.lang === '' || knows(open.lang))) {
            const from = s.lastIndexOf('\n', head + inner.search(/\S/)) + 1;
            const to = s.indexOf('\n', head + inner.trimEnd().length) + 1;
            out.push({ shape: 'block', start: open.at, end, body: [from, to], lang: open.lang,
              langAt: open.lang ? s.indexOf(open.lang, open.at) : open.at, first: open.at <= lead });
          }
          open = null;
        }
      } else if (fence && !inQuote) open = { at, ticks: fence.ticks, lang: fence.info };
      else if (quoted(line)) { if (oddFence(line)) inQuote = !inQuote; }
      else if (oddFence(line) || inQuote) return [];
      at = end + 1;
    }
    return open ? [] : out.slice(0, MOST);
  }

  function bullets(s) {
    /* The text with each character of its fenced code, and the line breaks inside it, hidden, so that a list item is
       found only outside the code; a fence on a line of words hides the rest from it on. */
    let seen = '';
    let ticks = 0;
    for (const line of s.split('\n')) {
      const fence = fenceOf(line);
      let keep = line.length;
      if (ticks > 0) {
        keep = 0;
        if (fence && fence.ticks >= ticks && fence.info === '') ticks = 0;
      } else if (fence || (oddFence(line) && !quoted(line))) {
        ticks = Math.max(fence ? fence.ticks : 0, 3);
        keep = line.indexOf('```');
      }
      seen += line.slice(0, keep).padEnd(line.length, HIDDEN) + (ticks > 0 ? HIDDEN : '\n');
    }
    if (/^(?:\+(?!\d)|@@ |[ \t]*\/\*)/m.test(seen)) return [];
    const out = [];
    for (const m of seen.matchAll(/^([ \t]*)[-*] /gm)) {
      if (out.length >= MOST) break;
      const start = m.index + m[1].length;
      out.push({ shape: 'bullet', start, end: start + 1 });
    }
    return out;
  }

  function shapes(text, knows) {
    const s = String(text == null ? '' : text);
    const known = typeof knows === 'function' ? knows : () => false;
    return [...blocks(s, known), ...bullets(s)].sort((a, b) => a.start - b.start);
  }

  return { shapes };
}));
