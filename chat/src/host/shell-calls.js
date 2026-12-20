// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shared scripts a Claude Code conversation runs from its Bash tool, and an Antigravity one from agy's run_command
 * (shellCommand()), to send a message to another conversation (message.py send) or to act as a supervisor
 * (steward-relay.py), read back from the command it ran. src/host/messages.js
 * and src/host/supervise.js confirm such a conversation's requests (Agent Tower's docs/protocol.md, "Messages between
 * conversations" and "Supervisor request kinds") with what this finds: the request's fields as the script would have
 * written them, computed from the command line and its here-document the way the script reads its arguments and
 * standard input.
 *
 * Only what a shell would pass the script unchanged is read: words with single or double quotes and backslashes, and a
 * here-document on the script's own line. A word with an unquoted $ or backquote is kept as written; it then matches
 * nothing, since the script got something else. Text the script read from a pipe instead of a here-document cannot be
 * computed, and is then found by the command containing it.
 *
 * No editor API here: the conversation host loads this file too.
 */
const sourceIds = require('../../../src/source-ids');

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

/* Whether a word names the script `name`, with or without a folder. */
const runs = (w, name) => w === name || w.endsWith('/' + name) || w.endsWith('\\' + name);
const PYTHON = /(^|[\\/])(python[0-9.]*|py)(\.exe)?$/i;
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
/* Where a simple command runs script `name`: its first word, or the first after the interpreter, its options and
   what comes before a command (variable assignments, env, exec, command, nice and timeout with their options); -1 when
   it does not run it. A word that is only a variable, such as "$RELAY", is not the script: what the shell runs then
   cannot be read from the command. */
function scriptAt(seg, name) {
  let python = false;
  for (let i = 0; i < seg.length; i++) {
    const w = seg[i];
    if (runs(w, name)) return i;
    if (PYTHON.test(w)) { python = true; continue; }
    if (python) { if (/^-/.test(w)) continue; return -1; }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) continue;
    const n = wrapperWords(seg, i);
    if (!n) return -1;
    i += n - 1;
  }
  return -1;
}

/*
 * Each run of script `name` in `command`, as { args, stdin }: the words after the script on its line, and the text of
 * the first here-document on that line, or null when it has none. A body without a quoted delimiter is the shell's to
 * expand; it is kept only when it holds nothing the shell would change.
 */
function scriptRuns(command, name) {
  if (typeof command !== 'string' || !command.includes(name)) return [];
  const lines = command.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  for (let n = 0; n < lines.length; n++) {
    if (!lines[n].includes(name)) continue;
    const parsed = lineWords(lines[n]);
    if (!parsed) continue;
    const bodies = parsed.heredocs.length ? heredocBodies(lines, n, parsed.heredocs) : [];
    const first = bodies[0];
    const stdin = first ? (first.quoted || !/[$`\\]/.test(first.text) ? first.text : undefined) : null;
    for (const seg of parsed.segments) {
      const at = scriptAt(seg, name);
      if (at < 0) continue;
      out.push({ args: seg.slice(at + 1), stdin });
    }
  }
  return out;
}

/* Python's os.path.isabs for the platforms the scripts run on, after the shell has expanded a leading ~. */
const isAbs = (w) => /^[/\\~]/.test(w) || /^[A-Za-z]:[\\/]/.test(w);

/*
 * The messages `command` sends with message.py send, as [{ to, text }]: `text` is what the script read, or null when it
 * read standard input from something other than a here-document on its line.
 */
function messageSends(command) {
  const out = [];
  for (const r of scriptRuns(command, 'message.py')) {
    const a = r.args;
    if (a.length !== 3 || a[0] !== 'send' || a[1] !== '--to' || !a[2].trim()) continue;
    if (r.stdin === undefined) continue;
    out.push({ to: a[2], text: r.stdin === null ? null : r.stdin.replace(/^\n+|\n+$/g, '') });
  }
  return out;
}

/* steward-relay.py's flags (FLAGS there) and the modifiers that take no value. */
const FLAGS = ['--rename', '--close', '--open', '--resume', '--handoff', '--take', '--drop', '--all', '--new', '--archive',
  '--take-lead', '--hand-over', '--transfer', '--draft', '--suggest-title', '--model'];
const MODIFIERS = ['--confirmed', '--windows', '--ask', '--temp', '--tab', '--show'];
const SWITCHES = ['--all', '--new'];
/* Python's str.strip() and " ".join(s.split()). */
const pyStrip = (s) => s.replace(/^[\s\u0085]+|[\s\u0085]+$/g, '');
const pyWords = (s) => s.split(/[\s\u0085]+/).filter(Boolean).join(' ');
/* A plan row number, as steward-relay.py's ROW takes one. */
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

/* --archive, as archive() in steward-relay.py reads it: the conversations from the arguments, or else from standard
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

/* --transfer, as transfer() in steward-relay.py reads it: the target, then the conversations from the arguments or else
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
 * The supervisor request one run of steward-relay.py writes, as { kind, text, fields }, the way its main() and model()
 * read their arguments: one of the five kinds it writes through supervising.py, or close, open, resume, handoff, draft,
 * archive or transfer, which it writes itself with the fields its stamped() gives them. null for a run that writes none of these or that
 * the script would refuse as wrongly used. `text` is null when the script read standard input from something other than a
 * here-document on its line.
 */
function relayRequest(args, stdin) {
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
  if (action === '--open') return isAbs(target) ? { kind: 'open', text: read(), fields: Object.assign({ folder: target, temp: list.includes('--temp') }, shown) } : null;
  if (action === '--resume') return { kind: 'resume', text: read(), fields: Object.assign({ to: target }, shown) };
  if (action === '' || action === '--rename') {
    return { kind: 'relay', text: read(), fields: { to: target, action: action ? 'rename' : 'send', asked: saidAt } };
  }
  return null;
}

/* The supervisor requests `command` writes with steward-relay.py, as relayRequest() gives them. */
function relayRequests(command) {
  return scriptRuns(command, 'steward-relay.py').map((r) => relayRequest(r.args, r.stdin)).filter(Boolean);
}

/* The engines whose conversations run these scripts from a shell tool, and so make their requests with `via` 'command'. */
const COMMAND_ENGINES = Object.freeze(['claude', 'antigravity']);
const asksByCommand = (engine) => COMMAND_ENGINES.includes(engine);

/*
 * The shell command that call `name` with `input` of a conversation of `engine` runs, or null when the call runs none:
 * Claude Code's Bash tool with `command`, and agy's run_command with CommandLine. A call that reaches the page through
 * ACP may be named after its kind, bash, and carry the command as `command`.
 */
function shellCommand(engine, name, input) {
  const i = input && typeof input === 'object' ? input : {};
  if (engine === 'claude') return name === 'Bash' && typeof i.command === 'string' ? i.command : null;
  if (engine !== 'antigravity' || (name !== 'run_command' && name !== 'bash')) return null;
  if (typeof i.CommandLine === 'string') return i.CommandLine;
  return typeof i.command === 'string' ? i.command : null;
}

module.exports = { lineWords, scriptRuns, messageSends, relayRequest, relayRequests, asksByCommand, shellCommand, COMMAND_ENGINES };
