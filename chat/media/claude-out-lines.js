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
 *           --hang); after kept lines, or in an output of more than OPENS_PAST characters, at most two rows of it, the
 *           second cut short with "…" (`out-clamp`)
 *
 * Which lines wrap (wrapsFrom): none of an output folded behind its count of more lines, and none of one printed by a
 * command each of whose steps lists what it found (listsOnly: cat, grep, ls, git log and the like); of any other
 * command's output the last line, or all of it when it has three lines or fewer, and none when its last two lines are
 * laid out in columns (two spaces or a tab after a word). Once the box shows the whole output, after Show more or its
 * count of more lines, every line wraps, none cut to two rows.
 *
 * A box that is not folded, with a line cut short or rows of a line left out, shows "Show more" and Open in editor under
 * it, as the panel does; Show more has the page show the whole output, every line wrapping. When its lines cut to two
 * rows leave out one row in all, and no line is cut short, that row shows too and nothing is cut (`out-row-spare`,
 * cutRows). That is worked out again whenever the box changes size (watch).
 *
 * On either page a long output folds as the panel folds it (foldOf), the output first without its blank lines at
 * the start and its blanks at the end (trimmed). Of more than HEAD_SHOWN + HEAD_SPARE lines from a command that
 * lists what it found, the first HEAD_SHOWN show (more when a line of dashes under a table's heads comes among them)
 * over a count of the rest. Any other command's shows its first HEAD_KEPT lines, a row with the count of the lines
 * left out and Open in editor at its right, then its last TAIL_SHOWN lines, the last of them wrapping onto two rows
 * at most; past HEAD_SHOWN + HEAD_SPARE lines, while more than HEAD_SPARE would be left out, and with no blank lines
 * at the edges of what is left out. The page's count and Open in editor stand in that row while it shows (dock); the
 * lines it leaves out stay in the box, hidden, and a copy of the box's words takes them (copiesRest). Each press of a
 * listing's count shows some more of its lines, every line wrapping, as many as take 40 rows of the box the first time
 * and twice as many again each time after, a line counted in the rows it wraps onto (shownOf), and under them the count
 * of those still left out, Show less and Open in editor (pressedOf, less); a pressed fold over the middle is
 * claude-out-tail.js's to draw.
 *
 * The box of an output of more than ALL_WRAP lines or OPENS_PAST characters, of one shown whole and of one with a line
 * cut is a stop of the Tab key, Enter on it opening the output in an editor, its Open in editor no stop then (stops).
 *
 * Its functions but paint, pressedOf, clear, less, stops and the box's foot have no DOM, so the tests can require it. The pages load it as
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
  /* An output of more characters than this has its wrapping lines cut to CLAMP_ROWS rows while the box is not folded
     and not shown whole, as the panel cuts an output it opens in an editor; one row more shows when that is all they
     leave out (cutRows). */
  const OPENS_PAST = 250;
  const CLAMP_ROWS = 2;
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
  /* A PowerShell command as the Claude Code panel reads it for a listing: what it runs after a first cd or Set-Location
     to a folder and an opening parenthesis, when that is one statement; the cmdlets and aliases that list or shape what
     they found; what reads on or picks the last lines, which does not list; and the first line of an error record. */
  const PS_RUNS = /^(?:(?:cd|Set-Location) [^;&|\n(]+; *)?\(?([^;&\s][^;&\n]*)$/i;
  const PS_LISTS = /^(?:Get-\w+|Format-(?:Table|List|Wide)|ConvertFrom-\w+|(?:Select|Where|Sort)(?:-Object)?|Select-String|Out-String|gc|gci|sls|ft|fl|\?|\$_\S*|cat|ls|dir|(?:cmd \/c )?(?:type|findstr))(?: |$)/i;
  const PS_FOLLOWS = / -(?:Ta|Last|Wait)|\[-/i;
  const PS_ERROR = /^ *\+ CategoryInfo +: /;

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
  function listsOnly(command, long, ps) {
    const c = String(command || '');
    if (!c.trim() || UNSURE.test(c)) return false;
    const bare = c.trim().replace(QUOTED, '_');
    if (/['"]/.test(bare)) return false;
    /* `ps`, for a PowerShell command, the lines of all it printed: an output that folds is a listing when the one
       statement it runs is a pipeline each of whose parts lists or shapes what it found, none reading on, and the
       output holds no error record. */
    const runs = ps && long && (PS_RUNS.exec(bare) || [])[1];
    if (runs) {
      return !PS_FOLLOWS.test(runs) && !ps.some((l) => PS_ERROR.test(l))
        && runs.split(/[|({]/).map((s) => s.trim()).every((s) => listingStep(s, long) || PS_LISTS.test(s));
    }
    return bare.split(STEPS).every((s) => listingStep(s.trim(), long));
  }

  /* The index of the first line of `lines` that wraps, lines.length for none, for the output of `command` shown in a
     box that is `folded` or not. `total`, from the page, is how many lines the whole output has, of which
     `lines` may be the last (those under the row of a fold); left out, `lines` is all of it and a GitHub CLI step
     lists always. */
  function wrapsFrom(command, lines, folded, total, ps) {
    const n = lines.length;
    const all = total == null ? n : total;
    if (folded || listsOnly(command, total == null ? undefined : all > HEAD_SHOWN + HEAD_SPARE, ps)) return n;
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
   * How the page folds `text`, what `command` printed (`ps` for a PowerShell command): null when it shows whole; else
   * { head, hidden, rest, total } for a listing, `head` the lines over the count under the box, `hidden` how many are
   * left out, `rest` those lines, `total` how many the output has; and for any other command
   * { head, hidden, rest, tail, total }, `tail` the lines under the row with the count. The output is trimmed first.
   */
  function foldOf(command, text, ps) {
    const lines = trimmed(text).split('\n');
    const from = tailFrom(lines);
    const total = lines.length;
    if (listsOnly(command, from > 0, ps ? lines : undefined)) {
      const rule = lines.slice(0, HEAD_SHOWN).findIndex((l) => TABLE_RULE.test(l));
      const shown = Math.max(HEAD_SHOWN, rule + 1 + HEAD_SPARE);
      if (total <= shown + HEAD_SPARE) return null;
      return { head: lines.slice(0, shown).join('\n'), hidden: total - shown, rest: lines.slice(shown).join('\n'), total };
    }
    if (!from) return null;
    const kept = keptOver(lines, from);
    if (kept >= from) return null;
    return { head: lines.slice(0, kept).join('\n'), hidden: from - kept, rest: lines.slice(kept, from).join('\n'), tail: lines.slice(from).join('\n'), total };
  }

  /* How many rows of the lines a listing's fold leaves out show after `presses` presses of its count, as the Claude Code
     panel shows them: 40, then 120, 280 and so on in all, each line counted in the rows it takes at the box's width
     (shownOf). */
  const STEP_SHOWN = 40;
  const stepShown = (presses) => STEP_SHOWN * (2 ** presses - 1);
  /* A character's width in ems, and the columns a box's width is taken to hold fewer than it measures; a line longer
     than WIDE_ROWS rows of the box counts among those that share the rows a press shows, SHARERS of them at most. */
  const CHAR_EM = 0.6;
  const SPARE_COLUMNS = 2;
  const WIDE_ROWS = 10;
  const SHARERS = 4;

  /* The columns a line of a box whose text is `width` pixels wide holds at text `fontSize` pixels high. */
  function columnsOf(width, fontSize) {
    const x = width / ((fontSize || 13) * CHAR_EM) - SPARE_COLUMNS;
    return x > 1 ? Math.floor(x) : STEP_SHOWN;
  }
  /* How many of all `lines` share the rows a press shows, at `columns` a row. */
  function sharersOf(lines, columns) {
    return Math.min(lines.filter((l) => l.length > WIDE_ROWS * columns).length || 1, SHARERS);
  }
  /* How many of `lines`, from the first, `presses` presses show at `columns` a row, `sharers` of all the lines sharing:
     a line takes the rows it wraps onto, those of one longer than the rows a press shares out counted as that many; all
     of them once no more than HEAD_SPARE are left. */
  function shownOf(lines, presses, columns, sharers) {
    let n = 0;
    for (let rows = presses > 0 ? stepShown(presses) : 0; rows > 0 && n < lines.length; n++) {
      rows -= Math.min(Math.ceil(lines[n].length / columns) || 1, stepShown(1) / sharers);
    }
    return n > 0 && lines.length - n <= HEAD_SPARE ? lines.length : n;
  }

  /* The fold `fold` (foldOf) of a listing after `presses` presses of its count: null, the whole output, which the box
     draws as far as the presses show (paint); unpressed, the fold itself. */
  function unfold(fold, presses) {
    if (!fold || !presses) return fold;
    return null;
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
     them that wraps is cut to two rows; so is one of a box neither folded nor whole whose output has more than
     OPENS_PAST characters, one long line alone too. */
  function lineShapes(command, text, folded, whole, total, ps) {
    const lines = linesOf(text);
    const from = whole ? 0 : wrapsFrom(command, lines, folded, total, ps);
    const under = total != null && total > lines.length;
    const long = !folded && !whole && String(text || '').length > OPENS_PAST;
    return lines.map((line, i) => {
      const wraps = i >= from;
      return { line, wraps, clamp: wraps && (from > 0 || under || long), hang: wraps ? hang(line) : 2 };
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

  /* How many rows the lines of the box `pre` leave out, as the panel counts them: those past CLAMP_ROWS of each line cut
     to two rows; Infinity while a line is cut short at the box's edge. */
  function cutRows(pre) {
    const win = pre.ownerDocument.defaultView;
    let rows = 0;
    for (const s of pre.children) {
      if (!s.classList.contains('out-line')) continue;
      if (s.scrollWidth - s.clientWidth > 1) return Infinity;
      if (!s.classList.contains('out-clamp')) {
        if (s.scrollHeight - s.clientHeight > 1) return Infinity;
        continue;
      }
      const lh = parseFloat(win.getComputedStyle(s).lineHeight);
      if (lh > 0) rows += Math.max(0, Math.round(s.scrollHeight / lh) - CLAMP_ROWS);
    }
    return rows;
  }

  /* The box's foot while it is not folded: Show more and Open in editor while something in it is cut; a single row
     left out shows with the lines (`out-row-spare`), unless the focus is on Show more, which then stays, as the panel
     keeps a box the focus is on the button of. */
  function foot(entry) {
    if (!entry.outLined || !entry.outLined.watched) return;
    const rows = cutRows(entry.outPre);
    const held = !entry.outMore.hidden && entry.outMore.ownerDocument.activeElement === entry.outMore;
    const spare = !held && rows === 1;
    entry.outPre.classList.toggle('out-row-spare', spare);
    const cut = !spare && rows > 0;
    entry.outCut = cut;
    stops(entry, !!entry.outOpens || cut);
    entry.outMore.hidden = !cut;
    entry.outOpen.hidden = !cut;
    if (cut) {
      if (entry.outMore.textContent !== SHOW_MORE) entry.outMore.textContent = SHOW_MORE;
      entry.outMore.title = 'Show the whole output';
    }
  }

  /* The boxes watched for size changes, each mapped to its entry; one observer for each page's window. A box's foot is
     worked out in the frame after the observer reports its size, not during the observer's callback (footSoon): Show
     more, Open in editor and a spared row change the height of the box's row, which chat.js watches as a row of the
     log. Changed during the callback, that row's new height would be left for the next frame, and the browser would
     report "ResizeObserver loop completed with undelivered notifications" as an error of the page. */
  const watched = new WeakMap();
  const observers = new WeakMap();
  /* For each window, the entries whose foot is worked out in its next frame; a window without animation frames works
     them out at once. */
  const feetDue = new WeakMap();
  function footSoon(win, entry) {
    if (typeof win.requestAnimationFrame !== 'function') { foot(entry); return; }
    let due = feetDue.get(win);
    if (!due) {
      due = new Set();
      feetDue.set(win, due);
      win.requestAnimationFrame(() => {
        feetDue.delete(win);
        for (const e of due) if (watched.get(e.outPre) === e) foot(e);
      });
    }
    due.add(entry);
  }
  function watch(entry, on) {
    const pre = entry.outPre;
    const win = pre.ownerDocument.defaultView;
    if (!win || !win.ResizeObserver) return;
    let observer = observers.get(win);
    if (!observer) {
      observer = new win.ResizeObserver((list) => {
        for (const r of list) { const e = watched.get(r.target); if (e) footSoon(win, e); }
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
      /* A listing's block ends its box, where a selection of the box ends at the last line shown, the end of the
         selection then put in that line or in the box after it: the block is held then, and the selection is taken on to
         the box's end once it shows. */
      const ends = (e) => {
        const prev = e.previousElementSibling;
        if (e.nextSibling || !prev || typeof sel.getRangeAt !== 'function') return false;
        const r = sel.getRangeAt(0);
        const box = e.parentNode;
        return prev.contains(r.endContainer) || (r.endContainer === box && r.endOffset > [...box.childNodes].indexOf(prev));
      };
      const shown = [...doc.querySelectorAll('.out-rest[hidden]')].filter((e) => sel.containsNode(e) || ends(e));
      if (!shown.length) return;
      for (const e of shown) e.hidden = false;
      const last = shown[shown.length - 1];
      if (!sel.containsNode(last) && typeof sel.getRangeAt === 'function') {
        const range = sel.getRangeAt(0).cloneRange();
        range.setEnd(last.parentNode, last.parentNode.childNodes.length);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      win.requestAnimationFrame(() => { for (const e of shown) e.hidden = true; });
    }, true);
  }

  /* Puts the box's count of more lines and its Open in editor (entry.outMore, entry.outOpen) in `row`, the row of a
     fold, or back where the page put them, under the box, for no row: a marker is left where each was. Ones already in
     the row stay put, so that a press on one is not lost. */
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
    if (row) { if (parts.some((p) => p.parentNode !== row)) row.append(...parts); return; }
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
   * the box's count and Open in editor (dock). For a listing folded over the count under the box, { rest } has the lines
   * left out, which a hidden block after those shown holds for a copy. `ps`, for a PowerShell command, the lines of all
   * it printed, as listsOnly takes them.
   *
   * A listing drawn whole once its count is pressed (entry.outPresses) shows its first lines and as many of the rest as
   * the presses show at the box's width then (pressedOf), every line wrapping, one longer than the rows they share out
   * cut to them (`out-rows`, --rows), the rest hidden after them for a copy; entry.outListLeft is how many (less).
   * A box of an output of more than ALL_WRAP lines or OPENS_PAST characters, or shown whole, is a stop of the Tab key
   * (stops), and so is a short one once its foot finds a line cut (foot).
   */
  function paint(entry, text, command, folded, whole, page) {
    const pre = entry.outPre;
    const short = !folded && !whole;
    const middle = !!page && typeof page.tail === 'string';
    const total = page ? page.total : undefined;
    const list = whole && entry.outPresses > 0 ? pressedOf(entry, command, text, !!(page && page.ps)) : null;
    entry.outListLeft = list ? list.left.length : undefined;
    /* Not pressed open, the box is measured afresh at its next press. */
    if (!list) entry.outListAt = 0;
    const key = `${folded ? 1 : 0}${whole ? 1 : 0}${page ? total : ''}${page && page.ps ? 'p' : ''}${list ? `L${entry.outPresses}:${list.columns}:${list.sharers}` : ''}\u0000${command}\u0000${text}\u0000${middle ? page.tail : ''}`;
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
        const head = lineShapes(command, text, true, false, total, page.ps).map((s) => span(s, false));
        const tail = lineShapes(command, page.tail, false, false, total, page.ps);
        const tails = tail.map((s, i) => span(s, i === tail.length - 1));
        /* The row the box was last folded with stays, the count and Open in editor in it: a running command's output
           grows with each update, and a press on either, taken out of the page and put back, would give no click. */
        const kept = entry.outFold && entry.outFold.row.parentNode === pre && entry.outFold.rest.parentNode === pre ? entry.outFold : null;
        const row = kept ? kept.row : doc.createElement('span');
        row.className = 'out-fold';
        row.outRest = String(page.rest || '');
        /* The lines left out, hidden under the row, where a copy of the box's words takes them (copiesRest). */
        const rest = kept ? kept.rest : doc.createElement('span');
        rest.className = 'out-rest';
        rest.hidden = true;
        rest.textContent = `${row.outRest}\n`;
        if (kept) {
          for (const n of Array.from(pre.childNodes)) if (n !== row && n !== rest) n.remove();
          if (rest.previousSibling !== row) row.after(rest);
          row.before(...head);
          rest.after(...tails);
        } else pre.replaceChildren(...head, row, rest, ...tails);
        entry.outFold = { row, rest };
        dock(entry, row);
        copiesRest(doc);
      } else if (list) {
        entry.outFold = null;
        dock(entry, null);
        const kept = lineShapes(command, list.shown.join('\n'), false, true).map((s, i) => {
          const out = span(s, !list.left.length && i === list.shown.length - 1);
          if (s.line.length > list.most * list.columns) { out.classList.add('out-rows'); out.style.setProperty('--rows', String(list.most)); }
          return out;
        });
        if (list.left.length) {
          /* The lines the presses leave out, hidden after those shown, where a copy of the box's words takes them. */
          const rest = doc.createElement('span');
          rest.className = 'out-rest';
          rest.hidden = true;
          rest.textContent = list.left.join('\n');
          pre.replaceChildren(...kept, rest);
          copiesRest(doc);
        } else pre.replaceChildren(...kept);
      } else {
        entry.outFold = null;
        dock(entry, null);
        const shapes = lineShapes(command, text, folded, whole, total, page && page.ps);
        const rest = folded && page && typeof page.rest === 'string' && page.rest ? doc.createElement('span') : null;
        if (rest) {
          /* A listing's lines left out, hidden after those it shows, where a copy of the box's words takes them. */
          rest.className = 'out-rest';
          rest.hidden = true;
          rest.textContent = page.rest;
          pre.replaceChildren(...shapes.map((s) => span(s, false)), rest);
          copiesRest(doc);
        } else pre.replaceChildren(...shapes.map((s, i) => span(s, i === shapes.length - 1)));
      }
      entry.outLined = { key, watched: short };
      entry.outCut = false;
      /* The row a short box was given back is its foot's to give again (foot). */
      pre.classList.remove('out-row-spare');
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
    entry.outOpens = whole || (total != null ? total : linesOf(text).length) > ALL_WRAP || String(text || '').length > OPENS_PAST;
    stops(entry, entry.outOpens || (short && entry.outCut));
  }

  /*
   * What a listing's box shows once its count has been pressed entry.outPresses times, the whole output `text` of
   * `command` (`ps` for a PowerShell command): null for an output that is no listing's fold; else { shown, left,
   * columns, sharers, most }, `shown` its first lines and the rest the presses show (shownOf), `left` the lines after
   * them, `most` the rows a line of them may take. The columns of the box, and at the first press how many lines share,
   * are measured at each press and kept for it, as the panel measures them when its count is pressed.
   */
  function pressedOf(entry, command, text, ps) {
    const fold = foldOf(command, text, ps);
    if (!fold || 'tail' in fold) return null;
    const presses = entry.outPresses;
    const all = trimmed(text).split('\n');
    const head = fold.head.split('\n');
    const rest = fold.rest.split('\n');
    if (entry.outListAt !== presses || !entry.outListCols) {
      const pre = entry.outPre;
      const win = pre.ownerDocument.defaultView;
      const cs = win && win.getComputedStyle ? win.getComputedStyle(pre) : null;
      const inner = cs ? pre.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) : 0;
      entry.outListCols = columnsOf(inner, cs ? parseFloat(cs.fontSize) : 0);
      if (presses === 1 || !entry.outListSharers) entry.outListSharers = sharersOf(all, entry.outListCols);
      entry.outListAt = presses;
    }
    const columns = entry.outListCols;
    const sharers = entry.outListSharers;
    const n = shownOf(rest, presses, columns, sharers);
    return { shown: [...head, ...rest.slice(0, n)], left: rest.slice(n), columns, sharers, most: Math.ceil(stepShown(presses) / sharers) };
  }

  /* What the box of a long output says a press of Enter on it does, in the panel's words. */
  const OPENS_WORDS = 'Press Enter to open the full text in an editor tab';

  /* The box of `entry` a stop of the Tab key while `on` (`data-out-stop`), Enter or Space on it opening the output in an
     editor as its Open in editor does, which leaves the Tab order then, as the panel has an output's box and those
     words; focused from the keyboard, the box's row is ringed (`out-ringed`), as the panel rings the row of the box. */
  function stops(entry, on) {
    const pre = entry.outPre;
    if (!pre || !pre.dataset || typeof pre.addEventListener !== 'function' || typeof pre.getAttribute !== 'function') return;
    if (on && !entry.outKeys) {
      entry.outKeys = true;
      pre.addEventListener('keydown', (e) => {
        if (e.target !== pre || !('outStop' in pre.dataset) || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        if (!e.repeat) entry.outOpen.click();
      });
      pre.addEventListener('focus', () => entry.outBox.classList.toggle('out-ringed', 'outStop' in pre.dataset && pre.matches(':focus-visible')));
      pre.addEventListener('blur', () => entry.outBox.classList.remove('out-ringed'));
    }
    if (on) {
      if (!('outStop' in pre.dataset)) pre.dataset.outStop = '';
      if (pre.getAttribute('tabindex') !== '0') pre.setAttribute('tabindex', '0');
      pre.setAttribute('aria-description', OPENS_WORDS);
      entry.outOpen.setAttribute('tabindex', '-1');
    } else if ('outStop' in pre.dataset) {
      delete pre.dataset.outStop;
      pre.removeAttribute('tabindex');
      pre.removeAttribute('aria-description');
      entry.outOpen.removeAttribute('tabindex');
      entry.outBox.classList.remove('out-ringed');
    }
  }

  /*
   * Show less under a listing's output on a Claude Code or OpenCode page once its count of more lines under the box is
   * pressed, as the panel's new look shows it: a button after the count, before Open in editor (entry.outLess), marked
   * `data-out-whole` for the page's press of it, and the box as tall as the lines it shows (`out-whole`). The count then
   * says how many lines the presses leave out (paint), and goes once they show them all, the focus going from it to
   * Show less when it had it. `on` false takes all that away.
   */
  function less(entry, on) {
    if (on && !entry.outLess) {
      const b = entry.outPre.ownerDocument.createElement('button');
      b.type = 'button';
      b.className = 'out-less out-less-list';
      b.dataset.outWhole = '';
      b.textContent = SHOW_LESS;
      entry.outLess = b;
    }
    if (!on) {
      if (entry.outLess) entry.outLess.remove();
      entry.outBox.classList.remove('out-whole');
      return;
    }
    if (entry.outLess.previousElementSibling !== entry.outMore) entry.outMore.after(entry.outLess);
    entry.outBox.classList.add('out-whole');
    const left = entry.outListLeft > 0 ? entry.outListLeft : 0;
    const more = entry.outMore;
    const had = more.ownerDocument.activeElement === more;
    more.hidden = !left;
    if (left) {
      const words = moreWords(left);
      if (more.textContent !== words) more.textContent = words;
      more.title = '';
    } else if (had) entry.outLess.focus({ preventScroll: true });
    entry.outOpen.hidden = false;
  }

  /* The box of `entry` back to its text as one run, for the page to write: no lines, not watched, its count and Open in
     editor back under it. */
  function clear(entry) {
    if (entry.outPre && entry.outPre.dataset && 'outStop' in entry.outPre.dataset) stops(entry, false);
    if (!entry.outLined) return;
    dock(entry, null);
    entry.outFold = null;
    entry.outLined = null;
    entry.outCut = false;
    entry.outShown = null;
    entry.outBox.classList.remove('out-lined');
    entry.outPre.classList.remove('out-row-spare');
    watch(entry, false);
  }

  return { listsOnly, listingStep, wrapsFrom, hang, lineShapes, linesOf, cuts, cutRows, foot, paint, clear, less, stops, dock, copiesRest, trimmed, tailFrom,
    keptOver, foldOf, unfold, pressedOf, stepShown, columnsOf, sharersOf, shownOf, moreWords, HANG_MOST, ALL_WRAP, OPENS_PAST, CLAMP_ROWS, OPENS_WORDS,
    SHOW_MORE, SHOW_LESS, HEAD_SHOWN, HEAD_SPARE, HEAD_KEPT, TAIL_SHOWN, STEP_SHOWN, CHAR_EM, SPARE_COLUMNS, WIDE_ROWS, SHARERS };
}));
