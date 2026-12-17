// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long shell command in its call's box on a Claude Code or OpenCode page, folded as the Claude Code panel's new look
 * folds it (media/claude-command-fold.css; chat.js calls paint as it writes a shell call's box).
 *
 * A command of one line longer than LONG characters (takes):
 * - It shows its first ROWS rows of the box, the last of them ending in "…" (`cmd-folds` on the box, `--rows` on its
 *   command).
 * - Once the box is laid out, the rows the whole command takes are counted (rowsOf): one row more than it shows is
 *   shown too (`--spare`); more than that puts a row under the command, Show more where its words start and Open in
 *   editor at the right (footOf).
 * - Show more shows the whole command (shownRows), under Show less, which folds it again.
 * - Over its permission request's card folded to its title (lifted), it shows LIFTED_ROWS rows the same way, with Show
 *   more under them once more than one row more is hidden, as the panel's Bash row does then. A shorter command shows
 *   all its rows there too, as it does anywhere.
 *
 * A command of several lines whose box opens in an editor on a click whatever it shows, as the panel's does (opens:
 * longer than LONG characters, or of more than OPEN_LINES lines), each line a row block of its own in the box
 * (`cmd-row`, `cmd-lines` on the box; takesLines):
 * - Each line shows at most LINE_ROWS rows, the last ending in "…"; a line that starts a statement, in a command with
 *   lines kept after a here-document, START_ROWS, with the quiet "$" before it (`data-starts`).
 * - A command of more than MANY lines shows its first HEAD lines, blank lines at their end left out, and the row under
 *   them counts the others: "N more lines" (countWords) where the command's words start, Open in editor at the right.
 * - In a shell command with here-documents (script), the lines after the last one's end, from the first that is not
 *   only a closing word or bracket and at most TAIL of them (tailFrom), stay under the count, which is then a row of its
 *   own between the lines with a line across it (`cmd-mid`); the row under the box comes back once all the lines in
 *   between show. A single line in between shows rather than a count of it.
 * - A command of MANY lines or fewer with a line longer than CUT characters has the row under it, with Show more, while
 *   its lines hide more than one row between them (cutRows); a single hidden row is shown with them (`--spare`).
 * - Over its permission request's card folded to its title (lifted), each line shows LIFTED_ROWS rows while the lines
 *   are folded (`--rows` on the pre), the rows it hides counted from that.
 * - Each press of the count shows more of the lines it counts (revealed): STEP rows of them, then three times that,
 *   then seven times, each line counted by the rows it takes at the box's width (columnsOf), up to the share of a
 *   line that takes many (sharersOf); all of them once REST would be left at most. Every line then shows all its
 *   rows, but one too long for that share, which shows that many (capRows). The count stays while lines are left,
 *   with Show less after it, which folds them all again.
 *
 * Either way, Open in editor opens the command in an editor, as a click on its words does (chat.js partOpens); the
 * button pressed keeps the focus, or the first of them left once it is hidden; Show less keeps it where it was in the
 * view, and a count between the lines keeps the line over it.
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
  /* The rows a folded command shows, and the rows it is held to once Show more is pressed: all of them. */
  const ROWS = 4;
  const ALL = 99999;
  const SHOW_MORE = 'Show more';
  const SHOW_LESS = 'Show less';
  const OPEN = 'Open in editor';
  /* A command of more lines than this opens in an editor on a click whatever it shows. */
  const OPEN_LINES = 3;
  /* A command of more lines than MANY shows its first HEAD; a line shows LINE_ROWS rows, one that starts a statement
     START_ROWS. */
  const MANY = 5;
  const HEAD = 3;
  const LINE_ROWS = 2;
  const START_ROWS = ROWS;
  /* At most this many lines after a command's last here-document stay under the count. */
  const TAIL = 3;
  /* The rows the first press of a count shows, the most lines that share them, and how many rows of the box a line
     takes to share them. */
  const STEP = 40;
  const SHARERS = 4;
  const LONG_LINE = 10;
  /* All the lines show once at most this many would be left. */
  const REST = 3;
  /* A command of MANY lines or fewer has a row under it only with a line longer than this many characters. */
  const CUT = 24;
  /* How many characters of a command are read for its here-documents at most. */
  const BUDGET = 4000;
  /* A character of the box's font as a share of its size, to count the characters a row of the box holds. */
  const CHAR_EM = 0.6;

  const str = (text) => String(text == null ? '' : text);

  /* Whether command `text` folds as one line: one line, its end's spaces aside, longer than LONG characters. */
  function takes(text) {
    const t = str(text).trimEnd();
    return !t.includes('\n') && t.length > LONG;
  }

  /* Whether the box of command `text` opens in an editor on a click whatever it shows. */
  function opens(text) {
    const t = str(text);
    return t.length > LONG || t.split('\n').length > OPEN_LINES;
  }

  /* The lines of command `text`, blank space at its end left out. */
  const linesOf = (text) => str(text).trimEnd().split('\n');

  /* Whether command `text` folds by its lines: more than one line, its box opening on a click. */
  const takesLines = (text) => opens(text) && linesOf(text).length > 1;

  /* The rows a folded command of one line shows: ROWS, or all of them once Show more was pressed (`presses` over 0). */
  const shownRows = (presses) => (Number(presses) > 0 ? ALL : ROWS);
  /* The rows a folded command of one line, or each line of a folded command of several, shows over its permission
     request's card folded to its title: one, as the panel's Bash row shows it then. */
  const LIFTED_ROWS = 1;

  /* Whether the row of `entry` waits on its permission request with the card folded to its title, as the page leaves
     such a row: marked as waiting, and open again on its command rather than held shut (`held` false; chat.js). */
  const lifted = (entry) => !!entry && !!entry.el && !!entry.el.classList && entry.el.classList.contains('waiting') && entry.held === false;

  /*
   * What a folded one-line command that wraps to `rows` rows shows: { spare, more, less }. `presses` over 0 means Show
   * more was pressed, and `least` is how many rows show before a press (ROWS, or LIFTED_ROWS over a folded card). One
   * row past what it shows is shown with it (`spare`); more rows than that hidden give Show more; once pressed, Show
   * less. `rows` 0 is a box not laid out, which shows nothing under it.
   */
  function footOf(rows, presses, least = ROWS) {
    if (Number(presses) > 0) return { spare: false, more: false, less: true };
    const hidden = Math.max(0, (Number(rows) || 0) - least);
    return { spare: hidden === 1, more: hidden > 1, less: false };
  }

  /* The block words of a shell, +1 for those that open a block and -1 for those that close one. */
  const BLOCKS = new Map([['if', 1], ['while', 1], ['until', 1], ['for', 1], ['select', 1], ['{', 1], ['fi', -1], ['done', -1], ['}', -1]]);
  /* The words after which the next word names a program again. */
  const LEADS = /^(?:if|then|elif|else|while|until|do|time|[{!]|\w+\+?=.*)$/;
  /* A here-document's start: `<<` or `<<-`, then its end word, quoted or after a backslash or neither. */
  const DOC = /<<(-?)[ \t]*(['"]?)(\\?)([\w.-]+)\2/y;
  /* Where a word ends. */
  const WORD_END = /[\s;&|()<>'"`\\]/;

  /*
   * The statements and here-documents of shell command `lines`, as a shell reads them: { starts, lastEnd }, the lines
   * that start a statement outside a bracket, a quote or a block, and the line that ends the last here-document (-1 for
   * none); null for a command it cannot read through: a quote, a bracket, a block or a here-document not closed, a
   * function, a case or a coproc, an unquoted here-document line that ends in a backslash, or more than BUDGET
   * characters.
   */
  function script(lines) {
    const out = { starts: new Set(), lastEnd: -1 };
    const open = [];
    let blocks = 0;
    let left = BUDGET;
    let goesOn = false;
    let lead = true;
    let docs = [];
    for (let at = 0; at < lines.length; at++) {
      const line = str(lines[at]);
      left -= line.length;
      if (left <= 0 && line.length) return null;
      if (!open.length && !blocks && !goesOn && /^[ \t]*[^\s#]/.test(line)) out.starts.add(at);
      let joined = false;
      let slash = false;
      for (let i = 0; i < line.length;) {
        const top = open[open.length - 1];
        const ch = line[i];
        if (top === "'") {
          const j = line.indexOf("'", i);
          if (j < 0) i = line.length;
          else { open.pop(); i = j + 1; }
          continue;
        }
        if (top === '"') {
          if (ch === '\\') i += 2;
          else if (ch === '"') { open.pop(); i++; }
          else if (line.startsWith('$(', i)) { open.push('$('); lead = true; i += 2; }
          else if (ch === '`') { open.push('`'); lead = true; i++; }
          else i++;
          continue;
        }
        if (ch === ' ' || ch === '\t') { i++; continue; }
        joined = false;
        if (ch === '#' && (i === 0 || /[\s;&|(]/.test(line[i - 1]))) break;
        if (ch === '\\') {
          if (i === line.length - 1) { slash = true; joined = true; i++; continue; }
          i += 2;
          lead = false;
          continue;
        }
        if (ch === "'" || ch === '"') { open.push(ch); lead = false; i++; continue; }
        if (ch === '`') {
          if (top === '`') open.pop();
          else { open.push('`'); lead = true; }
          i++;
          continue;
        }
        if (line.startsWith('$(', i)) { open.push('$('); lead = true; i += 2; continue; }
        if (ch === '(') { open.push('('); lead = true; i++; continue; }
        if (ch === ')') {
          if (top !== '(' && top !== '$(') return null;
          open.pop();
          lead = false;
          i++;
          continue;
        }
        if (line.startsWith('<<<', i)) { i += 3; continue; }
        if (line.startsWith('<<', i)) {
          DOC.lastIndex = i;
          const m = DOC.exec(line);
          if (m) { docs.push({ mark: m[4], tabs: m[1] === '-', quoted: !!(m[2] || m[3]), depth: open.length }); i = DOC.lastIndex; continue; }
          i += 2;
          continue;
        }
        if (line.startsWith('&&', i) || line.startsWith('||', i)) { joined = true; lead = true; i += 2; continue; }
        if (ch === '|' || ch === ';' || ch === '&') { joined = ch === '|'; lead = true; i++; continue; }
        if (ch === '<' || ch === '>') { i++; continue; }
        let j = i;
        while (j < line.length && !WORD_END.test(line[j]) && !line.startsWith('$(', j)) j++;
        if (j === i) { i++; continue; }
        const word = line.slice(i, j);
        if (lead) {
          if (/^(?:case|function|coproc)$/.test(word)) return null;
          blocks += BLOCKS.get(word) || 0;
          if (blocks < 0) return null;
          lead = LEADS.test(word);
        }
        i = j;
      }
      goesOn = joined;
      const top = open[open.length - 1];
      /* A here-document's lines start after the line its command ends on, not after a line that goes on with a
         backslash or inside a quote. */
      if (slash || top === "'" || top === '"') continue;
      lead = true;
      for (const d of docs) {
        let body;
        do {
          body = lines[++at];
          if (body === undefined || d.depth !== open.length) return null;
          body = d.tabs ? body.replace(/^\t+/, '') : body;
          if ((!d.quoted && body.endsWith('\\')) || body.startsWith(`${d.mark})`)) return null;
        } while (body !== d.mark);
        out.lastEnd = at;
      }
      docs = [];
    }
    return open.length || blocks || docs.length ? null : out;
  }

  /* A line that only closes what is open: brackets, quotes, `;`, `done` or `fi`. */
  const CLOSER = /^[\s)"'`;}]*(?:done|fi)?;?$/;

  /* Where the lines kept under the count start in command `lines` (script `sc`): its length for none. */
  function tailFrom(lines, sc) {
    if (!sc || sc.lastEnd < 0) return lines.length;
    const from = Math.max(sc.lastEnd + 1, lines.length - TAIL);
    const r = lines.slice(from).findIndex((l) => !CLOSER.test(str(l).trimEnd()));
    return r < 0 ? lines.length : from + r;
  }

  /* The rows `presses` presses of a count show between them. */
  const stepRows = (presses) => STEP * (2 ** presses - 1);

  /* The characters a row of a box `width` pixels wide holds in a font of `size` pixels; ROW_CHARS for a box not laid
     out. */
  function columnsOf(width, size) {
    const x = Number(width) / (Number(size) * CHAR_EM) - 2;
    return x > 1 ? Math.floor(x) : ROW_CHARS;
  }

  /* How many lines of command `lines` share the rows a press shows, at `columns` characters a row. */
  const sharersOf = (lines, columns) => Math.min(lines.filter((l) => str(l).length > LONG_LINE * columns).length || 1, SHARERS);

  /* The rows a line shows at most once the lines are unfolded (`open`: { more, columns, sharers }). */
  const capRows = (open) => Math.ceil(stepRows(open.more) / open.sharers);

  /* Whether `line` is too long to show all its rows once the lines are unfolded. */
  const tooLong = (line, open) => str(line).length > capRows(open) * open.columns;

  /* How many of the lines `part` show once unfolded (`open`); none while folded. */
  function revealed(part, open) {
    if (!open) return 0;
    let n = 0;
    for (let left = stepRows(open.more); left > 0 && n < part.length; n++) {
      const rows = Math.ceil(str(part[n]).length / open.columns) || 1;
      left -= Math.min(rows, stepRows(1) / open.sharers);
    }
    return n > 0 && part.length - n <= REST ? part.length : n;
  }

  /* The words of a count of `n` lines: "1 more line", "12 more lines", and Show more for none. */
  const countWords = (n) => (n > 0 ? `${n.toLocaleString('en-US')} more ${n === 1 ? 'line' : 'lines'}` : SHOW_MORE);

  /*
   * What a command of `lines` (script `sc`) shows, folded (`open` null) or unfolded ({ more, columns, sharers }):
   * { head, mid, tail, starts, fold, foot }: the lines before `head` show, then the first `mid` of those up to `tail`,
   * then those from `tail`; `starts` the lines that start a statement, with lines kept under the count; `fold` the row
   * between the lines and `foot` the row under them, each { count, less, ifCut } or null: `count` the words of its count
   * or null, `less` whether it has Show less, `ifCut` whether it shows only while the lines are cut (cutRows).
   */
  function planOf(lines, sc, open = null) {
    const n = lines.length;
    const unfolded = open && open.more > 0 ? open : null;
    const kept = tailFrom(lines, sc);
    let head = n > MANY ? HEAD : n;
    while (head > 1 && !str(lines[head - 1]).trim()) head--;
    const tail = Math.max(head, kept);
    if (tail - head === 1 && tail < n) head = tail;
    const between = lines.slice(head, tail);
    const mid = revealed(between, unfolded);
    const bar = (part, isFoot) => {
      const empty = part.length === 0;
      if (empty && !(isFoot && (unfolded || lines.some((l) => str(l).length > CUT)))) return null;
      const left = part.length - (empty ? 0 : revealed(part, unfolded));
      const less = !!unfolded && (isFoot || left > 0);
      const count = left > 0 || (less ? lines.some((l) => tooLong(l, unfolded)) : !unfolded);
      return count || less ? { count: count ? countWords(left) : null, less, ifCut: empty } : null;
    };
    const hasTail = tail < n;
    return {
      head, mid, tail,
      starts: kept < n && sc ? sc.starts : null,
      fold: hasTail ? bar(between, false) : null,
      foot: hasTail ? (mid === between.length ? bar([], true) : null) : bar(between, true),
    };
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

  /* The rows the shown lines of `rows` hide between them, each held to its rows at `line` pixels a row, or to `least`
     rows each if given; Infinity once a line runs past the box's side. */
  function cutRows(rows, line, least = 0) {
    let n = 0;
    for (const row of rows) {
      if (row.hidden) continue;
      if (row.scrollWidth > row.clientWidth + 1) return Infinity;
      const most = least || (row.dataset.starts !== undefined ? START_ROWS : LINE_ROWS);
      n += Math.max(0, Math.round(row.scrollHeight / line) - most);
    }
    return n;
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
  function watch(entry, pre, win, again) {
    entry.cmdAgain = again;
    watched.set(pre, again);
    const o = watchOf(win);
    if (o && !entry.cmdWatched) { o.observe(pre); entry.cmdWatched = true; }
  }

  function button(doc, cls, words, onPress) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = words;
    b.addEventListener('click', (e) => { e.stopPropagation(); onPress(b, e); });
    return b;
  }

  /* The nearest box over `node` that scrolls. */
  function scrollerOf(node) {
    const win = node.ownerDocument && node.ownerDocument.defaultView;
    let p = node.parentElement;
    while (p && !(p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(win.getComputedStyle(p).overflowY))) p = p.parentElement;
    return p || null;
  }

  const shownButton = (b) => !!b && !b.hidden && !!b.parentNode && !b.parentNode.hidden;

  /*
   * A press of `b` (event `e`) that changes what shows (`change`): the focus stays on `b`, or goes to the first of the
   * box's buttons of more or fewer lines once it is hidden; after Show less that button is where `b` was in the view,
   * after a count between the lines the line over it stays where it was, and a press from the keyboard brings the
   * button into view.
   */
  function pressed(entry, b, e, change) {
    const less = b.dataset.unfold === 'less';
    const at = (x, side) => (x && typeof x.getBoundingClientRect === 'function' ? x.getBoundingClientRect()[side] : 0);
    const was = at(b, 'top');
    let keep = null;
    if (!less && b.parentNode === entry.cmdMid) {
      for (let r = entry.cmdMid.previousSibling; r && !keep; r = r.previousSibling) if (!r.hidden) keep = r;
    }
    const edge = at(keep, 'bottom');
    change();
    const all = [entry.cmdMidMore, entry.cmdMidLess, entry.cmdMore, entry.cmdLess];
    const target = shownButton(b) ? b : all.find(shownButton);
    if (!target || !target.isConnected) return;
    target.focus({ preventScroll: true });
    const sc = typeof target.getBoundingClientRect === 'function' && target.parentElement ? scrollerOf(target) : null;
    if (sc && less) sc.scrollBy({ top: at(target, 'top') - was, behavior: 'instant' });
    else if (sc && keep && keep.isConnected) sc.scrollBy({ top: at(keep, 'bottom') - edge, behavior: 'instant' });
    if ((e && e.detail === 0) || (less && !sc)) { if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' }); }
  }

  /* A row of buttons for `entry`'s command, made once: the one under the box (`cmd-foot`), or the one between its lines
     (`cmd-mid`). Its buttons call the painter's press (`entry.cmdOn`) and open (`entry.cmdOpens`). */
  function barFor(entry, doc, mid) {
    const have = mid ? entry.cmdMid : entry.cmdFoot;
    if (have) return have;
    const row = doc.createElement('div');
    row.className = mid ? 'cmd-mid' : 'cmd-foot';
    const on = (b, e) => pressed(entry, b, e, () => { if (entry.cmdOn) entry.cmdOn(b.dataset.unfold); });
    const more = button(doc, 'cmd-more', SHOW_MORE, on);
    more.dataset.unfold = 'more';
    const less = button(doc, 'cmd-more cmd-less', SHOW_LESS, on);
    less.dataset.unfold = 'less';
    const opens = button(doc, 'cmd-open', OPEN, () => { if (entry.cmdOpens) entry.cmdOpens(); });
    row.append(more, less, opens);
    if (mid) { entry.cmdMid = row; entry.cmdMidMore = more; entry.cmdMidLess = less; }
    else { entry.cmdFoot = row; entry.cmdMore = more; entry.cmdLess = less; }
    return row;
  }

  /* Shows row `bar` as `state` ({ count, less }) has it, or hides it for none. */
  function paintBar(bar, more, less, state) {
    bar.hidden = !state;
    if (!state) return;
    more.hidden = !state.count;
    if (state.count && more.textContent !== state.count) more.textContent = state.count;
    less.hidden = !state.less;
  }

  /* Each line of the command in `entry`'s pre in a row block of its own, made again once the pre was written anew. */
  function rowsIn(entry, pre, count) {
    if (entry.cmdRows && entry.cmdRows.length === count && pre.firstChild === entry.cmdRows[0]) return entry.cmdRows;
    const doc = pre.ownerDocument;
    const make = () => { const r = doc.createElement('span'); r.className = 'cmd-row'; return r; };
    const rows = [make()];
    for (const node of [...pre.childNodes]) {
      if (node.nodeType === 3 && node.data.includes('\n')) {
        node.data.split('\n').forEach((part, k) => {
          if (k) rows.push(make());
          if (part) rows[rows.length - 1].append(part);
        });
      } else rows[rows.length - 1].append(node);
    }
    rows.length = Math.min(rows.length, count);
    while (rows.length < count) rows.push(make());
    for (const r of rows) if (!r.firstChild) { r.dataset.blank = ''; r.textContent = '\n'; }
    pre.replaceChildren(...rows);
    /* ClaudeShellWords keeps what it wrote while the pre's first node is the one it wrote first. */
    if ('wordsFirst' in pre) pre.wordsFirst = pre.firstChild;
    entry.cmdRows = rows;
    return rows;
  }

  /* Puts the lines of `entry`'s pre back in one run of text. */
  function unrow(entry) {
    const pre = entry.inPre;
    const rows = entry.cmdRows;
    entry.cmdRows = null;
    if (entry.cmdMid) entry.cmdMid.hidden = true;
    if (!rows || !pre || rows[0].parentNode !== pre) return;
    const nodes = [];
    rows.forEach((r, i) => {
      if (i) nodes.push('\n');
      if (r.dataset.blank === undefined) nodes.push(...r.childNodes);
    });
    pre.replaceChildren(...nodes);
    if ('wordsFirst' in pre) pre.wordsFirst = pre.firstChild;
  }

  /* Folds `entry`'s command of one line, `text`, to `least` rows before a press of Show more. */
  function paintOne(entry, text, w, open, least = ROWS) {
    const box = entry.inBox;
    const pre = entry.inPre;
    if (box.classList.contains('cmd-lines')) { unrow(entry); box.classList.remove('cmd-lines', 'cmd-open'); }
    if (entry.cmdText !== text) { entry.cmdText = text; entry.cmdPresses = 0; }
    box.classList.add('cmd-folds');
    entry.cmdOn = (kind) => { entry.cmdPresses = kind === 'more' ? 1 : 0; again(); };
    entry.cmdOpens = () => { if (open) open(); };
    const again = () => {
      if (!box.classList.contains('cmd-folds') || box.classList.contains('cmd-lines')) return;
      const presses = entry.cmdPresses || 0;
      pre.style.setProperty('--rows', String(presses > 0 ? ALL : least));
      const f = footOf(rowsOf(pre, w), presses, least);
      pre.style.setProperty('--spare', f.spare ? '1' : '0');
      box.classList.toggle('cmd-spare', f.spare);
      const foot = barFor(entry, pre.ownerDocument, false);
      if (foot.parentNode !== box) box.append(foot);
      paintBar(foot, entry.cmdMore, entry.cmdLess, f.more || f.less ? { count: f.more ? SHOW_MORE : null, less: f.less } : null);
      box.classList.toggle('cmd-cut', f.more);
    };
    watch(entry, pre, w, again);
    again();
  }

  /* Folds `entry`'s command of several lines, `text`, read as a shell command for its here-documents if `bash`; each
     line held to `least` rows while folded, if given. */
  function paintLines(entry, text, w, open, bash, least = 0) {
    const box = entry.inBox;
    const pre = entry.inPre;
    const lines = linesOf(text);
    if (entry.cmdText !== text || entry.cmdBash !== bash || !box.classList.contains('cmd-lines')) {
      entry.cmdText = text;
      entry.cmdBash = bash;
      entry.cmdPresses = 0;
      entry.cmdUnfolded = null;
      entry.cmdScript = bash ? script(lines) : null;
    }
    box.classList.add('cmd-folds', 'cmd-lines');
    const rows = rowsIn(entry, pre, lines.length);
    entry.cmdOn = (kind) => {
      if (kind === 'less') entry.cmdUnfolded = null;
      else {
        const c = w.getComputedStyle(pre);
        const width = pre.clientWidth - (parseFloat(c.paddingLeft) || 0) - (parseFloat(c.paddingRight) || 0);
        const columns = columnsOf(width, parseFloat(c.fontSize));
        const was = entry.cmdUnfolded;
        entry.cmdUnfolded = { more: (was ? was.more : 0) + 1, columns, sharers: was ? was.sharers : sharersOf(lines, columns) };
      }
      entry.cmdPresses = entry.cmdUnfolded ? entry.cmdUnfolded.more : 0;
      again();
    };
    entry.cmdOpens = () => { if (open) open(); };
    const again = () => {
      if (!box.classList.contains('cmd-lines') || entry.cmdRows !== rows || rows[0].parentNode !== pre) return;
      const doc = pre.ownerDocument;
      const unfolded = entry.cmdUnfolded;
      const plan = planOf(lines, entry.cmdScript, unfolded);
      box.classList.toggle('cmd-open', !!unfolded);
      /* Each line's rows come from the pre's --rows (claude-command-fold.css): `least` while folded. */
      if (least && !unfolded) pre.style.setProperty('--rows', String(least));
      else pre.style.removeProperty('--rows');
      /* Only what changed is written, as a command may have thousands of lines and this runs as its box changes size. */
      const cap = unfolded ? String(capRows(unfolded)) : '';
      rows.forEach((row, i) => {
        const hide = !(i < plan.head + plan.mid || i >= plan.tail);
        if (row.hidden !== hide) row.hidden = hide;
        const starts = !!plan.starts && i > 0 && plan.starts.has(i);
        if (starts !== (row.dataset.starts !== undefined)) {
          if (starts) row.dataset.starts = '';
          else delete row.dataset.starts;
        }
        const held = unfolded && tooLong(lines[i], unfolded) ? cap : '';
        if ((row.cmdHeld || '') !== held) {
          if (held) row.style.setProperty('--rows', held);
          else row.style.removeProperty('--rows');
          row.cmdHeld = held;
        }
      });
      const mid = barFor(entry, doc, true);
      if (plan.fold) { if (mid.nextSibling !== rows[plan.tail]) pre.insertBefore(mid, rows[plan.tail]); }
      paintBar(mid, entry.cmdMidMore, entry.cmdMidLess, plan.fold);
      const foot = barFor(entry, doc, false);
      if (foot.parentNode !== box) box.append(foot);
      let state = plan.foot;
      let spare = false;
      if (state && state.ifCut && !unfolded && !foot.contains(doc.activeElement)) {
        const line = parseFloat(w.getComputedStyle(pre).lineHeight);
        const cut = line > 0 ? cutRows(rows, line, least) : 0;
        spare = cut === 1;
        if (!(cut > 1)) state = null;
      }
      pre.style.setProperty('--spare', spare ? '1' : '0');
      box.classList.toggle('cmd-spare', spare);
      paintBar(foot, entry.cmdMore, entry.cmdLess, state);
      box.classList.toggle('cmd-cut', !!((plan.fold && plan.fold.count) || (state && state.count)));
    };
    watch(entry, pre, w, again);
    again();
  }

  /*
   * Folds or unfolds the command `text` in `entry`'s box (its inBox and inPre) for the page's window `win`: `open()`
   * opens the command in an editor; `bash` false for a command not of a POSIX shell, whose here-documents are not read.
   */
  function paint(entry, text, { win, open, bash = true } = {}) {
    const box = entry && entry.inBox;
    const pre = entry && entry.inPre;
    if (!box || !pre) return;
    const w = win || pre.ownerDocument.defaultView;
    const least = lifted(entry) ? LIFTED_ROWS : 0;
    if (takes(text)) paintOne(entry, text, w, open, least || ROWS);
    else if (takesLines(text)) paintLines(entry, text, w, open, bash !== false, least);
    else clear(entry);
  }

  /* Leaves `entry`'s box as it is when its command does not fold. */
  function clear(entry) {
    const box = entry && entry.inBox;
    if (!box || !box.classList.contains('cmd-folds')) return;
    if (box.classList.contains('cmd-lines')) unrow(entry);
    box.classList.remove('cmd-folds', 'cmd-cut', 'cmd-lines', 'cmd-open', 'cmd-spare');
    entry.inPre.style.removeProperty('--rows');
    entry.inPre.style.removeProperty('--spare');
    if (entry.cmdFoot) entry.cmdFoot.hidden = true;
    entry.cmdText = undefined;
    entry.cmdPresses = 0;
    entry.cmdUnfolded = null;
  }

  /* Whether a click on `entry`'s box opens the command, not the call's whole input: its command is folded. */
  const folds = (entry) => !!(entry && entry.inBox && entry.inBox.classList.contains('cmd-folds'));

  return { ROW_CHARS, LONG, ROWS, ALL, LIFTED_ROWS, lifted, SHOW_MORE, SHOW_LESS, OPEN, OPEN_LINES, MANY, HEAD, LINE_ROWS, START_ROWS, TAIL, STEP,
    SHARERS, REST, CUT, BUDGET, takes, opens, linesOf, takesLines, shownRows, footOf, script, tailFrom, stepRows, columnsOf,
    sharersOf, capRows, tooLong, revealed, countWords, planOf, rowsOf, cutRows, paint, clear, folds };
}));
