// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How much of an edit's or a write's change its call row shows on a Claude Code or an OpenCode page, as the Claude Code
 * panel's new look folds a row's change: its first lines, a button under them for the rest ("N more lines"), and the
 * text of the rest in the row for the page's find to reveal (claude-diff-fold.css). media/chat.js holds a row's box
 * (folds' hold) and its drawChange draws what fold gives of the change with foot under it; the tests require this file;
 * the page loads it as window.ClaudeDiffFold before chat.js.
 *
 * - Each line of the change is first cut as the panel cuts it when it builds a change (claude-line-cut.js capped), also
 *   once the button is pressed, and so is each line of a box the page does not fold (capOf).
 * - The rows shown are counted in the lines they take on screen: a line added or removed (any line of a whole file)
 *   takes as many as its text wraps to at `perLine` characters a line, any other row one. A change is shown whole when
 *   it takes no more than LINES of them and SLACK more: 4 for a change not applied, 6 for a whole file or in a box under
 *   WIDE pixels wide, 10 otherwise. Past that it is cut after those LINES (a whole file in a wide box after its first 6
 *   rows), and a cut after a removed line goes on to the line added in its place; an edit with a single unchanged line
 *   left after the cut shows it, and the cut is not left on a row that is not a line.
 * - Before it is cut, the removed lines of a change that is cut take a part of their own: as many of the change's
 *   removed lines as fit in REMOVED of its LINES (at least one). Each run of removed lines that goes on to lines added
 *   in their place shows that many of them and, when more than one is left, one row in place of the rest ("N more
 *   removed lines", "N more lines" not applied; foldRemoved). The button under the lines counts the lines left out but
 *   those; pressing that row shows STEP, 3 STEP... more of the removed lines, and as many more lines, as the button does
 *   lines, and once the button would count none it says Show more and shows them.
 * - Side by side, a removed line and the added line beside it are one row, as tall as the taller of them, and the
 *   characters a line takes are half the box's.
 * - The button adds STEP, then 3 STEP, 7 STEP... lines to those shown each time it is pressed, at least one row more
 *   each time; once all show it says Show less, which shows the first lines again.
 * - While the row can open its change elsewhere, the whole box does, as the panel's: it is in the tab order and says
 *   what Enter does (OPEN_HINTS), a click anywhere in it opens the change unless it is on a control (CONTROLS), ends a
 *   selection or moved the pointer more than DRAG pixels, and Enter or Space opens it while the box itself has the
 *   focus. The words at the right of the buttons under the lines say so and are not a control of their own.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-line-cut.js'));
  else root.ClaudeDiffFold = factory(root.ClaudeLineCut);
}(typeof self !== 'undefined' ? self : this, (LC) => {
  /* The box width from which a change takes LINES.wide lines, and from which a change is drawn side by side. */
  const WIDE = 448;
  const SIDES_WIDE = 1200;
  const LINES = { notApplied: 4, narrow: 6, wide: 10 };
  /* A whole file in a wide box shows at most LINES.narrow rows of the lines it may take there. */
  const WHOLE_LINES = 10;
  const SLACK = 3;
  /* The part of a cut change's LINES its removed lines take. */
  const REMOVED = 1 / 3;
  const STEP = 40;
  /* The fewest characters a line is taken to hold; the pixels of a box that are not its text; a character's width in
     ems; the size of a change's text, as a part of the page's. */
  const LEAST_CHARS = 24;
  const BOX_ROOM = 98;
  const CHAR_EM = 0.6;
  const META = 0.85;
  /* A box's width change of this much or less is not followed unless it crosses WIDE with the page's own width. */
  const FOLLOW_STEP = 32;
  const SIGNS = { '+': '+', '-': '−', ' ': '' };
  /* The fewest columns a whole file's numbers take, as in claude-whole-file.js. */
  const WHOLE_DIGITS = 2;
  /* What a box that opens its change says Enter does, by the name of what opens it (the row's button). */
  const OPEN_HINTS = Object.freeze({ 'Open diff': 'Press Enter to open the diff.', 'Open in editor': 'Press Enter to open the full text in an editor tab' });
  /* What in a box acts on a click of its own; how far the pointer may move between press and release for a click
     still to open the box. */
  const CONTROLS = 'button, [role="button"], a[href]';
  /* The caret after a button's words: its class and its line in a 16-unit box. */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const CARET = 'diff-fold-caret';
  const CARET_LINE = 'M6 4l4 4-4 4';
  const DRAG = 4;

  const isLine = (r) => !!r && (r.k === '+' || r.k === '-' || r.k === ' ');
  /* The lines `count` pressings of the button let a change of `lines` lines a box show. */
  const moreLines = (count) => STEP * (2 ** count - 1);

  /* The size of a line's text that the characters a line holds are reckoned at: the editor's font size `editor` when it
     is not VS Code's own (12, or 14 off a Mac), else META of the page's `page`. */
  function lineFont(editor, page, mac) {
    return editor > 0 && !(editor === 12 || (editor === 14 && !mac)) ? editor : (page || 13) * META;
  }
  /* The characters a line of a box `width` wide holds at text `fontSize` high, half the box's on two sides. */
  function perLine(width, fontSize, split = false) {
    const w = split && width >= SIDES_WIDE ? width / 2 : width;
    return Math.max(LEAST_CHARS, (w - BOX_ROOM) / ((fontSize || 13 * META) * CHAR_EM));
  }
  /* The size of a line's text the whole characters a row holds are reckoned at, for where its long words break, as the
     panel reckons them: lineFont's where the editor's size `editor` is not VS Code's own; else, in a box `width` wide,
     WIDE or wider, whose change is applied, the editor's where it is over 12/13 of the page's `page`, the size such a
     box draws its lines at (chat.css); else META of the page's. */
  function wordFont(editor, page, mac, width = 0, notApplied = false) {
    if (editor > 0 && !(editor === 12 || (editor === 14 && !mac))) return editor;
    if (width >= WIDE && !notApplied && editor * 13 > (page || 13) * 12) return editor;
    return (page || 13) * META;
  }
  /* The whole characters such a line holds, as a long word longer than that may break at its punctuation
     (claude-line-cut.js breaksOf); Infinity, none breaking there, when that is fewer than LEAST_WHOLE. */
  const LEAST_WHOLE = 20;
  function longestOf(width, fontSize, split = false) {
    const w = split && width >= SIDES_WIDE ? width / 2 : width;
    const n = Math.floor((w - BOX_ROOM) / ((fontSize || 13 * META) * CHAR_EM));
    return n < LEAST_WHOLE ? Infinity : n;
  }
  /* The lines a change takes before it is cut, and the most it takes with `more` pressings of the button and `removed`
     of the rows in place of removed lines. */
  function budget({ whole = false, notApplied = false, width = 0, more = 0, removed = 0 } = {}) {
    const lines = notApplied ? LINES.notApplied : whole || width < WIDE ? LINES.narrow : LINES.wide;
    return { lines, most: lines + moreLines(more) + moreLines(removed) };
  }
  /* How many of `rows` show in `most` lines of the screen, at least `least` of them; `tall(r)` the lines row r takes. */
  function fit(rows, most, tall, least = 2) {
    let n = 0;
    for (let used = 0; n < rows.length; n++) {
      used += tall(rows[n]);
      if (used > most && n >= least) break;
    }
    return n;
  }

  /* The rows of `rows` with each run of removed lines that goes on to an added line held to its first `shown`, one row
     ({ k: 'r', count }) in place of the rest when that is more than one line; a row of `rows` by its index. */
  function foldRemoved(rows, shown) {
    const out = [];
    for (let i = 0; i < rows.length;) {
      let end = i;
      while (rows[end] && rows[end].k === '-') end++;
      const count = end - i - shown;
      if (count > 1 && rows[end] && rows[end].k === '+') {
        for (const stop = i + shown; i < stop; i++) out.push(i);
        out.push({ k: 'r', count });
        i = end;
      } else {
        for (const stop = Math.max(end, i + 1); i < stop; i++) out.push(i);
      }
    }
    return out;
  }

  /* The rows side by side, as media/chat.js splitRows pairs them: a removed line and the added line in its place one
     place, any other row a place of its own. `of` the place of each row, 1 on; `at` the tallest row of each place. */
  function places(rows, tall) {
    const of = new Array(rows.length);
    const at = [];
    for (let i = 0; i < rows.length;) {
      if (rows[i].k === '-' || rows[i].k === '+') {
        const dels = [];
        const adds = [];
        while (i < rows.length && rows[i].k === '-') dels.push(i++);
        while (i < rows.length && rows[i].k === '+') adds.push(i++);
        for (let j = 0; j < Math.max(dels.length, adds.length); j++) {
          const pair = [dels[j], adds[j]].filter((x) => x != null);
          at.push(pair.reduce((a, b) => (tall(rows[b]) > tall(rows[a]) ? b : a)));
          for (const x of pair) of[x] = at.length;
        }
        continue;
      }
      at.push(i);
      of[i++] = at.length;
    }
    return { of, at };
  }

  /*
   * What a call row shows of `change` ({ rows, more?, ... }): { change, index, digits, left, behind, rest, opts },
   * `change` a copy with the rows shown (`more` kept only when none is left), `index` the row of `change` each of them
   * is, `digits` the columns the widest number of a whole file's rows shown takes, `left`
   * the lines (not other rows) not shown and `behind` those the button counts, with the change's lines past those the
   * page was given (its `more`), `rest` their text, one a line, each after
   * its sign unless the change is a whole file; `longest` the whole characters a row holds, for where long words break.
   * `o`: the box's `width`, `fontSize` the size of its lines' text (lineFont), `wordSize` the size its long words are
   * reckoned at (wordFont; `fontSize` where not given), `split` whether it is drawn side by side, `whole` a whole file's
   * text, `notApplied`, and `more` the pressings of its button.
   */
  function fold(change, o = {}) {
    const given = change && Array.isArray(change.rows) ? change.rows : [];
    const whole = !!o.whole;
    const split = !!o.split && !whole;
    const per = perLine(o.width || 0, o.fontSize, split);
    /* Its lines cut as the panel builds a change, then its long lines cut until the button is pressed
       (claude-line-cut.js), and counted as they are cut. */
    const base = LC ? LC.capped(given).rows : given;
    const cuts = !o.more && LC ? LC.cut(base, { per, whole }) : null;
    const rows = cuts ? cuts.rows : base;
    const tall = (r) => (isLine(r) && (r.k !== ' ' || whole) ? Math.ceil((String(r.t || '').length || 1) / per) : 1);
    const { lines, most } = budget({ whole, notApplied: !!o.notApplied, width: o.width || 0, more: o.more || 0, removed: o.removed || 0 });
    let kept = rows.map((_, i) => i);
    /* What is drawn: a row of `rows` by its index, or a row in place of removed lines. */
    let units = kept;
    let behind = null;
    if (split) {
      const p = places(rows, tall);
      const tallest = p.at.map((i) => rows[i]);
      let n = fit(tallest, most + SLACK, tall);
      if (n < tallest.length) {
        n = fit(tallest, most, tall);
        if (n > 0 && !isLine(tallest[n - 1])) n--;
      }
      kept = kept.filter((i) => p.of[i] <= n);
      units = kept;
      behind = tallest.slice(n).filter(isLine).length;
    } else if (fit(rows, most + SLACK, tall) < rows.length) {
      const dels = rows.filter((r) => r.k === '-');
      const all = foldRemoved(rows, fit(dels, lines * REMOVED + moreLines(o.removed || 0), tall, 1));
      const at = all.map((u) => (typeof u === 'number' ? rows[u] : u));
      const cut = whole && !o.more && o.width >= WIDE ? Math.min(lines, fit(at, WHOLE_LINES, tall)) : fit(at, most, tall);
      let j = cut - 1;
      while (at[j] && (at[j].k === '-' || at[j].k === 'r')) j++;
      let n = at[j] && at[j].k === '+' ? j + 1 : cut;
      if (!whole && rows[rows.length - 1].k === ' ' && at.length - n === 1) n = at.length;
      while (n > 1 && n < at.length && !isLine(at[n - 1])) n--;
      units = all.slice(0, n);
      kept = units.filter((u) => typeof u === 'number');
    }
    const shown = new Set(kept);
    /* The rest's text: a whole file's lines as they are, any other's as cut, with an ellipsis where cut. */
    const out = (whole ? given : rows).filter((r, i) => isLine(r) && !shown.has(i));
    const left = out.length;
    const sign = !whole;
    const widest = whole ? kept.reduce((m, i) => Math.max(m, Number(rows[i].n) || 0), 0) : 0;
    const drawn = units.map((u) => (typeof u === 'number' ? rows[u] : u));
    /* The removed lines the rows in their place hold, which the button does not count. */
    const folded = drawn.reduce((n, r) => (r.k === 'r' ? n + r.count : n), 0);
    const longest = longestOf(o.width || 0, o.wordSize || o.fontSize, split);
    return {
      change: { ...change, rows: drawn, more: left ? 0 : change && change.more },
      index: units.map((u) => (typeof u === 'number' ? u : -1)),
      digits: Math.max(WHOLE_DIGITS, String(widest).length),
      left,
      folded,
      behind: (behind == null ? left - folded : behind) + (left && change && change.more > 0 ? change.more : 0),
      rest: out.map((r) => `${sign ? SIGNS[r.k] : ''}${r.t || ''}${r.cut ? '…' : ''}`).join('\n'),
      shortened: !!cuts && cuts.shortened,
      /* The whole characters a row holds, for where a long word breaks. */
      longest,
      /* What is drawn, for a change of the box's width to be followed only when it changes: the rows, the cuts, the
         removed lines folded, and where long words break. */
      sig: `${drawn.length}:${drawn.map((r) => (r.k === 'r' ? `r${r.count}` : r && r.cut ? r.t.length : '')).join(',')}${LC ? `|${LC.breaksKey(drawn, longest, whole)}` : ''}`,
      opts: { ...o },
    };
  }
  /* The pressings of `key` ('more', the button's, or 'removed', a row's in place of removed lines) after those of
     `kept` (a fold) that show at least one line more than it does; once for a fold that cut its long lines, which the
     first pressing of the button shows whole. */
  function nextMore(change, kept, key = 'more') {
    const o = { ...kept.opts, [key]: (kept.opts[key] || 0) + 1 };
    if (kept.shortened) return o[key];
    while (o[key] < 30 && fold(change, o).left >= kept.left) o[key]++;
    return o[key];
  }
  /* What the button under fold `kept` presses: 'more' while it counts lines of those the page has or the fold cut long
     lines, else 'removed', the lines left being those of the rows in place of removed lines. */
  function pressOf(kept) {
    return kept.left - kept.folded > 0 || kept.shortened ? 'more' : 'removed';
  }
  /* The words of the button under fold `kept` after `more` pressings, its kind ('more' or 'less'), and whether a Show
     less goes beside it; null when the change shows whole, no line of it cut, and neither the button nor a row in place
     of removed lines was pressed. A fold that cut long lines but left none out says Show more, as does one whose lines
     left are all those of its rows in place of removed lines. */
  function footWords(kept) {
    const more = (kept.opts.more || 0) + (kept.opts.removed || 0);
    if (!kept.left && !kept.shortened && !more) return null;
    if (!kept.left && !kept.shortened) return { words: 'Show less', kind: 'less', less: false };
    const n = kept.left ? kept.behind : 0;
    return { words: n > 0 ? `${n.toLocaleString('en-US')} more ${n === 1 ? 'line' : 'lines'}` : 'Show more', kind: 'more', less: more > 0 };
  }

  /* ---------- the page ---------- */

  /*
   * The folds of window `win`'s rows. hold(box, notApplied) makes box `box` a row's, `notApplied()` saying whether its
   * change is not applied; fold(box, change, split, whole) what a held box shows of `change` (as fold above, with the
   * box's width and text size and the pressings of its button, which are the row's, kept as the page draws its call
   * again, as the panel keeps them for its call), null for a box not held; foot(box, kept, draw) the
   * rest's text and the buttons under what is drawn, `draw` drawing the change again; foldRow(box, r) the row drawn for
   * a row in place of removed lines (k 'r') of what a held box shows; recheck(box) draws it again once
   * whether it is applied has changed; showAll(box) draws all its lines, as its button does pressed till the end, and
   * says whether it had any left out (for a search of the page to show a match in them); hideRest(box) hides again the
   * rest's text a find showed, as the panel's goes once its row folds. A held box's width is followed: its change is
   * drawn again when what it shows would change. `widthOf(box)`, where given, is the width of a box not laid out yet.
   */
  function folds(win, widthOf = null) {
    const doc = win.document;
    const Observer = typeof win.ResizeObserver === 'function' ? win.ResizeObserver : null;
    const state = new WeakMap();
    let watch = null;
    const mac = /Macintosh/.test(String(win.navigator && win.navigator.userAgent));
    const sizes = () => {
      const s = win.getComputedStyle(doc.body);
      return [parseFloat(s.getPropertyValue('--vscode-editor-font-size')) || 0, parseFloat(s.fontSize) || 13,
        parseFloat(s.getPropertyValue('--cc-chosen-code-size')) || 0];
    };
    /* What a fold of box state `s` `width` wide is reckoned at: the box's width, its lines' size and its long words';
       both the size the user chose for the chat's code where there is one, the size the lines are drawn at then
       (chat.css .tool-diff.cc-row). */
    const sized = (s, width) => {
      const [editor, page, chosen] = sizes();
      if (chosen > 0) return { width, fontSize: chosen, wordSize: chosen };
      return { width, fontSize: lineFont(editor, page, mac), wordSize: wordFont(editor, page, mac, width, !!(s.opts && s.opts.notApplied)) };
    };
    const widthNow = (box, s) => (s.measured ? s.width : box.clientWidth || (widthOf ? widthOf(box) : 0) || 0);
    const redraw = (s) => {
      if (s.due || !s.draw) return;
      s.due = true;
      const run = () => { s.due = false; if (s.draw) s.draw(); };
      if (typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(run); else run();
    };
    const resized = (entries) => {
      for (const e of entries) {
        const s = state.get(e.target);
        const width = e.contentRect.width;
        if (!s || width === 0) continue;
        const page = win.innerWidth;
        const crossed = page !== s.page && (width < WIDE) !== (s.width < WIDE);
        if (s.measured && Math.abs(width - s.width) <= FOLLOW_STEP && !crossed) continue;
        s.width = width;
        s.page = page;
        s.measured = true;
        if (s.change && fold(s.change, { ...s.opts, ...sized(s, width), more: s.more, removed: s.removed }).sig !== s.shown) redraw(s);
      }
    };
    const stateOf = (box) => {
      let s = state.get(box);
      if (!s) { s = { more: 0, removed: 0, width: 0, page: 0, measured: false, change: null, opts: null, draw: null, shown: '', due: false, open: null, opened: false }; state.set(box, s); }
      return s;
    };
    function hold(box, notApplied) {
      const s = stateOf(box);
      s.notApplied = typeof notApplied === 'function' ? notApplied : () => false;
      if (Observer && !watch) watch = new Observer(resized);
      if (watch && !s.watched) { s.watched = true; watch.observe(box); }
    }
    /* Box `box` in the tab order, saying what Enter does, while what opens its change gives anything; else neither.
       What opens it, or null. */
    const markOpen = (box, s) => {
      const o = s.open ? s.open() : null;
      const hint = o ? OPEN_HINTS[o.label] || '' : '';
      if (o) { if (box.getAttribute('tabindex') !== '0') box.setAttribute('tabindex', '0'); } else if (box.getAttribute('tabindex') !== null) box.removeAttribute('tabindex');
      if (hint) { if (box.getAttribute('aria-description') !== hint) box.setAttribute('aria-description', hint); } else if (box.getAttribute('aria-description') !== null) box.removeAttribute('aria-description');
      return o;
    };
    /* What opens the change of box `box` elsewhere: `act()` gives { label, run } while it can be opened, else null.
       The box then opens it as the panel's does: on a click in it that is not on a control in it, does not end a
       selection in it and did not move the pointer past DRAG pixels from where it was pressed; on Enter or Space while
       the box itself has the focus, once for a key held down. */
    function opens(box, act) {
      const s = stateOf(box);
      s.open = typeof act === 'function' ? act : null;
      markOpen(box, s);
      if (s.clicks) return;
      s.clicks = true;
      let down = null;
      box.addEventListener('mousedown', (e) => { down = [e.clientX, e.clientY]; });
      box.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || t.nodeType !== 1 || !box.contains(t)) return;
        if (e.detail > 0 && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > DRAG) return;
        const c = t.closest(CONTROLS);
        if (c && c !== box && box.contains(c)) return;
        const sel = typeof doc.getSelection === 'function' ? doc.getSelection() : null;
        if (sel && !sel.isCollapsed && box.contains(sel.focusNode)) return;
        const o = s.open ? s.open() : null;
        if (o) o.run();
      });
      box.addEventListener('keydown', (e) => {
        if (e.target !== box || (e.key !== 'Enter' && e.key !== ' ')) return;
        const o = s.open ? s.open() : null;
        if (!o) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) o.run();
      });
    }
    function foldBox(box, change, split = false, whole = false) {
      const s = state.get(box);
      if (!s || !change) return null;
      s.change = change;
      s.opts = { split: !!split, whole: !!whole, notApplied: !!s.notApplied() };
      const kept = fold(change, { ...s.opts, ...sized(s, widthNow(box, s)), more: s.more, removed: s.removed });
      s.shown = kept.sig;
      s.kept = kept;
      return kept;
    }
    /* Draws a held box again once whether its change is applied has changed, or whether it can be opened while its
       buttons show; a box that opens its change takes the focus or not as that changes. */
    function recheck(box) {
      const s = state.get(box);
      if (s && s.clicks) markOpen(box, s);
      if (!s || !s.change || !s.draw) return;
      if (!!s.notApplied() !== s.opts.notApplied || (s.footed && !!(s.open && s.open()) !== s.opened)) s.draw();
    }
    /* What paints the lines fold `kept` shows (media/chat.js drawChange's painter): `painter`, then each line dressed
       (claude-line-cut.js), as a whole file's where it is one, its long words breaking as a row of the box holds. */
    function dressOf(kept, painter) {
      return LC ? LC.painterOf(doc, kept.change.rows, painter, !!(kept.opts && kept.opts.whole),
        { longest: kept.longest, path: typeof kept.change.path === 'string' ? kept.change.path : '' }) : painter;
    }
    /* What box `box`, which the page does not fold (a request card), shows of `change`, `whole` a whole file's text: its
       lines cut as fold first cuts them (claude-line-cut.js capped), in the shape fold gives ({ change, index, opts }),
       or null when none is cut. */
    function capOf(change, whole = false) {
      if (!LC || !change || !Array.isArray(change.rows)) return null;
      const c = LC.capped(change.rows);
      if (!c.shortened) return null;
      return { change: { ...change, rows: c.rows }, index: c.rows.map((_, i) => i), opts: { whole: !!whole } };
    }
    /* What paints the lines `capped` (capOf) shows: `painter`, then each line cut dressed with its words only
       (claude-line-cut.js dress). */
    function cutWordsOf(capped, painter) {
      return LC ? LC.painterOf(doc, capped.change.rows, painter, !!capped.opts.whole, { bare: true }) : painter;
    }
    function showAll(box) {
      const s = state.get(box);
      if (!s || !s.change || !s.draw) return false;
      const o = { ...s.opts, ...sized(s, widthNow(box, s)) };
      let kept = fold(s.change, { ...o, more: s.more, removed: s.removed });
      if (!kept.left) return false;
      while (kept.left && s.more < 30 && s.removed < 30) {
        const key = pressOf(kept);
        s[key] = nextMore(s.change, kept, key);
        kept = fold(s.change, { ...o, more: s.more, removed: s.removed });
      }
      s.draw();
      return true;
    }
    const make = (tag, cls, text) => {
      const e = doc.createElement(tag);
      e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    /* The new look's caret after a button's words, as after a row's count (claude-ended-fold.js): its line in a 16-unit
       box, a chevron pointing right that the sheet turns down, or up on Show less (claude-diff-fold.css). */
    const caret = () => {
      const svg = doc.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', CARET);
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('aria-hidden', 'true');
      const line = doc.createElementNS(SVG_NS, 'path');
      line.setAttribute('d', CARET_LINE);
      svg.append(line);
      return svg;
    };
    const button = (words, kind) => {
      const b = make('button', `diff-fold-more${kind === 'less' ? ' less' : ''}`);
      b.type = 'button';
      b.dataset.rowFold = '';
      b.append(doc.createTextNode(words), caret());
      return b;
    };
    /* The scrolling part of the page `box` is in. */
    const scroller = (box) => {
      for (let e = box.parentElement; e; e = e.parentElement) {
        const y = win.getComputedStyle(e).overflowY;
        if ((y === 'auto' || y === 'scroll') && e.scrollHeight > e.clientHeight) return e;
      }
      return doc.scrollingElement;
    };
    const mainButton = (box) => box.querySelector(':scope > .diff-foot > .diff-fold-more');
    /* A key held on a button does not press it again and again. */
    const once = (e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); };
    /* The buttons in the rows drawn in box `box`, each with its place: the rows before it that are not removed lines and
       hold no button. */
    const rowButtons = (box) => {
      const list = box.querySelector(':scope > .diff-rows');
      const out = [];
      let place = 0;
      for (const row of list ? list.children : []) {
        const b = row.querySelector('button');
        if (b) out.push({ button: b, place });
        else if (!row.classList.contains('d-del')) place++;
      }
      return out;
    };
    /* The row in place of removed lines `r` ({ k: 'r', count }) in box `box`'s change: its words the button that shows
       them. Pressed with the pointer it leaves the focus on the button under the lines; with a key, on the first button
       of the rows from its place on, else the one under them, scrolled into view. */
    function foldRow(box, r) {
      const s = state.get(box);
      const notApplied = !!(s && s.opts && s.opts.notApplied);
      const words = `${r.count.toLocaleString('en-US')} more ${notApplied ? '' : 'removed '}${r.count === 1 ? 'line' : 'lines'}`;
      const row = make('div', 'diff-row d-removed');
      row.dataset.hides = String(r.count);
      const b = button(words, 'more');
      b.setAttribute('aria-label', `Show ${words}${notApplied ? ' of the old text' : ''}`);
      b.addEventListener('keydown', once);
      b.addEventListener('click', (e) => {
        if (!s || !s.draw || !s.kept) return;
        const place = e.detail === 0 ? (rowButtons(box).find((x) => x.button === b) || { place: Infinity }).place : null;
        s.removed = nextMore(s.change, s.kept, 'removed');
        s.draw();
        const next = place == null ? null : rowButtons(box).find((x) => x.place >= place);
        const now = next ? next.button : mainButton(box);
        if (!now) return;
        now.focus({ preventScroll: true });
        if (place != null && typeof now.scrollIntoView === 'function') now.scrollIntoView({ block: 'nearest' });
      });
      row.appendChild(b);
      return row;
    }
    const UNTIL_FOUND = 'until-found';
    function hideRest(box) {
      const rest = box && box.querySelector(':scope > .diff-rest');
      if (rest && rest.getAttribute('hidden') !== UNTIL_FOUND) rest.setAttribute('hidden', UNTIL_FOUND);
    }
    function foot(box, kept, draw) {
      const s = state.get(box);
      if (!s) return;
      s.draw = draw;
      if (kept.rest) {
        const rest = make('div', 'diff-rest', kept.rest);
        rest.setAttribute('hidden', UNTIL_FOUND);
        box.appendChild(rest);
      }
      const w = footWords(kept);
      s.footed = !!w;
      s.opened = false;
      if (!w) return;
      const row = make('div', 'diff-foot');
      const main = button(w.words, w.kind);
      row.appendChild(main);
      /* Show less: the first lines again, the button where it was on the screen, with the focus. */
      const less = () => {
        const btn = mainButton(box);
        const was = btn ? btn.getBoundingClientRect().top : 0;
        s.more = 0;
        s.removed = 0;
        draw();
        const now = mainButton(box);
        if (!now) return;
        now.focus({ preventScroll: true });
        const sc = scroller(box);
        if (sc && was < win.innerHeight) sc.scrollTop += now.getBoundingClientRect().top - was;
      };
      main.addEventListener('click', (e) => {
        if (w.kind === 'less') { less(); return; }
        const had = doc.activeElement === main;
        const key = pressOf(kept);
        s[key] = nextMore(s.change, kept, key);
        draw();
        const now = mainButton(box);
        if (now && (had || e.detail === 0)) {
          now.focus({ preventScroll: true });
          if (e.detail === 0 && typeof now.scrollIntoView === 'function') now.scrollIntoView({ block: 'nearest' });
        }
      });
      if (w.less) {
        const b = button('Show less', 'less');
        b.addEventListener('click', less);
        row.appendChild(b);
      }
      for (const b of row.children) b.addEventListener('keydown', once);
      /* At the right, what opens the change, as the panel's row has it under its buttons: words the box itself acts on
         (opens), hidden from a screen reader, which hears what the box says Enter does. A press on them ends any
         selection, so that the click opens the change. */
      const o = s.clicks ? markOpen(box, s) : null;
      if (o && o.label) {
        const b = make('span', 'diff-foot-open', o.label);
        b.setAttribute('aria-hidden', 'true');
        b.addEventListener('mousedown', () => { const sel = typeof doc.getSelection === 'function' ? doc.getSelection() : null; if (sel) sel.removeAllRanges(); });
        row.appendChild(b);
        s.opened = true;
      }
      box.appendChild(row);
    }
    /* What paints the lines of a request card's change `change` (media/chat.js drawChange, a box of cc-card), which the
       fold does not hold, `whole` a whole file's text: `painter`, then each line dressed with its cut's words, as
       cutWordsOf does, and its long words breaking as a row of the card's box `box` holds, reckoned as a call row's box
       of that width is, `notApplied` whether the change is not applied, as the panel reckons its card's lines by the
       card's own width. */
    function cardDressOf(box, change, painter, notApplied = false, whole = false) {
      if (!LC || !change || !Array.isArray(change.rows)) return painter;
      const width = box.clientWidth || (widthOf ? widthOf(box) : 0) || 0;
      const z = sized({ opts: { notApplied: !!notApplied } }, width);
      return LC.painterOf(doc, change.rows, painter, !!whole,
        { longest: longestOf(width, z.wordSize || z.fontSize), path: typeof change.path === 'string' ? change.path : '', bare: true });
    }
    return { hold, opens, fold: foldBox, foot, foldRow, recheck, showAll, hideRest, painterOf, dressOf, capOf, cutWordsOf, cardDressOf };
  }

  /* The painter (media/chat.js drawChange's: the rows to what paints row i's text) of the rows a fold `kept` shows of a
     change whose rows are `rows`: the change's painter given all of them, each row shown painted as its row in them,
     its colours, where that painter gives those of rows as drawn (its colorsOf, claude-card-diff.js), those of the rows
     shown as the fold gives them, a line cut short coloured from what it keeps of it, as the panel's new look colours
     the lines it draws; where a line shown is cut short, the characters each line changed told from the lines as shown
     (its marksOf), as the panel's new look tells them. */
  function painterOf(kept, painter, rows) {
    if (!painter) return null;
    return () => {
      const paint = painter(rows);
      if (!paint) return paint;
      const shown = () => kept.change.rows;
      const drawn = typeof paint.colorsOf === 'function' ? paint.colorsOf(shown()) : null;
      const marks = typeof paint.marksOf === 'function' && shown().some((r) => r && r.cut) ? paint.marksOf(shown(), kept.index) : null;
      if (!drawn && !marks && kept.index.every((x, i) => x === i)) return paint;
      return (i, text) => paint(kept.index[i], text, drawn ? drawn.get(i) || [] : undefined, marks ? marks.get(kept.index[i]) || [] : undefined);
    };
  }

  return { WIDE, SIDES_WIDE, LINES, WHOLE_LINES, SLACK, REMOVED, STEP, LEAST_CHARS, LEAST_WHOLE, BOX_ROOM, CHAR_EM, META, FOLLOW_STEP,
    OPEN_HINTS, CONTROLS, DRAG, lineFont, wordFont, perLine, longestOf, budget, fit, foldRemoved, places, fold, nextMore, pressOf, footWords, moreLines, folds, painterOf };
}));
