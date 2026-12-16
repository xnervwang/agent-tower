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

  /* Whether `step`, a GitHub CLI step, its words `w`, views or lists something: a search, an api call that reads a path
     other than a run's logs, or a view, a list, a diff or a status of an issue, a pull request and the like, without
     its log. */
  function ghViews(w, step) {
    if (w[1] === 'search') return true;
    if (w[1] === 'api') return /^[a-z/]/.test(w[2] || '') && !/\/logs\b| -[XfF]| --(?:method|field|raw-field|input)/.test(step.slice('gh api '.length));
    return GH_THINGS.has(w[1]) && GH_VIEWS.has(w[2]) && !w.slice(3).some((x) => x.startsWith('--log'));
  }

  /* Whether `step`, one step of a command with its quoted words taken out, lists what it found. Its words are parted
     by single spaces, as a command is typed. */
  function listingStep(step) {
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
    if (w[0] === 'gh') return ghViews(w, step);
    return false;
  }

  /* Whether every step of `command` lists what it found, so that each line of what it printed is a record of its own:
     false for no command, for one whose steps are unsure, and for one with an empty step (a trailing ;, a ||). */
  function listsOnly(command) {
    const c = String(command || '');
    if (!c.trim() || UNSURE.test(c)) return false;
    const bare = c.trim().replace(QUOTED, '_');
    if (/['"]/.test(bare)) return false;
    return bare.split(STEPS).every((s) => listingStep(s.trim()));
  }

  /* The index of the first line of `lines` that wraps, lines.length for none, for the output of `command` shown in a
     box that is `folded` or not. */
  function wrapsFrom(command, lines, folded) {
    const n = lines.length;
    if (folded || listsOnly(command)) return n;
    const last = lines.slice(-ALL_WRAP).map((l) => COLUMNS.test(l));
    if (last.length >= 2 && last[last.length - 1] && last[last.length - 2]) return n;
    return n > ALL_WRAP || last.includes(true) ? n - 1 : 0;
  }

  /* How many characters the rows of `line` after its first are set in by when it wraps. */
  function hang(line) {
    if (String(line).includes('\t')) return 2;
    return Math.min(String(line).search(/[^ ]|$/), HANG_MOST) + 2;
  }

  /* The lines of `text`, a last line break not making a line of its own. */
  const linesOf = (text) => String(text || '').replace(/\n$/, '').split('\n');

  /* The lines of `text` as the box draws them: each with whether it wraps, is cut to two rows, and its hang. Of the
     `whole` output, shown after Show more or its count of more lines, every line wraps. */
  function lineShapes(command, text, folded, whole) {
    const lines = linesOf(text);
    const from = whole ? 0 : wrapsFrom(command, lines, folded);
    return lines.map((line, i) => {
      const wraps = i >= from;
      return { line, wraps, clamp: wraps && from > 0, hang: wraps ? hang(line) : 2 };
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

  /*
   * Draws `text`, what a command printed as far as the box shows it, in the box of `entry` (its outPre, outBox,
   * outMore and outOpen), for the command `command`: `folded` when the rest is behind the box's count of more lines,
   * `whole` when it is all of the output, shown after Show more or that count. Called after the page has set the box's
   * foot for the output; a box that is neither keeps the Show more it last had until it is measured again.
   */
  function paint(entry, text, command, folded, whole) {
    const pre = entry.outPre;
    const short = !folded && !whole;
    const key = `${folded ? 1 : 0}${whole ? 1 : 0}\u0000${command}\u0000${text}`;
    if (!entry.outLined || entry.outLined.key !== key) {
      const doc = pre.ownerDocument;
      const shapes = lineShapes(command, text, folded, whole);
      pre.replaceChildren(...shapes.map((s, i) => {
        const span = doc.createElement('span');
        span.className = s.wraps ? `out-line out-wraps${s.clamp ? ' out-clamp' : ''}` : 'out-line';
        if (s.hang !== 2) span.style.setProperty('--hang', `${s.hang}ch`);
        span.textContent = i < shapes.length - 1 ? `${s.line}\n` : s.line;
        return span;
      }));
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

  /* The box of `entry` back to its text as one run, for the page to write: no lines, not watched. */
  function clear(entry) {
    if (!entry.outLined) return;
    entry.outLined = null;
    entry.outCut = false;
    entry.outShown = null;
    entry.outBox.classList.remove('out-lined');
    watch(entry, false);
  }

  return { listsOnly, listingStep, wrapsFrom, hang, lineShapes, linesOf, cuts, foot, paint, clear, HANG_MOST, ALL_WRAP, SHOW_MORE };
}));
