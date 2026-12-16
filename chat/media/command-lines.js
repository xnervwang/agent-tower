// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command on a Claude Code or OpenCode request card, laid out as the Claude Code panel's new look lays out a command
 * in its box (media/command-lines.css draws it):
 *
 *   lines   each line of the command is a block of its own (`cmd-line`), its words 2ch in from the box's padding: the
 *           box's "$" sits in those 2ch of the first line, and a hooked arrow in those of every line a long line wraps
 *           onto
 *   words   a short word with a hyphen in it (an option such as --max-count, a file such as notes-2.txt) is one unbroken
 *           run (`cmd-word`), so that a line wraps between words and not at a hyphen
 *   steps   a line that chains commands with &&, || or |, or after a ;, is split into its steps (`cmd-step`), each with
 *           the shortest of STEP_WIDTHS that holds it (`data-up-to`): a step as many characters long as that is kept on
 *           one line while the line is wider, so that a line wraps between steps first; the && or | that starts a step
 *           stays with the short word after it
 *   too wide  an unbroken run wider than the box would run past its side: the box then carries `data-too-wide`, and
 *           its words and steps wrap as the rest of the line does, worked out again whenever the box changes size or
 *           the page's fonts do
 *   read out  while VS Code reads the page out for a screen reader (the page's `vscode-using-screen-reader` class), the
 *           box holds the command as it is, one run of text, and is laid out again as soon as that changes
 *   odd     a character that does not show as what it is (media/command-odd.js) is in a box of its own (`cmd-odd`), and
 *           its line is not split into steps; the card then says that the command has unusual characters, in words for
 *           a screen reader that show while the page is read out (`cmd-caution`, before the box; media/command-odd.css)
 *
 * Only a line's first SHAPED_CHARS characters are split into words, a line longer than that has no steps, and the lines
 * after the first SHAPED_LINES are left whole, as on the panel. A Codex page keeps its own command box.
 *
 * lineParts has no DOM, so the tests can require it. The pages load the file as window.CommandLines.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CommandLines = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const STEP_WIDTHS = Object.freeze([16, 20, 24, 28, 32, 36, 40, 48, 56, 80]);
  const SHAPED_CHARS = 500;
  const SHAPED_LINES = 200;
  /* The longest word kept unbroken, and the longest word kept with the && or | before it. */
  const WORD_MAX = 18;
  const LEAD_MAX = 14;
  /* The odd characters of a line (media/command-odd.js), none without it. */
  const Odd = typeof module === 'object' && module.exports ? require('./command-odd.js') : (typeof self !== 'undefined' ? self : {}).CommandOdd;
  /* The runs of odd characters in `line`: past Odd.MOST of them the rest is one run, and on a line not `shaped` all
     from the first is one. */
  const oddRanges = (line, shaped) => (Odd ? Odd.oddRanges(line, shaped ? Odd.MOST : 0) : []);
  /* What a card says of a command with odd characters in it. */
  const UNUSUAL = 'The command has unusual characters.';

  const printable = (s) => /^[!-~]+$/.test(s);
  /* The words of `text` (its first SHAPED_CHARS characters): runs of plain text, and each word of 2 to WORD_MAX
     printable characters with a hyphen in it as { word }. */
  function wordParts(text) {
    const head = text.slice(0, SHAPED_CHARS);
    const out = [];
    let plain = '';
    for (const piece of head.split(/(\s+)/)) {
      if (piece.length >= 2 && piece.length <= WORD_MAX && piece.includes('-') && printable(piece)) {
        if (plain) out.push({ text: plain });
        plain = '';
        out.push({ word: piece });
      } else plain += piece;
    }
    plain += text.slice(SHAPED_CHARS);
    if (plain) out.push({ text: plain });
    return out;
  }

  /* Whether the backslash at line[i] escapes a character: one follows it that does not end a line. */
  const escapes = (line, i) => i + 1 < line.length && !/[\n\r\u2028\u2029]/.test(line[i + 1]);
  /* Where `line` splits into steps: [start, end] of each run of spaces between two of them, outside quotes and
     escapes. A run after a word and before "&& ", "|| " or "| " is one; so is a run after a ; that no backslash escapes,
     before more of the line. */
  function stepGaps(line) {
    const gaps = [];
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === "'") {
        const end = line.indexOf("'", i + 1);
        if (end > 0) { i = end + 1; continue; }
      } else if (ch === '"') {
        /* A backslash escapes the character after it, unless that ends a line: then the quote is not closed. */
        let j = i + 1;
        while (j < line.length && line[j] !== '"' && (line[j] !== '\\' || escapes(line, j))) j += line[j] === '\\' ? 2 : 1;
        if (line[j] === '"') { i = j + 1; continue; }
      } else if (ch === '\\') {
        if (escapes(line, i)) { i += 2; continue; }
      } else if (ch === ' ') {
        let end = i;
        while (line[end] === ' ') end++;
        const rest = line.slice(end);
        const beforeOp = i > 0 && /\S/.test(line[i - 1]) && /^(&&|\|\|?) /.test(rest);
        const afterSemicolon = i > 1 && line[i - 1] === ';' && line[i - 2] !== '\\' && /^\S/.test(rest);
        if (beforeOp || afterSemicolon) { gaps.push([i, end]); i = end; continue; }
      }
      i++;
    }
    return gaps;
  }

  /* The steps of `line` as { step, lead, parts } with the plain gaps between them, or null for a line of one step or
     one longer than SHAPED_CHARS. `step` is the shortest of STEP_WIDTHS at least the step's length (null for a longer
     step or one with characters outside printable ASCII); `lead` the && or | that starts it with the short word after. */
  function stepParts(line) {
    if (line.length > SHAPED_CHARS) return null;
    const gaps = stepGaps(line);
    if (!gaps.length) return null;
    const out = [];
    let from = 0;
    for (const gap of [...gaps, null]) {
      const text = line.slice(from, gap ? gap[0] : line.length);
      const fits = /^[ -~]*$/.test(text) ? STEP_WIDTHS.find((n) => text.length <= n) : undefined;
      const lead = (new RegExp(`^(?:&&|\\|\\|?) (?:[!-~]{1,${LEAD_MAX}}(?!\\S)|[!-~])`).exec(text) || [''])[0];
      out.push({ step: fits === undefined ? null : fits, lead, parts: wordParts(text.slice(lead.length)) });
      if (gap) out.push({ text: line.slice(gap[0], gap[1]) });
      from = gap ? gap[1] : line.length;
    }
    return out;
  }

  /* The parts of `line` with odd characters in it: each run of them as { odd }, the text between them in words (as
     plain text on a line past the first SHAPED_LINES, where all from the first odd character on is one run); null for
     a line without any. */
  function oddParts(line, shaped) {
    const runs = oddRanges(line, shaped);
    if (!runs.length) return null;
    const out = [];
    let from = 0;
    for (const [start, end] of runs) {
      const plain = line.slice(from, start);
      if (shaped) out.push(...wordParts(plain));
      else if (plain) out.push({ text: plain });
      out.push({ odd: line.slice(start, end) });
      from = end;
    }
    out.push(...wordParts(line.slice(from)));
    return out;
  }

  /* The lines of `command` as { text, chain, parts }: `parts` its steps and the gaps between them for a line that
     chains commands (`chain`), else its words; a line with odd characters in it its words and those characters, never
     its steps (oddParts); a line past the first SHAPED_LINES is one plain run but for its odd characters. */
  function lineParts(command) {
    const text = typeof command === 'string' ? command : String(command == null ? '' : command);
    return text.split('\n').map((line, n) => {
      const odd = oddParts(line, n < SHAPED_LINES);
      if (odd) return { text: line, chain: false, parts: odd };
      if (n >= SHAPED_LINES) return { text: line, chain: false, parts: line ? [{ text: line }] : [] };
      const steps = stepParts(line);
      return { text: line, chain: !!steps, parts: steps || wordParts(line) };
    });
  }

  /* ---------- the box on the page ---------- */

  /* Whether an unbroken run in `box` is wider than its words' room: worked out with the runs unbroken, so that a box
     that has become wide enough loses the mark. Each line is measured against its own width, which ends where the
     words' room does: the box may keep padding at its right, which a run can reach into without the box itself
     overflowing, where the panel's box keeps the gutter of its scrollbar instead. */
  function markTooWide(box) {
    box.removeAttribute('data-too-wide');
    const over = (e) => e.scrollWidth - e.clientWidth > 1;
    box.toggleAttribute('data-too-wide', over(box) || Array.prototype.some.call(box.children, over));
  }
  /* Whether VS Code reads page `doc` out for a screen reader. */
  const readOut = (doc) => !!(doc && doc.body && doc.body.classList && doc.body.classList.contains('vscode-using-screen-reader'));
  /* The boxes shown, each worked out again when it changes size, and all of them when the page's root changes its
     style (as VS Code sets the editor's font size there) or its body its classes (as VS Code sets the theme and the
     screen reader's there); a box is laid out again once the screen reader's class has changed. A box no longer on the
     page is let go. */
  const shown = new Set();
  let sizes = null;
  let fonts = null;
  const letGo = (box) => { shown.delete(box); if (sizes) sizes.unobserve(box); };
  function prune() { for (const box of [...shown]) if (!box.isConnected) letGo(box); }
  function again() {
    prune();
    for (const box of [...shown]) {
      const had = filled.get(box);
      if (had && had.read !== readOut(box.ownerDocument)) fill(box, had.command);
      else markTooWide(box);
    }
  }
  function watch(box) {
    const doc = box.ownerDocument;
    const win = doc && doc.defaultView;
    prune();
    if (win && typeof win.ResizeObserver === 'function') {
      if (!sizes) sizes = new win.ResizeObserver((seen) => { for (const e of seen) { if (e.target.isConnected) markTooWide(e.target); else letGo(e.target); } });
      if (!fonts && typeof win.MutationObserver === 'function') {
        fonts = new win.MutationObserver(again);
        fonts.observe(doc.documentElement, { attributeFilter: ['style'] });
        if (doc.body) fonts.observe(doc.body, { attributeFilter: ['class'] });
      }
      if (!shown.has(box)) { shown.add(box); sizes.observe(box); }
    }
    markTooWide(box);
  }

  /* What `box` holds: the command it was last filled with, whether it was read out then, and its first line, so that
     painting the same command again leaves the box as it is. */
  const filled = new WeakMap();
  function append(doc, into, parts) {
    for (const p of parts) {
      if (p.word !== undefined) {
        const w = doc.createElement('span');
        w.className = 'cmd-word';
        w.textContent = p.word;
        into.append(w);
      } else if (p.step !== undefined) {
        const s = doc.createElement('span');
        s.className = 'cmd-step';
        if (p.step !== null) s.dataset.upTo = String(p.step);
        if (p.lead) append(doc, s, [{ word: p.lead }]);
        append(doc, s, p.parts);
        into.append(s);
      } else if (p.odd !== undefined) {
        const o = doc.createElement('span');
        o.className = 'cmd-odd';
        o.dataset.odd = '';
        o.textContent = p.odd;
        into.append(o);
      } else into.append(doc.createTextNode(p.text));
    }
  }
  /* The card's words before `box` while `command` has odd characters in it (UNUSUAL); none once it has none. A screen
     reader hears them as the rest of the card, which comes in the page's live log; command-odd.css shows them only
     while the page is read out, and only before a command's box that shows. */
  function caution(box, command) {
    const had = box.previousElementSibling && box.previousElementSibling.classList.contains('cmd-caution') ? box.previousElementSibling : null;
    const odd = !!Odd && Odd.hasOdd(command);
    if (!odd) {
      if (had) had.remove();
      return;
    }
    if (had) return;
    const words = box.ownerDocument.createElement('div');
    words.className = 'cmd-caution';
    words.dataset.caution = '';
    words.textContent = UNUSUAL;
    box.before(words);
  }
  /* Fills `box` with `command`, a block for each of its lines (lineParts), or the command as it is while the page is
     read out, and keeps its `data-too-wide` and the card's words on odd characters (caution) up to date. */
  function fill(box, command) {
    const doc = box.ownerDocument;
    const read = readOut(doc);
    const had = filled.get(box);
    caution(box, command);
    if (had && had.command === command && had.read === read && had.first && had.first === box.firstChild) { watch(box); return; }
    if (read) box.textContent = command;
    else {
      box.replaceChildren(...lineParts(command).map((line) => {
        const d = doc.createElement('div');
        d.className = line.chain ? 'cmd-line cmd-chain' : 'cmd-line';
        d.setAttribute('role', 'none');
        append(doc, d, line.parts);
        /* An empty line holds a break, which a caret can be put before and which reads back as the empty line once
           the box is typed in (media/claude-command-edit.js). */
        if (!line.text) d.append(doc.createElement('br'));
        return d;
      }));
    }
    filled.set(box, { command, read, first: box.firstChild });
    watch(box);
  }

  return { lineParts, wordParts, stepParts, oddParts, fill, markTooWide, STEP_WIDTHS, SHAPED_CHARS, SHAPED_LINES, WORD_MAX, UNUSUAL };
}));
