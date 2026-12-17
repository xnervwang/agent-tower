// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A unified diff a listing command printed (git diff, git show, git log -p), in its box on a Claude Code or OpenCode
 * page as the Claude Code panel's new look draws it (media/chat.js showOutput; claude-out-diff.css):
 *
 *   kinds()  each line's kind: a line a hunk adds, removes or keeps (`added`, `removed`, `same`), and the lines that
 *            name the file and the hunk (`about`); none for an output with no hunk, or a diff of words.
 *   fold()   a diff of one file longer than FOLD_PAST lines whose first change comes FIRST_CHANGE lines or more in:
 *            its first line, then a count of the lines naming the file and the hunk ("4 more lines"), then the hunk
 *            from the line before its first change; as a fold over the middle of the output, which a press of the
 *            count unfolds whole. A diff whose hunk is longer than that leaves it to the page's own fold.
 *   paint()  marks the lines the box draws with their kind (data-diff-line) and sets apart the sign of a line of a
 *            hunk (span.diff-sign), the room its words wrap under after the sign and the spaces they start with
 *            (--hang), and marks the box's text `out-diff` while it shows such a line, which then reaches the box's edges;
 *            in a line removed or added that looks like one added or removed next to it, the characters it changed
 *            (span.diff-word, as the page marks them in a change's lines: ClaudeCardDiff.marksOf).
 *   marked() those characters of each line, by index.
 *
 * kinds() and fold() work on text alone, so the tests can require this file; the pages load it as
 * window.ClaudeOutDiff before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeOutDiff = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* A hunk's head, with the counts of the lines it removes and adds; and a line naming the file a hunk belongs to. */
  const HUNK = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/;
  const ABOUT = /^(?:diff|index|---|\+\+\+|(?:old|new|new file|deleted file) mode|(?:dis)?similarity|rename|copy) /;
  const SIGNS = new Map([['+', 'added'], ['-', 'removed']]);
  /* A diff of words rather than of lines. */
  const WORDS = /--(?:word-diff|color-words)/;
  /* A diff's head folds once the diff has at least FOLD_PAST lines and its first change is at least FIRST_CHANGE lines
     in; up to SPARE lines past what a fold shows are shown as they are, and SHOWN lines of the hunk show after its
     first change.
     */
  const FOLD_PAST = 8;
  const FIRST_CHANGE = 5;
  const SPARE = 3;
  const SHOWN = 5;
  /* How long a line and the one it is paired with are at most for the characters it changed to be marked. */
  const MARKED_MOST = 500;

  /* The kinds of `lines`, the output of `command`: an array with one for each line of a hunk or about one (holes for
     the others), or null for an output with no hunk or a diff of words. */
  function kinds(command, lines) {
    if (WORDS.test(String(command || '')) || !lines.some((l) => l.startsWith('@@ -'))) return null;
    const out = [];
    let takes = 0;
    let gives = 0;
    lines.forEach((line, at) => {
      if ((line[0] === '-' ? takes : line[0] === '+' ? gives : takes + gives) > 0 && /^(?:[ +\\-]|$)/.test(line)) {
        takes -= /^[+\\]/.test(line) ? 0 : 1;
        gives -= /^[-\\]/.test(line) ? 0 : 1;
        out[at] = SIGNS.get(line[0]) || 'same';
        return;
      }
      const m = HUNK.exec(line);
      takes = m ? Number(m[1] === undefined ? 1 : m[1]) : 0;
      gives = m ? Number(m[2] === undefined ? 1 : m[2]) : 0;
      for (let i = at; m && !out[i] && (i === at || ABOUT.test(lines[i] || '')); i--) out[i] = 'about';
    });
    return out;
  }

  /* The fold of `text`, the output of `command`, that keeps a diff's first line and its hunk in sight and folds the
     lines about the file between them: { head, hidden, rest, tail, total, diff: true }, as the page draws a fold over
     the middle, or `base`, the page's own fold, for any other output. */
  function fold(command, text, base) {
    const lines = String(text == null ? '' : text).split('\n');
    const k = kinds(command, lines);
    if (!k || lines.length <= FOLD_PAST) return base;
    const hunk = lines.findIndex((l) => l.startsWith('@@ -'));
    const first = lines.findIndex((_, i) => k[i] !== (i > hunk ? 'same' : 'about'));
    const named = lines.findIndex((l) => /^(?:index|---) /.test(l));
    const files = lines.slice(0, hunk).map((l) => /^diff --git /.test(l));
    if (!(k[first] === 'added' || k[first] === 'removed') || first < FIRST_CHANGE || files.lastIndexOf(true) !== 0 || !(named > 0 && named < Math.min(hunk, SHOWN + 2))) return base;
    const from = named;
    const to = first - (lines[first - 1] && lines[first - 1].trim() ? 1 : 0);
    const shown = to + SHOWN - 1;
    if (lines.length > shown + SPARE) return base;
    return { head: lines.slice(0, from).join('\n'), hidden: to - from, rest: lines.slice(from, to).join('\n'), tail: lines.slice(to).join('\n'), total: lines.length, diff: true };
  }

  /* The indexes of the output's lines the box draws for `fold` (fold(), the page's own, or null for all of them) of an
     output of `total` lines, in the order it draws them. */
  function drawn(fold, total) {
    if (!fold) return [...Array(total).keys()];
    const head = fold.head === '' ? 0 : String(fold.head).split('\n').length;
    if (typeof fold.tail !== 'string') return [...Array(head).keys()];
    const tail = String(fold.tail).split('\n').length;
    return [...Array(head).keys(), ...Array.from({ length: tail }, (_, i) => total - tail + i)];
  }

  /* For each removed or added line of `lines`, by index, the characters it changed against the line it is paired with:
     { index: [[start, end], ...] } of the line's words after its sign, as `marksOf` (ClaudeCardDiff.marksOf) gives them
     for rows { k, t }; git's "No newline at end of file" note is not counted as a row, and a line over MARKED_MOST
     characters, or paired with one, has none. */
  function marked(lines, k, marksOf) {
    const out = new Map();
    if (!k || typeof marksOf !== 'function') return out;
    const at = lines.map((l, i) => i).filter((i) => !lines[i].startsWith('\\'));
    const rows = at.map((i) => ({ k: k[i] === 'added' ? '+' : k[i] === 'removed' ? '-' : ' ', t: lines[i].slice(1) }));
    for (const [j, ranges] of marksOf(rows)) {
      if (rows[j].t.length <= MARKED_MOST) out.set(at[j], ranges);
    }
    return out;
  }

  /* Marks the lines the page drew in `pre` (span.out-line, in order) with the kinds of the output's `lines` (kinds()),
     folded as `fold` says; a line of a hunk has its sign in span.diff-sign and --hang, the room its words wrap under,
     as the panel's: five characters and the spaces they start with, eight at most, a tab two; `pre` is out-diff while
     it holds such a line; the characters a line changed (marked(), with `marksOf`) are in span.diff-word. Takes the
     marks away for `k` null. */
  function paint(pre, lines, k, fold, marksOf) {
    if (!pre) return;
    const spans = [...pre.children].filter((c) => c.classList.contains('out-line'));
    const at = drawn(fold, lines.length);
    const words = spans.some((s) => s.hasAttribute('data-diff-line')) ? null : marked(lines, k, marksOf);
    pre.classList.toggle('out-diff', !!k && spans.some((_, i) => k[at[i]] && k[at[i]] !== 'about'));
    spans.forEach((span, i) => {
      const kind = k ? k[at[i]] : undefined;
      if (!kind) {
        if (span.hasAttribute('data-diff-line')) span.removeAttribute('data-diff-line');
        return;
      }
      if (span.getAttribute('data-diff-line') !== kind) span.setAttribute('data-diff-line', kind);
      if (kind === 'about' || span.querySelector('.diff-sign')) return;
      const text = span.textContent;
      const said = text.slice(1).replace(/\n$/, '');
      const lead = said.slice(0, said.search(/[^ \t]|$/)).replace(/\t/g, '  ').length;
      span.style.setProperty('--hang', `${Math.min(lead, 8) + 5}ch`);
      const doc = span.ownerDocument;
      const sign = doc.createElement('span');
      sign.className = 'diff-sign';
      sign.textContent = text[0];
      const parts = [];
      let from = 0;
      for (const [a, b] of (words && words.get(at[i])) || []) {
        if (a > from) parts.push(said.slice(from, a));
        const word = doc.createElement('span');
        word.className = 'diff-word';
        word.textContent = said.slice(a, b);
        parts.push(word);
        from = b;
      }
      parts.push(text.slice(1 + from));
      span.replaceChildren(sign, ...parts.filter((p) => p !== ''));
    });
  }

  return { kinds, fold, drawn, marked, paint, FOLD_PAST, FIRST_CHANGE, MARKED_MOST };
}));
