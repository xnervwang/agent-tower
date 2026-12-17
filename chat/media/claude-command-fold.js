// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long shell command of one line in its call's box on a Claude Code or OpenCode page, folded as the Claude Code
 * panel's new look folds it (media/claude-command-fold.css; chat.js calls paint as it writes a shell call's box):
 *
 * - A command of one line longer than LONG characters shows its first ROWS rows of the box, the last of them ending in
 *   "…" (`cmd-folds` on the box, `--rows` on its command).
 * - Once the box is laid out, the rows the whole command takes are counted (rowsOf): one row more than it shows is shown
 *   too (`--spare`); more than that puts a row under the command, Show more where its words start and Open in editor
 *   at the right (footOf).
 * - Show more shows STEP rows more at its first press, then 3 STEP, 7 STEP... in all (shownRows); while some of the
 *   command is still hidden Show less is beside it, and once all of it shows Show less alone folds it again.
 * - Open in editor opens the command in an editor, as a click on its words does while some of it is hidden (chat.js
 *   partOpens).
 *
 * Its functions but paint and clear have no DOM, so the tests can require it. The page loads it as
 * window.ClaudeCommandFold before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCommandFold = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* A command of one line folds once it is longer than three rows of this many characters. */
  const ROW_CHARS = 40;
  const LONG = 3 * ROW_CHARS;
  /* The rows a folded command shows, and the rows its first press of Show more adds. */
  const ROWS = 4;
  const STEP = 40;
  const SHOW_MORE = 'Show more';
  const SHOW_LESS = 'Show less';
  const OPEN = 'Open in editor';

  /* Whether command `text` folds: one line, its end's spaces aside, longer than LONG characters. */
  function takes(text) {
    const t = String(text == null ? '' : text).trimEnd();
    return !t.includes('\n') && t.length > LONG;
  }

  /* The rows a folded command shows after `presses` presses of Show more: ROWS, then STEP, 3 STEP, 7 STEP... more. */
  function shownRows(presses) {
    const n = Math.max(0, Math.floor(Number(presses) || 0));
    return ROWS + STEP * (2 ** n - 1);
  }

  /*
   * What a folded command of `rows` rows shows after `presses` presses: { spare, more, less }. One row past what it
   * shows is shown with it (`spare`) while it was not pressed; more rows than that hidden give Show more, and a press
   * gives Show less. `rows` 0 is a box not laid out, which shows nothing under it.
   */
  function footOf(rows, presses) {
    const shown = shownRows(presses);
    const hidden = Math.max(0, (Number(rows) || 0) - shown);
    const spare = !(presses > 0) && hidden === 1;
    return { spare, more: hidden > (spare ? 1 : 0), less: presses > 0 };
  }

  /* The rows the whole of `pre`'s text takes, at its line height, without its padding: 0 for one not laid out. */
  function rowsOf(pre, win) {
    if (!pre || !(pre.scrollHeight > 0)) return 0;
    const c = win.getComputedStyle(pre);
    const line = parseFloat(c.lineHeight);
    if (!(line > 0)) return 0;
    const pad = (parseFloat(c.paddingTop) || 0) + (parseFloat(c.paddingBottom) || 0);
    return Math.round((pre.scrollHeight - pad) / line);
  }

  /* Every folded box's command, measured again as its size changes: in the next frame, as what is measured may change
     the size again. */
  const watched = new WeakMap();
  const watchers = new WeakMap();
  function watchOf(win) {
    if (!watchers.has(win) && typeof win.ResizeObserver === 'function') {
      watchers.set(win, new win.ResizeObserver((list) => {
        const due = list.map((r) => watched.get(r.target)).filter(Boolean);
        if (due.length) win.requestAnimationFrame(() => { for (const again of due) again(); });
      }));
    }
    return watchers.get(win) || null;
  }

  function button(doc, cls, words, onPress) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = words;
    b.addEventListener('click', (e) => { e.stopPropagation(); onPress(e); });
    return b;
  }

  /* The row under a folded command, made once for its box: Show more, Show less and Open in editor. */
  function footFor(entry, doc, open, again) {
    if (entry.cmdFoot) return entry.cmdFoot;
    const foot = doc.createElement('div');
    foot.className = 'cmd-foot';
    /* The button pressed keeps the focus, or the one beside it once it is hidden, as the panel's do. */
    const focusOn = (b) => { if (b.isConnected && !b.hidden) b.focus({ preventScroll: true }); };
    const more = button(doc, 'cmd-more', SHOW_MORE, () => {
      entry.cmdPresses = (entry.cmdPresses || 0) + 1;
      again();
      focusOn(entry.cmdMore.hidden ? entry.cmdLess : entry.cmdMore);
    });
    more.dataset.unfold = 'more';
    const less = button(doc, 'cmd-more cmd-less', SHOW_LESS, () => {
      entry.cmdPresses = 0;
      again();
      focusOn(entry.cmdMore);
    });
    less.dataset.unfold = 'less';
    const opens = button(doc, 'cmd-open', OPEN, () => open());
    foot.append(more, less, opens);
    entry.cmdFoot = foot;
    entry.cmdMore = more;
    entry.cmdLess = less;
    return foot;
  }

  /*
   * Folds or unfolds the command `text` in `entry`'s box (its inBox and inPre) for the page's window `win`: `open()`
   * opens the command in an editor.
   */
  function paint(entry, text, { win, open } = {}) {
    const box = entry && entry.inBox;
    const pre = entry && entry.inPre;
    if (!box || !pre) return;
    if (!takes(text)) { clear(entry); return; }
    const w = win || pre.ownerDocument.defaultView;
    if (entry.cmdText !== text) { entry.cmdText = text; entry.cmdPresses = 0; }
    box.classList.add('cmd-folds');
    const again = () => {
      if (!box.classList.contains('cmd-folds')) return;
      const presses = entry.cmdPresses || 0;
      pre.style.setProperty('--rows', String(shownRows(presses)));
      const f = footOf(rowsOf(pre, w), presses);
      pre.style.setProperty('--spare', f.spare ? '1' : '0');
      const foot = footFor(entry, pre.ownerDocument, () => { if (open) open(); }, again);
      if (foot.parentNode !== box) box.append(foot);
      entry.cmdMore.hidden = !f.more;
      entry.cmdLess.hidden = !f.less;
      foot.hidden = !f.more && !f.less;
      box.classList.toggle('cmd-cut', f.more);
    };
    entry.cmdAgain = again;
    watched.set(pre, again);
    const o = watchOf(w);
    if (o && !entry.cmdWatched) { o.observe(pre); entry.cmdWatched = true; }
    again();
  }

  /* Leaves `entry`'s box as it is when its command does not fold. */
  function clear(entry) {
    const box = entry && entry.inBox;
    if (!box || !box.classList.contains('cmd-folds')) return;
    box.classList.remove('cmd-folds', 'cmd-cut');
    entry.inPre.style.removeProperty('--rows');
    entry.inPre.style.removeProperty('--spare');
    if (entry.cmdFoot) entry.cmdFoot.hidden = true;
    entry.cmdText = undefined;
    entry.cmdPresses = 0;
  }

  /* Whether a click on `entry`'s box opens the command, not the call's whole input: its command is folded. */
  const folds = (entry) => !!(entry && entry.inBox && entry.inBox.classList.contains('cmd-folds'));

  return { ROW_CHARS, LONG, ROWS, STEP, SHOW_MORE, SHOW_LESS, OPEN, takes, shownRows, footOf, rowsOf, paint, clear, folds };
}));
