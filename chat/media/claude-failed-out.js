// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a failed command printed, in its box on a Claude Code or OpenCode page, line by line as the Claude Code panel's
 * new look draws it (media/claude-failed-out.css draws the lines):
 *
 *   a line      wraps onto the rows it needs, each row after its first set in under it by the spaces the line starts
 *               with and two characters more, HANG_MOST + 2 at most, two for a line with a tab in it (`out-fail`,
 *               --hang); a long path in it may break after its separators, and the spaces it starts with stay with
 *               its first word (`out-word`)
 *   its error   the part of it that reports the failure, in the error ink (`out-error`): a line that opens with ERROR,
 *               fatal, FAIL, npm ERR! and the like to its end, words such as "error:", "3 failed", "HTTP 404" or a
 *               closing "No such file or directory", a test run's or a build's count of failures (errorParts); none
 *               in a line that reports a test passing. In a PowerShell error record (powerShellMessages), the message
 *               the record is about, from after its command's name to the end of its first sentence, on the line it
 *               starts on and the one after.
 *
 * A box whose output is long, its text with the exit code over LONG_TEXT characters or over LONG_LINES lines, is one
 * that opens in an editor, and holds each line to rows (rowsOf): the first six, the next two four, a line with an error
 * four, the rest two; a line whose error starts past the first row's width eight (an inline --out-rows, set again as
 * the box changes width: columnsOf). When holding them would leave a single row unseen, every line has one row more
 * (`out-spare`) and none is cut. Once the box shows the whole output, after Show more or its count of more lines,
 * no line is held. A box that is neither folded nor whole, with a line held short, shows Show more and Open in editor
 * under it, as the panel does.
 *
 * The output's first line "Exit code N", where the row does not say it at its end, is the box's first line in the
 * quiet ink, not one of its lines (`out-exit`).
 *
 * Its functions but paint, clear and the box's foot have no DOM, so the tests can require it. The pages load it as
 * window.ClaudeFailedOut.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeFailedOut = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* ---------- the parts of a line that report a failure ---------- */

  /* The words a line may open with, after the spaces it starts with, that make the whole of it a failure: a cross
     mark, git's CONFLICT (, a command that timed out, an exception of a Java thread, FAIL or FAILED (after "--- " as
     Go prints it), (fail), pytest's E and three spaces, npm's error, and ERROR, fatal, panic or a word ending in Error
     or Exception, then a colon or a bracket after a space or none. */
  const OPENERS = [
    String.raw`[\u00d7\u2717\u2715\u2716]`,
    String.raw`CONFLICT \(`,
    'Command timed out ',
    'Exception in thread "',
    String.raw`(?:--- )?FAIL(?:ED)?\b`,
    String.raw`\(fail\)`,
    'E {3}',
    'npm (?:error|ERR!)',
    String.raw`(?:ERROR|fatal|panic|[\w.]*(?:[eE]rror|Exception)) ?[:[]`,
  ];
  /* A line that ends in ok, passed or a tick, unless it says it is not ok or that none passed. */
  const ENDS_PASSED = String.raw`(?!.*\b(?:[nN]ot|NOT|0) (?:ok|passed)\W*$).*(?:\bok|\bpassed|\u2713)\W*$`;
  const OPENING = String.raw`^[ \t]*(?:${OPENERS.join('|')})(?!${ENDS_PASSED}).*`;
  /* Words of a failure anywhere in a line: a count of failed ones; error and a colon or a code (error TS2304); error
     after a count with a column after it, to the line's end; fail between columns; an HTTP status of 4xx or 5xx; and
     a line that ends in command not found, No such file or directory or Permission denied. */
  const WORDS = [
    String.raw`\b[1-9]\d* failed\b`,
    String.raw`\berror(?: [A-Z]{1,8}\d+|:)`,
    String.raw`\berror(?<=\d {1,8}error) {2}.*`,
    String.raw`(?:\t| {2})fail(?=\t| {2})`,
    String.raw`\bHTTP [45]\d\d\b`,
    String.raw`\b(?:command not found|No such file or directory|Permission denied)$`,
  ];
  /* A test run's count of failures as the common runners close with it: node's "# fail 2" and "ℹ fail 2", a line of a
     count and fail, failing or errors, "2 failed" and the like after a count of other results or a ruler, Failures:
     and the like with a count, Gradle's and Maven's BUILD FAILED, FAILED and ERROR after a test's name, unittest's
     FAILURES! and ERRORS!, pytest's ERROR of a file, TAP's not ok, and Jest's coverage threshold. */
  const TEST_COUNTS = [
    String.raw`\b(?:fail|cancelled)(?<=^[#\u2139] \w+) [1-9]\d*$`,
    String.raw`^ *[1-9]\d* (?:fail|failing|errors?)(?=$| in \d)`,
    String.raw`\b[1-9]\d* (?:failures?|errors?|tests? failed|timed out)\b(?<=(?:\d \w+,|% tests passed,|^=+|^ +Errors ) \d.{1,20})`,
    String.raw`\b(?:Failures|Failed|Errors): +[1-9]\d*`,
    String.raw`\bBUILD FAIL(?:ED|URE)\b`,
    String.raw`\b(?:FAILED|FAIL|ERROR)\b(?<=(?:result:| \.\.\.|::\S{1,200}| > .{1,200}|^\[ ) [A-Z]+)`,
    String.raw`^(?:FAILURES|ERRORS)!$`,
    String.raw`^ERROR \S+\.py\b.*`,
    String.raw`^ *not ok \d(?!.*# (?:TODO|SKIP)).*`,
    String.raw`^Jest: .*\bthreshold\b.*`,
  ];
  /* A build's count of errors, and the lines builds fail with: MSBuild's Error(s) and errors beside warnings, tsc's
     and webpack's Found or compiled with N errors (not when all were fixed), Build FAILED, Failed to compile, Vite's
     error during build, Yarn's error Command failed, esbuild's ✘ [ERROR], make's ***, and npm's ELIFECYCLE. */
  const BUILD_COUNTS = [
    String.raw`\b[1-9]\d* (?:Error\(s\)|errors?(?=, \d+ warning))`,
    String.raw`\b[1-9]\d* errors?\b(?<=(?:^Found (?:\d+ warnings? and )?| compiled with )\d+ errors?)(?! \(\d+ fixed, 0 )`,
    String.raw`^(?:Build FAILED|Failed to compile|error during build|error Command failed|\u2718 \[ERROR\]|g?make(?:\[\d+\])?: \*\*\*)`,
    String.raw`\bELIFECYCLE\b`,
  ];
  /* A line that reports a test passing or skipped, by how it starts: a tick or another mark of a test run, TAP's ok,
     (pass), PASS or SKIP, Passed or Skipped, Go's === RUN, TAP's # Subtest. */
  const PASS_START = String.raw`^\s*(?:[\u2713\u2714\u221a\u25cb\u2193\u25a1\u270e\ufe63]|ok +\d|\((?:pass|skip|todo)\)|(?:--- )?(?:PASS|SKIP)\b|(?:Passed|Skipped) |=== RUN |# Subtest: )`;
  /* ... or by how it ends: "... ok", pytest's PASSED and SKIPPED with their share, RSpec's PENDING, mocha's ✖ with a
     time, TAP's not ok of a TODO or a SKIP. */
  const PASS_END = String.raw`(?:\.\.\. (?:ok|ignored)| PASSED(?<=(?:::\S+| > .+) PASSED)| (?:PASSED|SKIPPED|XFAIL) +\[ *\d+%\]| \(PENDING: .*\))$|^\s*(?:\u2716 .*\dms\) # |not ok \d.* # (?:TODO|SKIP)\b)`;
  const COUNTS = String.raw`(?:${[...TEST_COUNTS, ...BUILD_COUNTS].join('|')})(?<!${PASS_START}.*)(?!.* (?:ok|PASSED)$)`;
  /* A line's own failure, without the counts of a run: what a line of a PowerShell record after its error id is not. */
  const OWN_FAILURE = `${OPENING}|${WORDS.join('|')}`;
  /* Every part of a line that reports a failure, the first of them at a place winning there. */
  const FAILURE = new RegExp(`${OWN_FAILURE}|${COUNTS}`, 'g');
  const FAILS = new RegExp(`${OWN_FAILURE}|${COUNTS}`);
  const FAILS_ITSELF = new RegExp(OWN_FAILURE);
  const PASSING = new RegExp(`${PASS_START}|${PASS_END}`);

  /* How much of a line is read for its errors, and how much for where its first error starts. */
  const SCAN = 2000;
  const START_SCAN = 300;

  /* Whether `line` reports a test passing, so that nothing in it is a failure. */
  const passing = (line) => PASSING.test(line.slice(0, SCAN));

  /* ---------- PowerShell's error records ---------- */

  /* The lines of a record under a message: its category, the id of its error, the "+ " lines before them with the
     command and the marks under it, the indented lines after; a stack frame. */
  const CATEGORY = /^ *\+ CategoryInfo +: /;
  const ERROR_ID = /^ *\+ FullyQualifiedErrorId : /;
  const FRAME = /^\s+at \S/;
  /* "At line:1 char:1" and "At C:\x.ps1:3 char:5", where the command it ran was. */
  const POSITION = /: ?\d+ \D{0,20}\d+$/;
  /* A message line that names the command it comes from: its name, after a path or none, then " : ". */
  const NAMED = /^(?:\w:)?(?:[^:]{0,260}[\\/])?([^:\\/]{1,80}) : /;
  /* Where a message's first sentence ends. */
  const SENTENCE_END = /[.!?](?=\s+[^\s\p{Ll}]|\s*$)|\u3002/u;
  /* How many lines around a record are read: the id within this many after the category, these many lines after it,
     and this many before it for its message. */
  const NEAR = 3;
  const BACK = 30;
  /* A message line wrapped at the console's width is at least this long. */
  const WRAP_WIDTH = 60;

  /* The records among `lines`: { start, end }, from the "+ " lines before a record's category (two at most) to the
     end of its indented lines. One that starts on the first line is none. */
  function records(lines) {
    const after = (l) => /^ {1,4}\S/.test(l) && !FRAME.test(l) && !FAILS_ITSELF.test(l);
    const out = [];
    lines.forEach((line, o) => {
      if (!CATEGORY.test(line)) return;
      const r = lines.slice(o, o + NEAR + 1).findIndex((l) => ERROR_ID.test(l));
      if (r <= 0) return;
      let start = o;
      let end = o + r + 1;
      while (start > o - 2 && String(lines[start - 1] || '').startsWith('+ ')) start--;
      while (end <= o + r + NEAR && after(lines[end] || '')) end++;
      if (start > 0) out.push({ start, end });
    });
    return out;
  }

  /*
   * The messages of PowerShell's error records among `lines`, each line of a message to { at, length }, its part in
   * the error ink: the line before a record's position that names the record's command (or that holds " : " under
   * Write-Error, or the first after the lines a console wrapped), from after that name to the end of the first
   * sentence; when the sentence does not end on that line, all of the next line up to its first sentence's end too.
   * A record of a native command's error marks only what reports a failure.
   */
  function powerShellMessages(lines) {
    const map = new Map();
    let past = 0;
    for (const { start: o, end: r } of records(lines)) {
      const from = Math.max(past, o - BACK);
      const record = lines.slice(o, r).join('\n').replace(/ ?\n {3}\b/g, '');
      const words = record.split(/[^\w.&-]+/);
      const native = record.includes('ErrorId : NativeCommandError');
      past = r;
      const marked = String(lines[o] || '').startsWith('+ ');
      const noPosition = !POSITION.test(String(lines[o - 1] || ''));
      const before = o - 1 - (marked ? (noPosition ? 2 : 1) : 0);
      const near = lines.slice(from, Math.max(from, before + 1));
      const msg = near.slice(near.findLastIndex((l) => !l.trim() || l.startsWith('+ ')) + 1);
      const named = msg.findLastIndex((l) => {
        const m = NAMED.exec(l);
        return !!m && (native || words.includes(m[1]));
      });
      const wrapped = msg.findLastIndex((l, i) => {
        const prev = msg[i - 1] || '';
        return i < msg.length - 1 && (!l.endsWith(' ') || l.length < WRAP_WIDTH || l.endsWith('   ')
          || (l.length === prev.length && [l, prev].every((x) => x.includes('   '))));
      });
      const written = record.includes('[Write-Error]') ? msg.findLastIndex((l) => l.includes(' : ')) : -1;
      const v = named > -1 ? named : written > -1 ? written : wrapped + 1;
      const lead = (named > -1 ? NAMED : written > -1 ? /^.* : / : /^/).exec(msg[v] || '');
      let x = lead ? lead[0].length : undefined;
      for (const line of msg.slice(v, v + 2)) {
        const rest = x === undefined ? '' : line.slice(x, SCAN);
        if (!rest || (native && !lineFails(rest))) break;
        const end = rest.search(SENTENCE_END) + 1;
        map.set(line, { at: x, length: end || rest.length });
        x = end ? undefined : 0;
      }
    }
    return map;
  }

  /* Whether anything in `line` reports a failure. */
  const lineFails = (line) => FAILS.test(String(line).slice(0, SCAN));

  /* The parts of `text` that report a failure: [from, to] each, in order. */
  function failures(text) {
    const out = [];
    FAILURE.lastIndex = 0;
    for (let m = FAILURE.exec(text); m; m = FAILURE.exec(text)) {
      if (!m[0]) { FAILURE.lastIndex += 1; continue; }
      out.push([m.index, m.index + m[0].length]);
    }
    return out;
  }

  /* The parts of `line` in the error ink, read in its first SCAN characters: [from, to] each, in order; its PowerShell
     message where `messages` has one for it; none in a line that reports a test passing. */
  function errorParts(line, messages) {
    const l = String(line);
    const own = messages && messages.get(l);
    if (own) return own.at + own.length <= Math.min(l.length, SCAN) ? [[own.at, own.at + own.length]] : [];
    return passing(l) ? [] : failures(l.slice(0, SCAN));
  }

  /* Where the first error in `line` starts, read in its first START_SCAN characters; -1 for none. */
  function errorStart(line, messages) {
    const l = String(line);
    const head = l.slice(0, START_SCAN);
    const own = messages && messages.get(l);
    if (own) return own.at + own.length <= head.length ? own.at : -1;
    if (passing(l)) return -1;
    const parts = failures(head);
    return parts.length ? parts[0][0] : -1;
  }

  /* ---------- how many rows a line is held to ---------- */

  /* An output whose text, with its exit code, is longer than this, or has more lines, opens in an editor. */
  const LONG_TEXT = 250;
  const LONG_LINES = 3;
  /* The rows a line is held to: the first, the second and third, one with an error, any other; one whose error starts
     past the first row. */
  const ROWS = Object.freeze({ first: 6, near: 4, error: 4, other: 2, far: 8 });
  /* How wide a character of the box's font is, in its size; the characters taken off the width; past this many
     characters a row is so wide that no error starts past it. */
  const CHAR = 0.6;
  const COLUMNS_SPARE = 4;
  const COLUMNS_WIDE = 100;
  const COLUMNS_LEAST = 10;
  /* The most spaces at its start a line is set in by, before the two characters more. */
  const HANG_MOST = 8;
  /* The output's first line where it says how the command exited. */
  const EXIT_LINE = /^Exit code -?\d+(?=\n|$)/;

  /* Whether a failed call's output `text`, as the program gave it, opens in an editor, so that its lines are held. */
  function opens(text) {
    const t = String(text || '').trim();
    return t.length > LONG_TEXT || t.split('\n').length > LONG_LINES;
  }

  /* How many characters of a row a box `width` pixels wide holds, for a font of `size` pixels; Infinity for a wide
     box. */
  function columnsOf(width, size) {
    if (!(width > 0) || !(size > 0)) return Infinity;
    const n = width / (size * CHAR) - COLUMNS_SPARE;
    return n < COLUMNS_WIDE ? Math.max(n, COLUMNS_LEAST) : Infinity;
  }

  /* Whether the line whose first error starts at `at` is held to ROWS.far in a box `columns` characters wide. */
  const far = (at, columns) => at >= 0 && at >= columns;

  /* The rows line `i` of a held box is held to, `line` its text: far when its error starts past the first row,
     else by its place and whether it has an error. */
  function rowsOf(i, line, columns, messages) {
    if (far(errorStart(line, messages), columns)) return ROWS.far;
    if (i === 0) return ROWS.first;
    if (i <= 2) return ROWS.near;
    return errorParts(line, messages).length ? ROWS.error : ROWS.other;
  }

  /* How many characters the rows of `line` after its first are set in by. */
  function hang(line) {
    if (String(line).includes('\t')) return 2;
    return Math.min(String(line).search(/[^ ]|$/), HANG_MOST) + 2;
  }

  /* The lines of `text`, the spaces and line breaks it ends with left out. */
  const linesOf = (text) => String(text || '').replace(/\s+$/, '').split('\n');

  /* Whether the program gave `name`'s failed call the output `text` this box draws: a shell call whose row says its
     exit code at its end (`exitAtEnd`), or a PowerShell call whose output starts with it. */
  function takes(name, exitAtEnd, text) {
    if (exitAtEnd) return true;
    return name === 'PowerShell' && EXIT_LINE.test(String(text || '').replace(/^\s+/, ''));
  }

  /* `text` as the box's lines: its exit code, where its first line says it, and its lines. */
  function shape(text) {
    const lines = linesOf(String(text || '').replace(/^(?:[ \t]*\n)+/, ''));
    const exit = EXIT_LINE.test(lines[0] || '') ? lines.shift() : '';
    return { exit, lines };
  }

  /* ---------- the box ---------- */

  /* Whether a line of the box `pre` is held short. */
  function cuts(pre) {
    for (const s of pre.children) {
      if (!s.classList.contains('out-fail')) continue;
      if (s.scrollHeight - s.clientHeight > 1 || s.scrollWidth - s.clientWidth > 1) return true;
    }
    return false;
  }

  /* How many rows the box `pre`'s held lines leave unseen, as its `spare` row says they are held: Infinity when a
     line held to one row is cut or one runs past the box sideways. */
  function unseen(pre, spare) {
    const win = pre.ownerDocument.defaultView;
    let n = 0;
    for (const s of pre.children) {
      if (!s.classList.contains('out-fail')) continue;
      if (s.scrollWidth > s.clientWidth + 1) return Infinity;
      const c = win.getComputedStyle(s);
      const held = Number(c.webkitLineClamp);
      if (!(held > 0)) continue;
      const rows = Math.round(s.scrollHeight / parseFloat(c.lineHeight));
      const room = held - (spare ? 1 : 0);
      n += rows > room && room === 1 ? Infinity : Math.max(0, rows - room);
    }
    return n;
  }

  /* The box measured again: each line whose error starts past the first row held to ROWS.far, as wide as the box is
     now; while it is neither folded nor whole, one row more for every line when one would be left unseen, and Show
     more and Open in editor under it while a line is held short. */
  function measure(entry) {
    const state = entry.outFailed;
    if (!state || !state.held) return;
    const pre = entry.outPre;
    const win = pre.ownerDocument.defaultView;
    const c = win.getComputedStyle(pre);
    const width = pre.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
    if (!(width > 0)) return;
    const columns = columnsOf(width, parseFloat(c.fontSize));
    for (const s of pre.children) {
      const at = Number(s.dataset && s.dataset.errAt);
      if (!s.classList.contains('out-fail') || !(at >= 0)) continue;
      const rows = far(at, columns) ? String(ROWS.far) : '';
      if (s.style.getPropertyValue('--out-rows') === rows) continue;
      if (rows) s.style.setProperty('--out-rows', rows);
      else s.style.removeProperty('--out-rows');
    }
    if (!state.watched) return;
    const spare = pre.classList.contains('out-spare');
    const one = unseen(pre, spare) === 1;
    if (one !== spare) pre.classList.toggle('out-spare', one);
    const cut = !one && cuts(pre);
    entry.outCut = cut;
    entry.outMore.hidden = !cut;
    entry.outOpen.hidden = !cut;
    if (cut) {
      if (entry.outMore.textContent !== SHOW_MORE) entry.outMore.textContent = SHOW_MORE;
      entry.outMore.title = 'Show the whole output';
    }
  }
  const SHOW_MORE = 'Show more';

  /* The boxes watched for size changes, each mapped to its entry; one observer for each page's window. A box is
     measured again in the frame after the observer reports its size, not during the observer's callback (measureSoon):
     its rows, a spared row, Show more and Open in editor change the height of the box's row, which chat.js watches as a
     row of the log. Changed during the callback, that row's new height would be left for the next frame, and the
     browser would report "ResizeObserver loop completed with undelivered notifications" as an error of the page. */
  const watched = new WeakMap();
  const observers = new WeakMap();
  /* For each window, the entries to measure again in its next frame; a window without animation frames measures them at
     once. */
  const measuresDue = new WeakMap();
  function measureSoon(win, entry) {
    if (typeof win.requestAnimationFrame !== 'function') { measure(entry); return; }
    let due = measuresDue.get(win);
    if (!due) {
      due = new Set();
      measuresDue.set(win, due);
      win.requestAnimationFrame(() => {
        measuresDue.delete(win);
        for (const e of due) if (watched.get(e.outPre) === e) measure(e);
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
        for (const r of list) { const e = watched.get(r.target); if (e) measureSoon(win, e); }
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

  /* Where a long run of characters may break, in a line with a run of LONG_RUN: after a path's separator that starts
     the part or follows three characters, before three more, in each part's first START_SCAN characters. */
  const BREAK_AFTER = /((?:^|\S{3})[\\/])(?=[^\s\\/]{3})/g;
  const LONG_RUN = /\S{20}/;
  /* The spaces or the tab a line starts with and its first character, kept on one row before twelve more. */
  const LEAD = /^(?: {1,12}|\t)\S(?=\S{12})/u;

  /* `text` into `el`, a break opportunity after each place BREAK_AFTER finds where `breaks`. */
  function textInto(doc, el, text, breaks) {
    let at = 0;
    if (breaks) {
      const head = text.slice(0, START_SCAN);
      BREAK_AFTER.lastIndex = 0;
      for (let m = BREAK_AFTER.exec(head); m; m = BREAK_AFTER.exec(head)) {
        const end = m.index + m[0].length;
        el.append(doc.createTextNode(text.slice(at, end)), doc.createElement('wbr'));
        at = end;
      }
    }
    if (at < text.length) el.append(doc.createTextNode(text.slice(at)));
  }

  /* `line` as the box draws it, in document `doc`: its text, its error parts in spans of the error ink; in its first
     SCAN characters a long path may break after a separator, and the spaces it starts with stay with its first
     word (`out-word`). */
  function lineNode(doc, line, parts, last) {
    const span = doc.createElement('span');
    const head = line.slice(0, SCAN);
    const breaks = LONG_RUN.test(head);
    const pieces = [];
    let at = 0;
    for (const [from, to] of parts) {
      pieces.push([head.slice(at, from), false], [head.slice(from, to), true]);
      at = to;
    }
    pieces.push([head.slice(at), false]);
    const first = pieces.findIndex(([text]) => text);
    pieces.forEach(([text, red], i) => {
      if (!text) return;
      let el = span;
      if (red) { el = doc.createElement('span'); el.className = 'out-error'; span.append(el); }
      const lead = i === first ? LEAD.exec(text) : null;
      if (lead) {
        const word = doc.createElement('span');
        word.className = 'out-word';
        word.textContent = lead[0];
        el.append(word);
      }
      textInto(doc, el, lead ? text.slice(lead[0].length) : text, breaks);
    });
    if (line.length > SCAN) span.append(doc.createTextNode(line.slice(SCAN)));
    if (!last) span.append(doc.createTextNode('\n'));
    return span;
  }

  /*
   * Draws what a failed command printed in the box of `entry` (its outPre, outBox, outMore and outOpen): `text` what
   * the box shows of it, `all` the whole output (for the PowerShell records whose messages it marks), `folded` when the
   * rest is behind the box's count of more lines, `whole` when it is all of the output, shown after Show more or that count,
   * `opens` when the output is long enough that its lines are held (opens()). Called after the page has set the box's
   * foot for the output; a box that is neither folded nor whole keeps the Show more it last had until it is measured.
   */
  function paint(entry, { text, all, folded, whole, opens: long }) {
    const pre = entry.outPre;
    const held = !!long && !whole;
    const short = held && !folded;
    const key = `${folded ? 1 : 0}${whole ? 1 : 0}${long ? 1 : 0}\u0000${text}\u0000${all}`;
    if (!entry.outFailed || entry.outFailed.key !== key) {
      const doc = pre.ownerDocument;
      const { exit, lines } = shape(text);
      const messages = powerShellMessages(shape(all === undefined ? text : all).lines);
      const nodes = [];
      if (exit) {
        const e = doc.createElement('span');
        e.className = 'out-exit';
        e.textContent = lines.length ? `${exit}\n` : exit;
        nodes.push(e);
      }
      lines.forEach((line, i) => {
        const parts = errorParts(line, messages);
        const span = lineNode(doc, line, parts, i === lines.length - 1);
        const place = i === 0 ? ' out-first' : i <= 2 ? ' out-near' : '';
        span.className = `out-line out-fail${place}${parts.length ? ' out-erring' : ''}`;
        const h = hang(line);
        if (h !== 2) span.style.setProperty('--hang', `${h}ch`);
        const at = errorStart(line, messages);
        if (at >= 0) span.dataset.errAt = String(at);
        nodes.push(span);
      });
      pre.replaceChildren(...nodes);
      pre.classList.remove('out-spare');
      entry.outFailed = { key, held, watched: short };
      entry.outCut = false;
      watch(entry, held);
    }
    /* Whatever writes the box's text as one run next writes it afresh. */
    entry.outShown = null;
    entry.outBox.classList.add('out-failed');
    entry.outBox.classList.toggle('out-held', held);
    if (short && entry.outCut) {
      entry.outMore.hidden = false;
      entry.outOpen.hidden = false;
      if (entry.outMore.textContent !== SHOW_MORE) entry.outMore.textContent = SHOW_MORE;
      entry.outMore.title = 'Show the whole output';
    }
  }

  /* The box of `entry` back to its text as one run, for the page to write: no lines, not watched. */
  function clear(entry) {
    if (!entry.outFailed) return;
    entry.outFailed = null;
    entry.outCut = false;
    entry.outShown = null;
    entry.outBox.classList.remove('out-failed', 'out-held');
    entry.outPre.classList.remove('out-spare');
    watch(entry, false);
  }

  return { errorParts, errorStart, lineFails, passing, powerShellMessages, records, opens, columnsOf, rowsOf, hang,
    linesOf, shape, takes, cuts, unseen, measure, paint, clear, ROWS, HANG_MOST, LONG_TEXT, LONG_LINES, SHOW_MORE,
    EXIT_LINE };
}));
