// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shared scripts a Claude Code conversation runs from its Bash or PowerShell tool, and an Antigravity one from agy's
 * run_command (shellCommand()), to send a message to another conversation (message.py send) or to act as a supervisor
 * (steward-relay.js), read back from the command it ran. src/host/messages.js
 * and src/host/supervise.js confirm such a conversation's requests (Agent Tower's docs/protocol.md, "Messages between
 * conversations" and "Supervisor request kinds") with what this finds: the request's fields as the script would have
 * written them, computed from the command line and its here-document the way the script reads its arguments and
 * standard input.
 *
 * A script runs in one of two forms (scriptAt()): <script>.py by Python, or <script>.js as the first argument of a
 * Node program: Agent Tower's launcher, run-node or run-node.cmd (src/node-launcher.js), node, or on Windows the
 * program the launcher recorded for the machine, an .exe, which the plugin's row command and skills start directly
 * there. Each is read only in its own form: <script>.js run by Python or <script>.py by a Node program is not read.
 *
 * Only what a shell would pass the script unchanged is read: words with single or double quotes and backslashes, and a
 * here-document on the script's own line. A word with an unquoted $ or backquote is kept as written; it then matches
 * nothing, since the script got something else. Text the script read from a pipe instead of a here-document cannot be
 * computed, and is then found by the command containing it.
 *
 * A command PowerShell runs (shellDialect(): agy's run_command on Windows, Claude Code's PowerShell tool, Codex's
 * command string on Windows) is read the way PowerShell reads it instead (psPipelines()): a backslash is a plain
 * character, and the text the script reads is what a here-string or a string piped straight into it holds.
 * src/host/retitle.js and src/agent-host/schedule-calls.js read retitle and schedule-task commands the same way.
 * A command Codex reports as the line of words it started a shell with is read as that shell reads the script among
 * them (lineScript()).
 *
 * No editor API here: the conversation host loads this file too.
 */
const sourceIds = require('../../../src/source-ids');
const engineRegistry = require('../../../src/engines/registry');

/* Operators that end a simple command. */
const OPERATORS = ['&&', '||', ';;', '|&', '<<-', '<<<', '<<', '>>', '&>', '2>', ';', '|', '&', '<', '>', '(', ')'];

/*
 * The words of one line of shell, as { segments: [[word, ...], ...], heredocs: [{ delimiter, quoted, strip }] }: a
 * segment for each simple command, split at the operators above. A here-document's delimiter is not a word of its
 * segment; a redirection's target is dropped with it.
 */
function lineWords(line) {
  const segments = [[]];
  const heredocs = [];
  let i = 0, word = null, pendingHeredoc = null, dropNext = false;
  const end = () => {
    if (word === null) return;
    if (pendingHeredoc) { heredocs.push({ delimiter: word.text, quoted: word.quoted, strip: pendingHeredoc === '<<-' }); pendingHeredoc = null; }
    else if (dropNext) dropNext = false;
    else segments[segments.length - 1].push(word.text);
    word = null;
  };
  const add = (s, quoted = false) => { if (word === null) word = { text: '', quoted: false }; word.text += s; if (quoted) word.quoted = true; };
  while (i < line.length) {
    const c = line[i];
    if (c === ' ' || c === '\t') { end(); i++; continue; }
    if (c === '#' && word === null) break;
    if (c === "'") {
      const j = line.indexOf("'", i + 1);
      if (j < 0) return null;
      add(line.slice(i + 1, j), true);
      i = j + 1;
      continue;
    }
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < line.length && line[j] !== '"') {
        if (line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) { s += line[j + 1]; j += 2; continue; }
        s += line[j++];
      }
      if (j >= line.length) return null;
      add(s, true);
      i = j + 1;
      continue;
    }
    if (c === '\\') {
      if (i + 1 < line.length) add(line[i + 1], true);
      i += 2;
      continue;
    }
    const op = OPERATORS.find((o) => line.startsWith(o, i));
    if (op && !(op === '2>' && word !== null)) {
      end();
      if (op === '<<' || op === '<<-') pendingHeredoc = op;
      else if (op === '<<<' || op === '<' || op === '>' || op === '>>' || op === '&>' || op === '2>') {
        dropNext = true;
        /* 2>&1, >&2: the target is part of the operator. */
        if (line[i + op.length] === '&') { i += op.length + 1; while (i < line.length && /[0-9-]/.test(line[i])) i++; dropNext = false; continue; }
      } else if (segments[segments.length - 1].length) segments.push([]);
      i += op.length;
      continue;
    }
    add(c);
    i++;
  }
  end();
  return { segments: segments.filter((s) => s.length), heredocs };
}

/* The body of each here-document that `lines[from]` opens, in order, as the lines after it hold them. */
function heredocBodies(lines, from, heredocs) {
  const bodies = [];
  let k = from + 1;
  for (const h of heredocs) {
    const body = [];
    for (; k < lines.length; k++) {
      const l = h.strip ? lines[k].replace(/^\t+/, '') : lines[k];
      if (l === h.delimiter) { k++; break; }
      body.push(l);
    }
    bodies.push({ text: body.length ? body.join('\n') + '\n' : '', quoted: h.quoted });
  }
  return bodies;
}

/* The quotes PowerShell takes for ' and for ", typographic ones included. */
const PS_SINGLE = "'\u2018\u2019\u201a\u201b";
const PS_DOUBLE = '"\u201c\u201d\u201e';
const isQuote = (quotes, ch) => typeof ch === 'string' && ch.length === 1 && quotes.includes(ch);
/* What a backtick escape in a double-quoted string stands for; any other character stands for itself. */
const PS_ESCAPES = { 0: '\0', a: '\x07', b: '\b', e: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
/* A $ that starts a variable or a subexpression, which PowerShell expands. */
const PS_EXPANDS = /^\$[A-Za-z0-9_?^:{($]/;

/*
 * The pipelines of a command PowerShell runs, each [{ words, start, literal }, ...]: an element for each command or
 * expression, split at a pipe (`start` 'pipe'), at the start of a statement ('statement', after a line break, ;, && or
 * ||) and around parentheses and braces ('group'). `literal` is the text of an element that is only a string or a
 * here-string, undefined when PowerShell would expand it, and null for any other element. The call operator & in front
 * of a command is not one of its words. A word keeps an expanding $
 * as written, as lineWords() does. A redirection's target is dropped with it; a pipe that ends a line, or a line that
 * starts with one, carries the pipeline on. Reading stops at a string or here-string left open, and the pipeline it is in
 * is dropped.
 */
function psPipelines(command) {
  const s = String(command);
  const pipelines = [];
  let pipeline = [], elem = { words: [], tokens: 0, start: 'statement', literal: null }, word = null, dropNext = false;
  const endWord = () => {
    if (word === null) return;
    if (dropNext) dropNext = false;
    else { elem.words.push(word.text); elem.tokens++; elem.only = elem.tokens === 1 && word.string ? word : null; }
    word = null;
  };
  const endElem = (next) => {
    endWord();
    if (elem.words.length) {
      elem.literal = elem.only && !elem.call ? (elem.only.known ? elem.only.text : undefined) : null;
      pipeline.push({ words: elem.words, start: elem.start, literal: elem.literal });
    }
    elem = { words: [], tokens: 0, start: next, literal: null };
  };
  const endPipeline = () => {
    endElem('statement');
    if (pipeline.length) pipelines.push(pipeline);
    pipeline = [];
  };
  const add = (text, { string = false, known = true } = {}) => {
    if (word === null) word = { text: '', string, known: true };
    else word.string = false;
    word.text += text;
    if (!known) word.known = false;
  };
  const lineEnd = (j) => { const k = s.indexOf('\n', j); return k < 0 ? s.length : k; };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t' || (c === '\r' && s[i + 1] !== '\n')) { endWord(); i++; continue; }
    if (c === '\n' || c === '\r') {
      i += c === '\r' ? 2 : 1;
      endWord();
      /* After a pipe that ends a line, or before a line that starts with one, the pipeline goes on. */
      if (!elem.words.length && elem.start === 'pipe') continue;
      let k = i;
      while (k < s.length && /[ \t\r\n]/.test(s[k])) k++;
      if (s[k] === '|' && s[k + 1] !== '|') continue;
      endPipeline();
      continue;
    }
    if (c === '#' && word === null) { i = lineEnd(i); continue; }
    if (c === '<' && s[i + 1] === '#') { const k = s.indexOf('#>', i + 2); i = k < 0 ? s.length : k + 2; continue; }
    if (c === '`') {
      if (s[i + 1] === '\n' || (s[i + 1] === '\r' && s[i + 2] === '\n')) { endWord(); i += s[i + 1] === '\n' ? 2 : 3; continue; }
      if (i + 1 < s.length) add(s[i + 1]);
      i += 2;
      continue;
    }
    /* A here-string: @' or @" closing its line, its text the lines up to the one that starts with the quote and @. */
    if (c === '@' && word === null && isQuote(PS_SINGLE + PS_DOUBLE, s[i + 1]) && /^[ \t]*\r?$/.test(s.slice(i + 2, lineEnd(i)))) {
      const quotes = isQuote(PS_SINGLE, s[i + 1]) ? PS_SINGLE : PS_DOUBLE;
      const from = lineEnd(i) + 1;
      let k = from - 1, to = -1;
      while (k < s.length) {
        if (isQuote(quotes, s[k + 1]) && s[k + 2] === '@') { to = k; break; }
        const n = s.indexOf('\n', k + 1);
        if (n < 0) break;
        k = n;
      }
      if (to < 0 || from > s.length) return pipelines;
      const text = to < from ? '' : s.slice(from, s[to - 1] === '\r' ? to - 1 : to);
      const expands = quotes === PS_DOUBLE && (text.includes('`') || /\$[A-Za-z0-9_?^:{($]/.test(text));
      add(text, { string: true, known: !expands });
      i = to + 3;
      continue;
    }
    if (isQuote(PS_SINGLE, c)) {
      let j = i + 1, text = '';
      for (;;) {
        if (j >= s.length) return pipelines;
        if (isQuote(PS_SINGLE, s[j])) {
          if (isQuote(PS_SINGLE, s[j + 1])) { text += s[j]; j += 2; continue; }
          break;
        }
        text += s[j++];
      }
      add(text, { string: word === null });
      i = j + 1;
      continue;
    }
    if (isQuote(PS_DOUBLE, c)) {
      let j = i + 1, text = '', known = true;
      for (;;) {
        if (j >= s.length) return pipelines;
        const d = s[j];
        if (d === '`' && j + 1 < s.length) { const e = s[j + 1]; text += Object.prototype.hasOwnProperty.call(PS_ESCAPES, e) ? PS_ESCAPES[e] : e; j += 2; continue; }
        if (isQuote(PS_DOUBLE, d)) {
          if (isQuote(PS_DOUBLE, s[j + 1])) { text += '"'; j += 2; continue; }
          break;
        }
        if (PS_EXPANDS.test(s.slice(j, j + 2))) {
          known = false;
          /* A subexpression may hold quotes of its own: it runs to its closing parenthesis. */
          if (s[j + 1] === '(') {
            let depth = 0, k = j + 1;
            for (; k < s.length; k++) { if (s[k] === '(') depth++; else if (s[k] === ')' && --depth === 0) break; }
            text += s.slice(j, k + 1);
            j = k + 1;
            continue;
          }
        }
        text += s[j++];
      }
      add(text, { string: word === null, known });
      i = j + 1;
      continue;
    }
    if (c === '|') {
      if (s[i + 1] === '|') { endPipeline(); i += 2; continue; }
      endElem('pipe');
      i++;
      continue;
    }
    if (c === ';') { endPipeline(); i++; continue; }
    if (c === '&') {
      if (s[i + 1] === '&') { endPipeline(); i += 2; continue; }
      /* The call operator in front of a command; anywhere else it puts the pipeline in the background. */
      if (word === null && !elem.words.length && !elem.call) { elem.call = true; i++; continue; }
      endPipeline();
      i++;
      continue;
    }
    if (word === null) {
      const r = /^(?:[1-6*]?>>?(&[12])?|<)/.exec(s.slice(i, i + 5));
      if (r) { endWord(); if (!r[1]) dropNext = true; i += r[0].length; continue; }
    }
    if ('(){}'.includes(c)) { endElem('group'); i++; continue; }
    add(c, { known: !(c === '$' && PS_EXPANDS.test(s.slice(i, i + 2))) });
    i++;
  }
  endPipeline();
  return pipelines;
}

/* Whether a word names the script `name`, with or without a folder. */
const runs = (w, name) => w === name || w.endsWith('/' + name) || w.endsWith('\\' + name);
const PYTHON = /(^|[\\/])(python[0-9.]*|py)(\.exe)?$/i;
/* A program that runs a script's Node form: the launcher, node, or on Windows the program the launcher recorded for
   the machine, which is an .exe such as VS Code's own (run with ELECTRON_RUN_AS_NODE=1). Python's programs are not. */
const NODE = /(^|[\\/])(run-node(\.cmd)?|node(\.exe)?|[^\\/]+\.exe)$/i;
const isNode = (w) => NODE.test(w) && !PYTHON.test(w);
/* The shared script's name without .py or .js: callers name it either way. */
const baseOf = (script) => String(script).replace(/\.(py|js)$/, '');
/* nice's niceness, and timeout's duration: a number with an optional unit. */
const NICENESS = /^[+-]?[0-9]+$/;
const DURATION = /^([0-9]+\.?[0-9]*|\.[0-9]+)[smhd]?$/;
/* timeout's options that take no value, and those that take one, given apart (-k 5) or joined (-k5, --kill-after=5). */
const TIMEOUT_FLAGS = ['--preserve-status', '--foreground', '--verbose', '-v', '-f', '-p'];
const TIMEOUT_VALUED = ['-k', '-s', '--kill-after', '--signal'];
/* How many words of `seg` from `i` on are a command that runs the rest (env, exec, command, nice with its options,
   timeout with its options and duration), or 0 when seg[i] starts none, or one the command would refuse. */
function wrapperWords(seg, i) {
  const w = seg[i];
  if (w === 'env' || w === 'exec' || w === 'command') return 1;
  let j = i + 1;
  if (w === 'nice') {
    for (;;) {
      const o = seg[j];
      if (o === '-n' || o === '--adjustment') { if (!NICENESS.test(seg[j + 1] || '')) return 0; j += 2; continue; }
      if (/^(-n|--adjustment=)[+-]?[0-9]+$/.test(o || '') || /^--?[0-9]+$/.test(o || '')) { j++; continue; }
      if (o === '--') j++;
      return j - i;
    }
  }
  if (w === 'timeout') {
    for (;;) {
      const o = seg[j];
      if (o === undefined) return 0;
      if (TIMEOUT_FLAGS.includes(o)) { j++; continue; }
      if (TIMEOUT_VALUED.includes(o)) { if (seg[j + 1] === undefined) return 0; j += 2; continue; }
      if (/^-[ks]./.test(o) || /^--(kill-after|signal)=/.test(o)) { j++; continue; }
      if (o === '--') j++;
      break;
    }
    return DURATION.test(seg[j] || '') ? j + 1 - i : 0;
  }
  return 0;
}
/* Where a simple command runs the shared script `script` (its name, with or without .py or .js), after what comes
   before a command (variable assignments, env, exec, command, nice and timeout with their options): <script>.py as the
   first word or the first after Python and its options, or <script>.js as the word right after a Node program (NODE);
   -1 when it does not run it. <script>.js after Python, and <script>.py after a Node program, run nothing the scripts
   know. A word that is only a variable, such as "$RELAY", is not the script: what the shell runs then cannot be read
   from the command. */
function scriptAt(seg, script) {
  const base = baseOf(script);
  const py = `${base}.py`, js = `${base}.js`;
  let python = false;
  for (let i = 0; i < seg.length; i++) {
    const w = seg[i];
    if (runs(w, py)) return i;
    if (PYTHON.test(w)) { python = true; continue; }
    if (python) { if (/^-/.test(w)) continue; return -1; }
    if (isNode(w)) return i + 1 < seg.length && runs(seg[i + 1], js) ? i + 1 : -1;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) continue;
    const n = wrapperWords(seg, i);
    if (!n) return -1;
    i += n - 1;
  }
  return -1;
}

/*
 * Each run of the shared script `script` in `command` (scriptAt(): <script>.py by Python, <script>.js by a Node
 * program), as { args, stdin }: the words after the script on its line, and the text of the first here-document on
 * that line, or null when it has none. A body without a quoted delimiter is the shell's to expand; it is kept only when
 * it holds nothing the shell would change. In `dialect` 'powershell', `stdin` is the text a string or here-string piped
 * straight into the script holds, with the line break PowerShell ends it with, undefined when PowerShell would expand
 * it, and null when nothing like that is piped in.
 */
function scriptRuns(command, script, dialect = 'posix') {
  const base = baseOf(script);
  if (typeof command !== 'string' || !command.includes(base)) return [];
  if (dialect === 'powershell') return psRuns(command, base);
  const lines = command.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  for (let n = 0; n < lines.length; n++) {
    if (!lines[n].includes(base)) continue;
    const parsed = lineWords(lines[n]);
    if (!parsed) continue;
    const bodies = parsed.heredocs.length ? heredocBodies(lines, n, parsed.heredocs) : [];
    const first = bodies[0];
    const stdin = first ? (first.quoted || !/[$`\\]/.test(first.text) ? first.text : undefined) : null;
    for (const seg of parsed.segments) {
      const at = scriptAt(seg, base);
      if (at < 0) continue;
      out.push({ args: seg.slice(at + 1), stdin });
    }
  }
  return out;
}

function psRuns(command, script) {
  const out = [];
  for (const pipeline of psPipelines(command)) {
    pipeline.forEach((el, n) => {
      const at = scriptAt(el.words, script);
      if (at < 0) return;
      const from = n === 1 && el.start === 'pipe' && pipeline[0].start === 'statement' ? pipeline[0].literal : null;
      out.push({ args: el.words.slice(at + 1), stdin: typeof from === 'string' ? `${from}\n` : from });
    });
  }
  return out;
}

/* Python's os.path.isabs for the platforms the scripts run on, after the shell has expanded a leading ~. */
const isAbs = (w) => /^[/\\~]/.test(w) || /^[A-Za-z]:[\\/]/.test(w);

/*
 * The messages `command` sends with message.py send or message.js send, as [{ to, text }]: `text` is what the script
 * read, or null when it read standard input from something other than a here-document on its line.
 */
function messageSends(command, dialect = 'posix') {
  const out = [];
  /* message.py drops the line breaks around the text; PowerShell's end in \r\n. */
  const ends = dialect === 'powershell' ? /^[\r\n]+|[\r\n]+$/g : /^\n+|\n+$/g;
  for (const r of scriptRuns(command, 'message', dialect)) {
    const a = r.args;
    if (a.length !== 3 || a[0] !== 'send' || a[1] !== '--to' || !a[2].trim()) continue;
    if (r.stdin === undefined) continue;
    out.push({ to: a[2], text: r.stdin === null ? null : r.stdin.replace(ends, '') });
  }
  return out;
}

/* steward-relay.js's flags (FLAGS there) and the modifiers that take no value. */
const FLAGS = ['--rename', '--close', '--open', '--resume', '--handoff', '--take', '--drop', '--all', '--new', '--archive',
  '--take-lead', '--hand-over', '--transfer', '--draft', '--suggest-title', '--model'];
const MODIFIERS = ['--confirmed', '--windows', '--ask', '--temp', '--tab', '--show'];
const SWITCHES = ['--all', '--new'];
/* What --open takes with a value: the new conversation's agent, model and effort, and its new worktree and the commit
   that starts from. */
const OPEN_CHOICE = ['--agent', '--model', '--effort', '--worktree', '--base'];
/* Python's str.strip() and " ".join(s.split()). */
const pyStrip = (s) => s.replace(/^[\s\u0085]+|[\s\u0085]+$/g, '');
const pyWords = (s) => s.split(/[\s\u0085]+/).filter(Boolean).join(' ');
/* A plan row number, as steward-relay.js's ROW takes one. */
const ROW = /^[0-9]+(\.[0-9]+)*$/;
/* steward_table.managed_id(): a Claude Code session id in lower case, another agent's key with OpenCode's id in use,
   or '' for anything else. */
const CLAUDE_ID = /^[0-9A-Fa-f][0-9A-Fa-f-]{7,}$/;
const KEY = /^([a-z0-9][a-z0-9-]{0,63}):([A-Za-z0-9][A-Za-z0-9_-]{0,199})$/;
function managedId(x) {
  if (CLAUDE_ID.test(x)) return x.toLowerCase();
  const m = KEY.exec(x);
  if (!m) return '';
  const source = sourceIds.canonical(m[1]);
  if (source !== 'claude-code') return `${source}:${m[2]}`;
  return CLAUDE_ID.test(m[2]) ? m[2].toLowerCase() : '';
}

/* --archive, as archive() in steward-relay.js reads it: the conversations from the arguments, or else from standard
   input, and a last argument that is a path names the plugin data directory. */
function archiveRequest(args, stdin) {
  const rest = args.filter((a) => a !== '--archive');
  if (rest.some((a) => FLAGS.includes(a) || MODIFIERS.includes(a) || a === '--said-at' || a === '--effort')) return null;
  if (rest.length && isAbs(rest[rest.length - 1])) rest.pop();
  let names = rest;
  if (!names.length) {
    if (typeof stdin !== 'string') return null;
    names = stdin.split(/[\s\u0085]+/).filter(Boolean);
  }
  const ids = [];
  for (const n of names) {
    const id = managedId(n);
    if (!id) return null;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.length ? { kind: 'archive', text: '', fields: { ids: ids.join(' ') } } : null;
}

/* --transfer, as transfer() in steward-relay.js reads it: the target, then the conversations from the arguments or else
   from standard input, `--auto` with exactly one and its reason on standard input (cut to MAX_REASON there), and a
   last argument that is a path naming the plugin data directory. */
const MAX_REASON = 500;
function transferRequest(args, stdin) {
  const rest = [];
  let auto = false, said = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--auto') { auto = true; continue; }
    if (a === '--said-at') { if (i + 1 >= args.length || said) return null; said = true; i++; continue; }
    if (a !== '--transfer') rest.push(a);
  }
  if (!rest.length || rest.some((a) => FLAGS.includes(a) || MODIFIERS.includes(a) || a === '--effort')) return null;
  if (rest.length > 1 && isAbs(rest[rest.length - 1])) rest.pop();
  const to = managedId(rest[0]);
  if (!to || to.includes(':')) return null;
  if (auto && (said || rest.length !== 2)) return null;
  const input = typeof stdin === 'string' ? pyStrip(stdin) : '';
  if (auto && !input) return null;
  let names = rest.slice(1);
  if (!names.length && !auto) names = input.split(/[\s\u0085]+/).filter(Boolean);
  const ids = [];
  for (const n of names) {
    const id = managedId(n);
    if (!id) return null;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.length ? { kind: 'transfer', text: auto ? [...input].slice(0, MAX_REASON).join('') : '', fields: { to, ids: ids.join(' '), auto } } : null;
}

/*
 * The supervisor request one run of steward-relay.js writes, as { kind, text, fields }, the way its main() and model()
 * read their arguments: one of the five kinds it writes through supervising.js, or close, open, resume, handoff, draft,
 * archive or transfer, which it writes itself with the fields its stamped() gives them. null for a run that writes none of these or that
 * the script would refuse as wrongly used. `text` is null when the script read standard input from something other than a
 * here-document on its line.
 */
function relayRequest(args, stdin) {
  /* --open takes --agent, --model, --effort, --worktree and --base, each with a value and at most once; the call names
     each only when its value is not empty, and --model there is not a request of its own. */
  const choice = {};
  if (args.includes('--open')) {
    const kept = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (OPEN_CHOICE.includes(a)) {
        if (i + 1 >= args.length || a in choice) return null;
        choice[a] = args[++i];
        continue;
      }
      kept.push(a);
    }
    args = kept;
  }
  const chosen = Object.fromEntries(OPEN_CHOICE.filter((a) => choice[a]).map((a) => [a.slice(2), choice[a]]));
  /* A resume's message is optional, and without a here-document the script reads none. */
  if (args.includes('--resume') && stdin === null) stdin = '';
  if (args.includes('--archive')) return archiveRequest(args, stdin);
  if (args.includes('--transfer')) return transferRequest(args, stdin);
  if (stdin === undefined) return null;
  const read = () => (stdin === null ? null : pyStrip(stdin));
  if (args.includes('--model')) {
    const rest = [], given = {};
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '--effort' || a === '--said-at') {
        if (i + 1 >= args.length || a in given) return null;
        given[a] = args[++i];
        continue;
      }
      if (a !== '--model') rest.push(a);
    }
    if (rest.length > 1 && isAbs(rest[rest.length - 1])) rest.pop();
    /* With no model, --effort changes the effort only, as an empty model does; Windows PowerShell 5.1 drops an empty
       argument on its way to the script, so the script may have read none where the command shows ''. */
    if (rest.length === 1 && '--effort' in given) rest.push('');
    if (rest.some((a) => FLAGS.includes(a) || MODIFIERS.includes(a)) || rest.length !== 2) return null;
    if (!('--said-at' in given)) return null;
    return { kind: 'model', text: '', fields: { key: rest[0], model: rest[1], effort: given['--effort'] || '' } };
  }
  let list = args.slice();
  let saidAt = false;
  const s = list.indexOf('--said-at');
  if (s >= 0) {
    if (!list.includes('--rename') || s + 1 >= list.length || list.filter((a) => a === '--said-at').length > 1) return null;
    saidAt = true;
    list = list.slice(0, s).concat(list.slice(s + 2));
  }
  const flags = list.filter((a) => FLAGS.includes(a));
  if (flags.length > 1) return null;
  const action = flags[0] || '';
  const valued = {};
  let rest = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (SWITCHES.includes(a)) {
      if (i + 1 >= list.length || a in valued) return null;
      valued[a] = list[++i];
      continue;
    }
    if (!FLAGS.includes(a) && !MODIFIERS.includes(a)) rest.push(a);
  }
  if (list.includes('--windows') || (list.includes('--confirmed') && action !== '--close') || (list.includes('--temp') && action !== '--open')) return null;
  /* --tab and --show, for an open or a resume with a tab: the call names each only when given. */
  const tabbing = list.includes('--tab'), showing = list.includes('--show');
  if ((tabbing || showing) && action !== '--open' && action !== '--resume') return null;
  const shown = Object.assign(tabbing ? { tab: true } : {}, showing ? { show: true } : {});
  const asking = list.includes('--ask');
  if (asking && action !== '--take-lead') return null;
  const switching = SWITCHES.includes(action);
  const naming = action === '--take' || action === '--drop';
  /* A handoff names no conversation; any argument is the plugin data folder. */
  if (action === '--handoff') {
    if (rest.length > 1 || (rest.length && !isAbs(rest[0]))) return null;
    return { kind: 'handoff', text: read(), fields: {} };
  }
  const unnamed = naming && rest.every(isAbs);
  let named = '';
  if (unnamed) {
    if (stdin === null) return null;
    named = pyWords(stdin);
  }
  if (switching || unnamed) rest = [''].concat(rest);
  if (action === '--draft') {
    /* --draft <conversation> <row> [<plugin data directory>], the suggested answer on standard input. */
    const row = rest.length > 1 ? rest.splice(1, 1)[0] : '';
    const to = rest.length ? managedId(rest[0]) : '';
    if (rest.length > 2 || !ROW.test(row) || !to) return null;
    return { kind: 'draft', text: read(), fields: { to, row } };
  }
  if (rest.length > 2) return null;
  const target = named || (rest.length ? rest[0] : '');
  if (switching) {
    const value = valued[action];
    if (value !== 'on' && value !== 'off') return null;
    return { kind: 'manage', text: '', fields: { op: action.slice(2), key: '', value } };
  }
  if (!target) return null;
  if (naming) return { kind: 'manage', text: '', fields: { op: action.slice(2), key: target, value: '' } };
  if (action === '--take-lead') return { kind: 'take-lead', text: '', fields: { key: target, ask: asking } };
  if (action === '--hand-over') return { kind: 'hand-over', text: read(), fields: { key: target } };
  if (action === '--close') return { kind: 'close', text: '', fields: { to: target, confirmed: list.includes('--confirmed') } };
  if (action === '--open') return isAbs(target) ? { kind: 'open', text: read(), fields: Object.assign({ folder: target, temp: list.includes('--temp') }, chosen, shown) } : null;
  if (action === '--resume') return { kind: 'resume', text: read(), fields: Object.assign({ to: target }, shown) };
  if (action === '' || action === '--rename') {
    return { kind: 'relay', text: read(), fields: { to: target, action: action ? 'rename' : 'send', asked: saidAt } };
  }
  return null;
}

/* The supervisor requests `command` writes with steward-relay.py or steward-relay.js, as relayRequest() gives them. */
function relayRequests(command, dialect = 'posix') {
  return scriptRuns(command, 'steward-relay', dialect).map((r) => relayRequest(r.args, r.stdin)).filter(Boolean);
}

/* Whether the conversations of `engine` run these scripts from a shell tool, and so make their requests with `via`
   'command' (src/engines/registry.js planCalls). */
const asksByCommand = (engine) => engineRegistry.callsByCommand(engine);

/*
 * The shell command that call `name` with `input` of a conversation of `engine` runs, or null when the call runs none:
 * Claude Code's Bash and PowerShell tools with `command`, and agy's run_command with CommandLine. A call that reaches the
 * page through ACP may be named after its kind, bash, and carry the command as `command`.
 */
function shellCommand(engine, name, input) {
  const i = input && typeof input === 'object' ? input : {};
  if (engine === 'claude') return (name === 'Bash' || name === 'PowerShell') && typeof i.command === 'string' ? i.command : null;
  if (engine !== 'antigravity' || (name !== 'run_command' && name !== 'bash')) return null;
  if (typeof i.CommandLine === 'string') return i.CommandLine;
  return typeof i.command === 'string' ? i.command : null;
}

/*
 * How the shell that runs call `name` of a conversation of `engine` reads its command, on `platform` (process.platform's
 * values): 'powershell' for Claude Code's PowerShell tool, for agy's run_command on Windows, where agy runs commands in
 * PowerShell, and for Codex's exec_command and shell_command on Windows, whose command string runs in the user's default
 * shell, which Codex makes PowerShell there; 'posix' for the others, Claude Code's Bash tool on Windows included, which
 * runs bash there. A Codex call that names its shell, in a command list or exec_command's `shell`, is read by the shell
 * it names (programDialect()).
 */
function shellDialect(engine, name, platform = process.platform) {
  if (engine === 'claude') return name === 'PowerShell' ? 'powershell' : 'posix';
  if (engine === 'codex') return platform === 'win32' && (name === 'exec_command' || name === 'shell_command') ? 'powershell' : 'posix';
  return engine === 'antigravity' && platform === 'win32' ? 'powershell' : 'posix';
}

/*
 * How the shell a program word names reads a command, telling shells apart by name as Codex does (detect_shell_type()
 * in its shell-command crate): 'powershell' for pwsh and powershell, 'posix' for bash, zsh and sh, each with or without
 * a folder and .exe; '' for any other.
 */
function programDialect(word) {
  const base = String(word || '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
  if (base === 'pwsh' || base === 'powershell') return 'powershell';
  return base === 'bash' || base === 'zsh' || base === 'sh' ? 'posix' : '';
}

/* Characters a POSIX shell reads as more than part of a word when they are not quoted. */
const POSIX_SPECIAL = '|&;<>()$`*?[{}';

/*
 * The words a POSIX shell splits `text` into as one simple command, its quotes and backslashes taken out, or null when
 * the shell would read more than words in it: an operator, an expansion, a pattern, a comment or a quote left open. A
 * line break outside quotes ends a word as a blank does.
 */
function posixWords(text) {
  const s = String(text);
  const words = [];
  let word = null;
  const add = (t) => { word = (word === null ? '' : word) + t; };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === ' ' || c === '\t' || c === '\n') { if (word !== null) words.push(word); word = null; i++; continue; }
    if (c === "'") {
      const j = s.indexOf("'", i + 1);
      if (j < 0) return null;
      add(s.slice(i + 1, j));
      i = j + 1;
      continue;
    }
    if (c === '"') {
      let j = i + 1, t = '';
      for (;;) {
        if (j >= s.length || s[j] === '$' || s[j] === '`') return null;
        if (s[j] === '"') break;
        if (s[j] === '\\' && '"\\$`\n'.includes(s[j + 1] || 'x')) { if (s[j + 1] !== '\n') t += s[j + 1]; j += 2; continue; }
        t += s[j++];
      }
      add(t);
      i = j + 1;
      continue;
    }
    if (c === '\\') {
      if (i + 1 >= s.length) return null;
      if (s[i + 1] !== '\n') add(s[i + 1]);
      i += 2;
      continue;
    }
    if (POSIX_SPECIAL.includes(c) || ((c === '#' || c === '~') && word === null)) return null;
    add(c);
    i++;
  }
  if (word !== null) words.push(word);
  return words;
}

/* The options Codex takes before -Command in a list that starts PowerShell (extract_powershell_command() in its
   shell-command crate). */
const PS_OPTIONS = ['-nologo', '-noprofile'];

/*
 * The script command list `words` runs, and how its shell reads it: { text, dialect }, or null for a list that starts
 * PowerShell in another way. A list that starts PowerShell runs the script after -Command or -c, which follows only the
 * options above and ends the list; another list runs its words, or the script of one such as ['bash', '-lc', script],
 * in a POSIX shell.
 */
function listScript(words) {
  const w = words.map(String);
  if (programDialect(w[0]) === 'powershell') {
    let i = 1;
    while (i < w.length && PS_OPTIONS.includes(w[i].toLowerCase())) i++;
    return /^-(command|c)$/i.test(w[i] || '') && i + 2 === w.length ? { text: w[i + 1], dialect: 'powershell' } : null;
  }
  return { text: w.length >= 3 && /^-l?c$/.test(w[1]) ? w[2] : w.join(' '), dialect: 'posix' };
}

/*
 * The script command line `line` runs, as listScript() gives it from the line's words (posixWords()), when the line
 * starts PowerShell, or a POSIX shell with -c or -lc and the script as its only other word: the words Codex starts a
 * command's shell with (derive_exec_args() in its core crate), which its app-server joins into the line it reports
 * (shlex_join()). Any other line is run as it is by a POSIX shell. null for a line that starts PowerShell in another
 * way.
 *
 * A Codex page shows a command by the same reading (chat/media/codex-timeline.js unwrapShell()), in a copy of this,
 * posixWords() and programDialect() of its own, since the page cannot load this file: a change to one is to be made in
 * the other, and chat/test/ui/codex-shell-line.test.js holds the two to the same script.
 */
function lineScript(line) {
  const s = String(line);
  const w = posixWords(s);
  const shell = w && w.length ? programDialect(w[0]) : '';
  if (shell === 'powershell') return listScript(w);
  if (shell === 'posix' && w.length === 3 && /^-l?c$/.test(w[1])) return { text: w[2], dialect: 'posix' };
  return { text: s, dialect: 'posix' };
}

module.exports = { lineWords, psPipelines, scriptRuns, messageSends, relayRequest, relayRequests, asksByCommand, shellCommand, shellDialect, programDialect,
  posixWords, listScript, lineScript };
