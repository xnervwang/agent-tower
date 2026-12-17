// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command's output in its box on a Claude Code or OpenCode page, line by line as the Claude Code panel's new look draws
 * it (media/claude-out-lines.css draws the lines):
 *
 *   kept    a line on one row, cut short with "…" at the box's edge when it is longer, and not scrolled sideways; its
 *           words stay whole in the page, so that a copy of it has the whole line (`out-line`)
 *   wraps   a line that wraps onto the rows it needs, each row after its first set in under it by the spaces the line
 *           starts with and two characters more, HANG_MOST + 2 at most, two for a line with a tab in it (`out-wraps`,
 *           --hang); after kept lines, at most two rows of it, the second cut short with "…" (`out-clamp`)
 *
 * Which lines wrap (wrapsFrom): none of an output folded behind its count of more lines, and none of one printed by a
 * command each of whose steps lists what it found (listsOnly: cat, grep, ls, git log and the like); of any other
 * command's output the last line, or all of it when it has three lines or fewer, and none when its last two lines are
 * laid out in columns (two spaces or a tab after a word). Once the box shows the whole output, after Show more or its
 * count of more lines, every line wraps, none cut to two rows.
 *
 * A box that is not folded, with a line cut short or rows of a line left out, shows "Show more" and Open in editor under
 * it, as the panel does; Show more has the page show the whole output, every line wrapping. That is worked out again
 * whenever the box changes size (watch).
 *
 * On either page a long output folds as the panel folds it (foldOf), the output first without its blank lines at
 * the start and its blanks at the end (trimmed). Of more than HEAD_SHOWN + HEAD_SPARE lines from a command that
 * lists what it found, the first HEAD_SHOWN show (more when a line of dashes under a table's heads comes among them)
 * over a count of the rest. Any other command's shows its first HEAD_KEPT lines, a row with the count of the lines
 * left out and Open in editor at its right, then its last TAIL_SHOWN lines, the last of them wrapping onto two rows
 * at most; past HEAD_SHOWN + HEAD_SPARE lines, while more than HEAD_SPARE would be left out, and with no blank lines
 * at the edges of what is left out. The page's count and Open in editor stand in that row while it shows (dock); the
 * lines it leaves out stay in the box, hidden, and a copy of the box's words takes them (copiesRest).
 *
 * Its functions but paint, clear and the box's foot have no DOM, so the tests can require it. The pages load it as
 * window.ClaudeOutLines.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeOutLines = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The first words of a step that lists what it found; git's views, those after which it may take --no-pager and -C
     with a folder; the GitHub CLI's things and the views of them. */
  const LISTS = new Set(['cd', 'cat', 'head', 'ls', 'grep', 'rg', 'find', 'sort', 'uniq']);
  const GIT_VIEWS = new Set(['log', 'status']);
  const GIT_OPTED_VIEWS = new Set(['diff', 'show']);
  const GH_THINGS = new Set(['issue', 'pr', 'release', 'repo', 'run', 'workflow']);
  const GH_VIEWS = new Set(['view', 'list', 'diff', 'status']);
  /* What leaves a command's steps unsure: a substitution, an escaped quote before a space or a ;, find running a
     command on what it finds or deleting it. */
  const UNSURE = /\$\(|`| \$'|\\"[; ]| -(?:exec|ok|delete)/;
  /* The quoted words of a command, and the redirections with & in them, each taken out as one word. */
  const QUOTED = /\\[()'"]|"(?:\\.|[^"\\\n])*"|'[^'\n]*'|>&\d|&>/g;
  /* Where a command's steps part: at &&, at each of | & ; ( and a line's end, a | and the line's end after it being
     one. */
  const STEPS = /&&|\|\s*\n|[|&;\n(]/;
  /* A line laid out in columns: two spaces or a tab after a word. */
  const COLUMNS = /\S(?: {2}|\t)/;
  /* The most spaces at its start a wrapping line is set in by, before the two characters more. */
  const HANG_MOST = 8;
  /* Of an output of this many lines or fewer, every line wraps, unless it ends in columns. */
  const ALL_WRAP = 3;
  /* The words under a box that is not folded and has something cut. */
  const SHOW_MORE = 'Show more';
  const SHOW_LESS = 'Show less';
  /* How the page folds a long output (foldOf): the lines that show over the count of a listing's rest, those
     that may stay unfolded past them, those kept over the count of what another command's output leaves out, and
     those under it. */
  const HEAD_SHOWN = 5;
  const HEAD_SPARE = 3;
  const HEAD_KEPT = 3;
  const TAIL_SHOWN = 5;
  /* The line of dashes under a table's heads, which keeps the first lines of a listing over its count. */
  const TABLE_RULE = /^-+ +-/;

  /* Whether `step`, a GitHub CLI step, its words `w`, views or lists something: a search, an api call that reads a path
     other than a run's logs, or a view, a list, a diff or a status of an issue, a pull request and the like, without
     its log. */
  function ghViews(w, step) {
    if (w[1] === 'search') return true;
    if (w[1] === 'api') return /^[a-z/]/.test(w[2] || '') && !/\/logs\b| -[XfF]| --(?:method|field|raw-field|input)/.test(step.slice('gh api '.length));
    return GH_THINGS.has(w[1]) && GH_VIEWS.has(w[2]) && !w.slice(3).some((x) => x.startsWith('--log'));
  }

  /* Whether `step`, one step of a command with its quoted words taken out, lists what it found. Its words are parted
     by single spaces, as a command is typed. A GitHub CLI step counts only for an output that folds (`long`), as
     the Claude Code panel counts it; `long` left out counts it always. */
  function listingStep(step, long) {
    const w = step.split(' ');
    if (LISTS.has(w[0])) return true;
    if (w[0] === 'sed') return w[1] === '-n';
    if (w[0] === 'git') {
      if (GIT_VIEWS.has(w[1])) return true;
      let i = 1;
      for (;;) {
        if (w[i] === '--no-pager') i += 1;
        else if (w[i] === '-C' && w[i + 1]) i += 2;
        else break;
      }
      return GIT_OPTED_VIEWS.has(w[i]);
    }
    if (w[0] === 'gh') return long !== false && ghViews(w, step);
    return false;
  }

  /* Whether every step of `command` lists what it found, so that each line of what it printed is a record of its own:
     false for no command, for one whose steps are unsure, and for one with an empty step (a trailing ;, a ||). `long`
     as listingStep takes it. */
  function listsOnly(command, long) {
    const c = String(command || '');
    if (!c.trim() || UNSURE.test(c)) return false;
    const bare = c.trim().replace(QUOTED, '_');
    if (/['"]/.test(bare)) return false;
    return bare.split(STEPS).every((s) => listingStep(s.trim(), long));
  }

  /* The index of the first line of `lines` that wraps, lines.length for none, for the output of `command` shown in a
     box that is `folded` or not. `total`, from the page, is how many lines the whole output has, of which
     `lines` may be the last (those under the row of a fold); left out, `lines` is all of it and a GitHub CLI step
     lists always. */
  function wrapsFrom(command, lines, folded, total) {
    const n = lines.length;
    const all = total == null ? n : total;
    if (folded || listsOnly(command, total == null ? undefined : all > HEAD_SHOWN + HEAD_SPARE)) return n;
    const last = lines.slice(-ALL_WRAP).map((l) => COLUMNS.test(l));
    if (last.length >= 2 && last[last.length - 1] && last[last.length - 2]) return n;
    return all > ALL_WRAP || last.includes(true) ? n - 1 : 0;
  }

  /* An output as the page draws and folds it: without the blank lines it starts with and the blanks it ends
     with. */
  const trimmed = (text) => String(text || '').replace(/^(?:[ \t]*\n)+/, '').trimEnd();

  /* The index of the first of the last TAIL_SHOWN lines of `lines`, past any blank ones; 0 for lines that do not fold,
     HEAD_SPARE or fewer before those. */
  function tailFrom(lines) {
    let at = lines.length - TAIL_SHOWN;
    if (at <= HEAD_SPARE) return 0;
    while (at < lines.length && !lines[at].trim()) at++;
    return at;
  }

  /* How many of the first lines of `lines` show over the row of a fold whose hidden lines end before line `from`: the
     first HEAD_KEPT, without blank ones at their end, while more than HEAD_SPARE are left out; `from` (nothing left
     out) otherwise. */
  function keptOver(lines, from) {
    if (from - HEAD_KEPT <= HEAD_SPARE) return from;
    let kept = HEAD_KEPT;
    while (kept > 0 && !lines[kept - 1].trim()) kept--;
    return kept;
  }

  /*
   * How the page folds `text`, what `command` printed: null when it shows whole; else { head, hidden, total }
   * for a listing, `head` the lines over the count under the box, `hidden` how many are left out, `total` how many the
   * output has; and for any other command { head, hidden, rest, tail, total }, `rest` the lines left out and `tail`
   * those under the row with the count. The output is trimmed first.
   */
  function foldOf(command, text) {
    const lines = trimmed(text).split('\n');
    const from = tailFrom(lines);
    const total = lines.length;
    if (listsOnly(command, from > 0)) {
      const rule = lines.slice(0, HEAD_SHOWN).findIndex((l) => TABLE_RULE.test(l));
      const shown = Math.max(HEAD_SHOWN, rule + 1 + HEAD_SPARE);
      if (total <= shown + HEAD_SPARE) return null;
      return { head: lines.slice(0, shown).join('\n'), hidden: total - shown, total };
    }
    if (!from) return null;
    const kept = keptOver(lines, from);
    if (kept >= from) return null;
    return { head: lines.slice(0, kept).join('\n'), hidden: from - kept, rest: lines.slice(kept, from).join('\n'), tail: lines.slice(from).join('\n'), total };
  }

  /* The count on the button over `n` lines left out, as the page words it. */
  const moreWords = (n) => `${Number(n).toLocaleString('en-US')} more line${n === 1 ? '' : 's'}`;

  /* How many characters the rows of `line` after its first are set in by when it wraps. */
  function hang(line) {
    if (String(line).includes('\t')) return 2;
    return Math.min(String(line).search(/[^ ]|$/), HANG_MOST) + 2;
  }

  /* The lines of `text`, a last line break not making a line of its own. */
  const linesOf = (text) => String(text || '').replace(/\n$/, '').split('\n');

  /* The lines of `text` as the box draws them: each with whether it wraps, is cut to two rows, and its hang. Of the
     `whole` output, shown after Show more or its count of more lines, every line wraps. `total` as wrapsFrom takes
     it: lines that end an output longer than they are, under the row of a fold, are in a box that folds, so a line of
     them that wraps is cut to two rows. */
  function lineShapes(command, text, folded, whole, total) {
    const lines = linesOf(text);
    const from = whole ? 0 : wrapsFrom(command, lines, folded, total);
    const under = total != null && total > lines.length;
    return lines.map((line, i) => {
      const wraps = i >= from;
      return { line, wraps, clamp: wraps && (from > 0 || under), hang: wraps ? hang(line) : 2 };
    });
  }

  /* Whether a line of the box `pre` is cut short or has rows left out. */
  function cuts(pre) {
    for (const s of pre.children) {
      if (!s.classList.contains('out-line')) continue;
      if (s.scrollWidth - s.clientWidth > 1 || s.scrollHeight - s.clientHeight > 1) return true;
    }
    return false;
  }

  /* The box's foot while it is not folded: Show more and Open in editor while something in it is cut. */
  function foot(entry) {
    if (!entry.outLined || !entry.outLined.watched) return;
    const cut = cuts(entry.outPre);
    entry.outCut = cut;
    entry.outMore.hidden = !cut;
    entry.outOpen.hidden = !cut;
    if (cut) {
      if (entry.outMore.textContent !== SHOW_MORE) entry.outMore.textContent = SHOW_MORE;
      entry.outMore.title = 'Show the whole output';
    }
  }

  /* The boxes watched for a change of size, each to its entry; one observer for each page's window. */
  const watched = new WeakMap();
  const observers = new WeakMap();
  function watch(entry, on) {
    const pre = entry.outPre;
    const win = pre.ownerDocument.defaultView;
    if (!win || !win.ResizeObserver) return;
    let observer = observers.get(win);
    if (!observer) {
      observer = new win.ResizeObserver((list) => {
        for (const r of list) { const e = watched.get(r.target); if (e) foot(e); }
      });
      observers.set(win, observer);
    }
    observer.unobserve(pre);
    watched.delete(pre);
    if (!on) return;
    watched.set(pre, entry);
    /* Observed afresh, the box is measured once it is next laid out, its words having changed. */
    observer.observe(pre);
  }

  /* Has a copy of words on the page of `doc` take the lines a fold over the middle of an output leaves out, as the
     Claude Code panel's does: those of a fold the selection holds whole are shown for the copy and hidden again before
     the page is next drawn. One listener for each page's window. */
  const copying = new WeakSet();
  function copiesRest(doc) {
    const win = doc.defaultView;
    if (!win || copying.has(win) || typeof doc.addEventListener !== 'function') return;
    copying.add(win);
    doc.addEventListener('copy', () => {
      const sel = win.getSelection && win.getSelection();
      if (!sel || !sel.rangeCount) return;
      const shown = [...doc.querySelectorAll('.out-rest[hidden]')].filter((e) => sel.containsNode(e));
      if (!shown.length) return;
      for (const e of shown) e.hidden = false;
      win.requestAnimationFrame(() => { for (const e of shown) e.hidden = true; });
    }, true);
  }

  /* Puts the box's count of more lines and its Open in editor (entry.outMore, entry.outOpen) in `row`, the row of a
     fold, or back where the page put them, under the box, for no row: a marker is left where each was. */
  function dock(entry, row) {
    const parts = [entry.outMore, entry.outOpen].filter(Boolean);
    if (!entry.outSpots) {
      if (!row) return;
      entry.outSpots = parts.map((p) => {
        const spot = p.ownerDocument.createComment('');
        p.before(spot);
        return spot;
      });
    }
    if (row) { row.append(...parts); return; }
    parts.forEach((p, i) => { const spot = entry.outSpots[i]; if (spot && spot.parentNode) spot.replaceWith(p); });
    entry.outSpots = null;
  }

  /*
   * Draws `text`, what a command printed as far as the box shows it, in the box of `entry` (its outPre, outBox,
   * outMore and outOpen), for the command `command`: `folded` when the rest is behind the box's count of more lines,
   * `whole` when it is all of the output, shown after Show more or that count. Called after the page has set the box's
   * foot for the output; a box that is neither keeps the Show more it last had until it is measured again.
   *
   * `page`, from the page: { total }, how many lines the whole output has, and for a fold over the middle of it
   * { tail, rest } too, `text` then the lines over the row of the fold, `tail` those under it and `rest` those left
   * out, which the row holds (outRest) for the page's search and a hidden block under it holds for a copy; the row has
   * the box's count and Open in editor (dock).
   */
  function paint(entry, text, command, folded, whole, page) {
    const pre = entry.outPre;
    const short = !folded && !whole;
    const middle = !!page && typeof page.tail === 'string';
    const total = page ? page.total : undefined;
    const key = `${folded ? 1 : 0}${whole ? 1 : 0}${page ? total : ''}\u0000${command}\u0000${text}\u0000${middle ? page.tail : ''}`;
    if (!entry.outLined || entry.outLined.key !== key) {
      const doc = pre.ownerDocument;
      const span = (s, end) => {
        const out = doc.createElement('span');
        out.className = s.wraps ? `out-line out-wraps${s.clamp ? ' out-clamp' : ''}` : 'out-line';
        if (s.hang !== 2) out.style.setProperty('--hang', `${s.hang}ch`);
        out.textContent = end ? s.line : `${s.line}\n`;
        return out;
      };
      if (middle) {
        const head = lineShapes(command, text, true, false, total);
        const tail = lineShapes(command, page.tail, false, false, total);
        const row = doc.createElement('span');
        row.className = 'out-fold';
        row.outRest = String(page.rest || '');
        /* The lines left out, hidden under the row, where a copy of the box's words takes them (copiesRest). */
        const rest = doc.createElement('span');
        rest.className = 'out-rest';
        rest.hidden = true;
        rest.textContent = `${row.outRest}\n`;
        pre.replaceChildren(...head.map((s) => span(s, false)), row, rest, ...tail.map((s, i) => span(s, i === tail.length - 1)));
        dock(entry, row);
        copiesRest(doc);
      } else {
        dock(entry, null);
        const shapes = lineShapes(command, text, folded, whole, total);
        pre.replaceChildren(...shapes.map((s, i) => span(s, i === shapes.length - 1)));
      }
      entry.outLined = { key, watched: short };
      entry.outCut = false;
      watch(entry, short);
    }
    /* Whatever writes the box's text as one run next writes it afresh. */
    entry.outShown = null;
    entry.outBox.classList.add('out-lined');
    if (short && entry.outCut) {
      entry.outMore.hidden = false;
      entry.outOpen.hidden = false;
      if (entry.outMore.textContent !== SHOW_MORE) entry.outMore.textContent = SHOW_MORE;
      entry.outMore.title = 'Show the whole output';
    }
  }

  /* Show less over the whole of a listing's output on a Claude Code page, folded under its box until its count of more
     lines is pressed, as the panel's new look shows it: a button floating at the right of the box's first line
     (entry.outLess), drawn as claude-out-tail.css draws the one over an output unfolded from its middle and marked
     `data-out-whole` for the page's press of it, and the box drawn whole, as tall as its lines (`out-whole`). `on`
     false takes both away. */
  function less(entry, on) {
    const pre = entry.outPre;
    if (on && !entry.outLess) {
      const b = pre.ownerDocument.createElement('button');
      b.type = 'button';
      b.className = 'out-less out-less-top';
      b.dataset.outWhole = '';
      b.textContent = SHOW_LESS;
      entry.outLess = b;
    }
    entry.outBox.classList.toggle('out-whole', !!on);
    if (!entry.outLess) return;
    if (on) { if (pre.firstChild !== entry.outLess) pre.prepend(entry.outLess); } else entry.outLess.remove();
  }

  /* The box of `entry` back to its text as one run, for the page to write: no lines, not watched, its count and Open in
     editor back under it. */
  function clear(entry) {
    if (!entry.outLined) return;
    dock(entry, null);
    entry.outLined = null;
    entry.outCut = false;
    entry.outShown = null;
    entry.outBox.classList.remove('out-lined');
    watch(entry, false);
  }

  return { listsOnly, listingStep, wrapsFrom, hang, lineShapes, linesOf, cuts, foot, paint, clear, less, dock, copiesRest, trimmed, tailFrom, keptOver,
    foldOf, moreWords, HANG_MOST, ALL_WRAP, SHOW_MORE, SHOW_LESS, HEAD_SHOWN, HEAD_SPARE, HEAD_KEPT, TAIL_SHOWN };
}));
