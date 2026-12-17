// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A shell call's command in its box on a Claude Code page, as the Claude Code panel's new look writes it:
 *
 * - Each character that turns the direction of the text around it is written as its escape (escaped()), as the panel
 *   writes such a character anywhere in a call, so that the command cannot read as another one.
 * - The odd characters of each line (window.CommandOdd's oddRanges(): those escapes, characters that draw nothing and
 *   the like) are each in a span of their own (data-odd), which claude-call-parts.css boxes.
 * - In a command of several parts, joined by "&&", "||", a pipe, ";" or "&", or of several lines that each start one,
 *   the name of the program each part runs is in a span of its own (data-part="program"), on the lines that have no odd
 *   characters and are LONG characters at most (programs()).
 * - A word with a hyphen in it is kept on one row (`cmd-word`), at most HYPHEN_SIDE characters on either side of its
 *   hyphen, so that a longer one wraps in pieces of that size; in a line with a long run of characters that are not
 *   blanks a row may break after a slash of a path (a <wbr>); both in the line's first LONG characters (breaks()).
 *
 * programs() reads the command as a shell would far enough to know which word of a part names its program: the words
 * after the assignments before it, after a keyword such as "if", "do" or "!", after a program that runs another one
 * (sudo, xargs, timeout, env, nice, nohup, exec) and its options, and after "find"'s -exec; not a word a redirection
 * names, nor one inside quotes. A command it cannot read through (a quote, a bracket, a block or a here-document not
 * closed; a function, a case or a coproc; more than BUDGET characters) has no program marked, nor has a command of one
 * part.
 *
 * programs(), pieces() and breaks() have no DOM, so the tests can require this file; the page loads it as
 * window.ClaudeShellWords after command-odd.js, whose oddRanges() it uses.
 */
(function (root, factory) {
  const odd = typeof module === 'object' && module.exports ? require('./command-odd.js') : root.CommandOdd;
  const api = factory(odd);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeShellWords = api;
}(typeof self !== 'undefined' ? self : this, (odd) => {
  /* How many characters of a command programs() reads at most; how long a line is at most to have its programs marked. */
  const BUDGET = 4000;
  const LONG = 500;

  /* The characters that turn the direction of the text around them. */
  const TURNS = new RegExp(`[${[[0x061c], [0x200e, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069]]
    .map((r) => r.map((c) => String.fromCharCode(c)).join('-')).join('')}]`, 'g');
  /* `text` with each such character written as a backslash, a "u" and its code in four hexadecimal digits. */
  function escaped(text) {
    return String(text).replace(TURNS, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
  }

  /* The pieces of the shell's words programs() reads, as regular expression sources. */
  const ARITH = String.raw`\(\((?:[^()]|\([^()]*\))*\)\)`;
  const PARAM = String.raw`\$\{(?:[^{}'"$\\]|\$\w)*\}|\$(?![({'])`;
  const IN_DOUBLE = String.raw`(?:\\.|\$${ARITH}|${PARAM}|\$'|[^"\\$\x60])*`;
  const TICK = String.raw`\x60(?=[^'"\\#\x60]*\x60)`;
  /* One token of a line outside quotes: blanks, a here-document's start, a redirection with the blanks after it, a
     join ("&&", "||", "|", "|&") or an end (";", "&"), a word, or what opens or closes a part of the command, or a
     backslash that carries the line on to the next. */
  const TOKEN = new RegExp([
    String.raw`(?<space>[ \t]+)`,
    String.raw`<<(?<tabs>-?)[ \t]*(?<quote>['"]?)(?<slash>\\?)(?<mark>[\w.-]+)\k<quote>(?![^\s;&|<>)])`,
    String.raw`(?<redirect>\d*(?:<<<|&>>?|[<>]&|>[>|]|<>|[<>](?![(<]))[ \t]*)`,
    String.raw`(?<joins>&&|\|[|&]?)|(?<ends>[;&])`,
    String.raw`(?<word>(?:\\.|'[^']*'|\$'(?:\\.|[^'\\])*'|"${IN_DOUBLE}"|\$?${ARITH}|${PARAM}|=\((?:[^()'"#]|'[^']*'|"${IN_DOUBLE}")*\)|[^\s'"\\$()|&;<>\x60])+)`,
    String.raw`(?<opens>[$<>]?\(|['"]|${TICK})|(?<closes>\)(?!#)|\x60)|(?<goesOn>\\$)`,
  ].join('|'), 'y');
  /* What a line inside an open quote holds, to the quote's close or the line's end: inside double quotes a command's
     substitution may open. */
  const IN_QUOTE = new Map([
    ["'", /[^']*(?<closes>')?/y],
    ['"', new RegExp(String.raw`${IN_DOUBLE}(?:(?<closes>")|(?<opens>\$\(|${TICK})|\\?$)`, 'y')],
  ]);
  /* The keywords that open and close a block, which must match by the command's end. */
  const BLOCK = new Map([['if', 1], ['while', 1], ['until', 1], ['for', 1], ['select', 1], ['{', 1], ['fi', -1], ['done', -1], ['}', -1]]);
  /* The words after which a part still has its program to come: a keyword before one, or an assignment. */
  const BEFORE = /^(?:if|then|elif|else|while|until|do|time|[{!]|\w+\+?=.*)$/;
  /* The programs that run the program after them, with the letters of their options: a letter before ":" takes the word
     after it. */
  const RUNNERS = new Map([['sudo', 'EHnu:g:'], ['xargs', '0rtn:P:L:I:d:'], ['timeout', 'k:s:'], ['env', 'iu:C:'], ['nice', 'n:'], ['nohup', ''], ['exec', '']]);

  const count = (word, c) => [...word].filter((x) => x === c).length;

  /*
   * The programs of `command`, line by line: a list for each line of [start, end] of each program's name in it, every
   * list empty for a command of one part; null for a command programs() cannot read through.
   */
  function programs(command) {
    const lines = String(command == null ? '' : command).trimEnd().split('\n');
    const marks = lines.map(() => []);
    const open = [];
    let left = BUDGET;
    let blocks = 0;
    let brackets = 0;
    let wants = true;
    let runner;
    let optionArg = false;
    let several = false;
    let joined = false;
    let carried = false;
    let starts = 0;
    let docs = [];
    for (let at = 0; at < lines.length; at++) {
      const line = lines[at];
      left -= line.length;
      if (!open.length && !blocks && !carried && /^[ \t]*[^\s#]/.test(line)) starts++;
      let afterJoin = false;
      let goesOn = false;
      let glued = false;
      for (let x = 0; x < line.length;) {
        const top = open[open.length - 1];
        const re = IN_QUOTE.get(top ? top.sign : '') || TOKEN;
        if (re === TOKEN && line[x] === '#' && !glued) break;
        re.lastIndex = x;
        const m = left > 0 && re.exec(line);
        if (!m) return null;
        const { word, opens, closes, ...g } = m.groups || {};
        const inTest = !!top && top.sign === '[[';
        const shuts = (opens === '`' && top && top.sign === '`') || (inTest && word === ']]') ? top.sign : closes;
        brackets = Math.max(0, brackets + count(word || '', '[') - count(word || '', ']'));
        if ((g.mark && brackets > 0) || (opens === '(' && glued)) return null;
        if (shuts) {
          if (!top || !top.sign.endsWith(shuts.replace(')', '('))) return null;
          wants = top.wants;
          open.pop();
        } else if (opens) {
          open.push({ sign: opens, wants: wants && glued });
          wants = true;
        } else if (g.mark) docs.push({ g, depth: open.length });
        else if (word === '[[' && wants) open.push({ sign: word, wants: false });
        else if (word && wants && !glued && !inTest) {
          if (/^(?:case|function|coproc)$/.test(word)) return null;
          blocks += BLOCK.get(word) || 0;
          const [, letter = ' ', more] = /^-(\w)(.*)/.exec(word) || [];
          const letters = RUNNERS.get(runner || '') || '';
          const takesArg = letters.includes(`${letter}:`);
          const duration = runner === 'timeout' && !optionArg && word[0] !== '-';
          const skip = optionArg || takesArg || (letters.includes(letter) && !more) || duration;
          optionArg = !optionArg && takesArg && !more;
          if (duration) runner = undefined;
          wants = skip || BEFORE.test(word);
          if (!wants && !BLOCK.has(word) && !/^-| /.test(word)) {
            marks[at].push([x, re.lastIndex]);
            runner = word;
            wants = RUNNERS.has(word);
          }
        } else if (word && runner === 'find') wants = wants || /^-(?:exec|ok)(?:dir)?$/.test(word);
        if (g.joins || g.ends || opens) { runner = undefined; optionArg = false; }
        several = several || (afterJoin && !g.space);
        if (!g.space) afterJoin = !open.length && !!(g.joins || g.ends);
        wants = wants || !!(g.joins || g.ends);
        if (!g.space) carried = !!(g.joins || g.goesOn);
        goesOn = !!g.goesOn;
        glued = !!(shuts || word || g.redirect);
        x = re.lastIndex;
      }
      several = several || (afterJoin && carried);
      const top = open[open.length - 1];
      if (goesOn || IN_QUOTE.has(top ? top.sign : '')) continue;
      wants = true;
      runner = undefined;
      optionArg = false;
      for (const { g, depth } of docs) {
        let body;
        do {
          at++;
          body = at < lines.length ? lines[at].replace(g.tabs ? /^\t+/ : '', '') : undefined;
          if (body === undefined || depth !== open.length || (!g.quote && !g.slash && body.endsWith('\\')) || body.startsWith(`${g.mark})`)) return null;
        } while (body !== g.mark);
      }
      docs = [];
    }
    if (open.length || blocks || docs.length) return null;
    if (!several && starts < 2) return marks.map(() => []);
    return marks;
  }

  /*
   * The pieces of `command` as its box writes it, line by line: [{ text, odd?, program? }], its characters that turn
   * the direction of the text written as escapes; the programs only where `marks` (programs()) is wanted, a Bash's
   * command and a Monitor's, and only on a line with no odd characters and of LONG characters at most.
   */
  function pieces(command, marks = true) {
    const text = escaped(command == null ? '' : command);
    const named = marks ? programs(text) : null;
    return text.split('\n').map((line, at) => {
      const oddOnes = odd && /[^\t\n -~]|\\u/.test(line) ? odd.oddRanges(line) : [];
      const runs = oddOnes.length || line.length > LONG ? oddOnes.map(([s, e]) => [s, e, 'odd']) : ((named && named[at]) || []).map(([s, e]) => [s, e, 'program']);
      const out = [];
      let from = 0;
      for (const [s, e, kind] of runs) {
        if (s > from) out.push({ text: line.slice(from, s) });
        out.push({ text: line.slice(s, e), [kind]: true });
        from = e;
      }
      if (from < line.length || !out.length) out.push({ text: line.slice(from) });
      return out;
    });
  }

  /* A word with a hyphen in it, at most HYPHEN_SIDE characters on either side of the hyphen that are not blanks or
     slashes: the panel keeps it on one row (`cmd-word`, claude-call-marks.css), so that a command wraps between words
     and not at a hyphen, and a longer one in pieces of that size. */
  const HYPHEN_SIDE = 12;
  const HYPHENED = new RegExp(`([^\\s\\\\/]{0,${HYPHEN_SIDE}}-[^\\s\\\\/]{0,${HYPHEN_SIDE}})`, 'u');
  /* A slash after three characters that are not blanks, or at the start, and before three that are neither blanks nor
     slashes; a backslash too in a line that names a Windows drive: in a line with a run of at least RUN characters that
     are not blanks, the panel lets a row break after it (a <wbr>), within the first SLASHES characters of each stretch
     of text between the hyphenated words. */
  const SLASH = /((?:^|\S{3})\/)(?=[^\s\\/]{3})/;
  const DRIVE_SLASH = /((?:^|\S{3})[\\/])(?=[^\s\\/]{3})/;
  const DRIVE = /\b[A-Za-z]:\\/;
  const RUN = /\S{20}/;
  const SLASHES = 300;

  /* The parts of `text`, a stretch of a line of the command outside its odd characters, as the panel writes it:
     [{ text }, { text, word: true }, { wbr: true }]. `line` is the whole line, `seen` what the run of RUN is looked for
     in: the line's first LONG characters, or on a line with odd characters the stretch itself. */
  function breaks(text, line = text, seen = line) {
    const sep = DRIVE.test(line) ? DRIVE_SLASH : SLASH;
    const may = RUN.test(seen);
    const out = [];
    const put = (t) => { if (!t) return; const last = out[out.length - 1]; if (last && !last.word && !last.wbr) last.text += t; else out.push({ text: t }); };
    String(text).split(HYPHENED).forEach((p, i) => {
      if (i % 2) { out.push({ text: p, word: true }); return; }
      if (!may) { put(p); return; }
      p.slice(0, SLASHES).split(sep).forEach((q, k) => { put(q); if (k % 2) out.push({ wbr: true }); });
      put(p.slice(SLASHES));
    });
    return out;
  }

  /* The nodes of breaks()'s parts in document `doc`: text, a span of class cmd-word, a <wbr> not read out. */
  function nodesOf(doc, parts) {
    return parts.map((q) => {
      if (q.wbr) { const w = doc.createElement('wbr'); w.setAttribute('aria-hidden', 'true'); return w; }
      if (!q.word) return q.text;
      const w = doc.createElement('span');
      w.className = 'cmd-word';
      w.textContent = q.text;
      return w;
    });
  }

  /* Writes `command` in `pre` as pieces() gives it, each stretch outside the odd characters, in the first LONG
     characters of its line, and each program broken as breaks() gives it, unless `pre` still holds what it wrote there
     last (`pre.dataset.words`, and its first node unchanged since). */
  function paint(pre, command, marks = true) {
    const key = `${marks ? 1 : 0}${command == null ? '' : command}`;
    if (pre.dataset.words === key && pre.firstChild === pre.wordsFirst) return;
    pre.dataset.words = key;
    const doc = pre.ownerDocument;
    const nodes = [];
    pieces(command, marks).forEach((line, at) => {
      if (at) nodes.push('\n');
      const whole = line.map((p) => p.text).join('');
      const oddLine = line.some((p) => p.odd);
      let from = 0;
      for (const p of line) {
        const start = from;
        from += p.text.length;
        if (p.odd) {
          const span = doc.createElement('span');
          span.setAttribute('data-odd', '');
          span.textContent = p.text;
          nodes.push(span);
          continue;
        }
        const head = p.program ? p.text : p.text.slice(0, Math.max(0, LONG - start));
        const parts = breaks(head, whole, oddLine ? head : whole.slice(0, LONG));
        if (head.length < p.text.length) parts.push({ text: p.text.slice(head.length) });
        const made = nodesOf(doc, parts);
        if (!p.program) { nodes.push(...made); continue; }
        const span = doc.createElement('span');
        span.dataset.part = 'program';
        if (made.length === 1 && typeof made[0] === 'string') span.textContent = made[0];
        else span.replaceChildren(...made);
        nodes.push(span);
      }
    });
    pre.replaceChildren(...nodes);
    pre.wordsFirst = pre.firstChild;
  }

  /* Forgets what paint() wrote in `pre`, for a box written otherwise from then on. */
  function forget(pre) {
    if (pre && pre.dataset) delete pre.dataset.words;
  }

  return { escaped, programs, pieces, breaks, paint, forget, BUDGET, LONG, HYPHEN_SIDE, SLASHES };
}));
