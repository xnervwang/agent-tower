// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/codex/plan_agent.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Codex's side of the work plan hooks in the plugin Agent Tower installs into Codex: its plugin data directory, how a
 * rollout line is read, its MCP server, and what it calls things. plan_common requires this module, which requires
 * nothing from the plugin but pycompat. It is this plugin's own, not a copy from shared/hooks; plan_agent.py is its
 * Python form, and the two give the same names and the same answers (test/py-js/cases/codex-plan_agent-*.json).
 *
 * Each function takes its parameters in order, or by name in an options object given last; a last argument is that
 * object when it is a plain object with at least one key and every key is a parameter name. A call that fits none of
 * the parameters raises the TypeError Python raised for it, and a value Python could not use the way the function
 * does raises what Python raised.
 *
 * Folders are put together as Python's os.path does (posixpath, or ntpath on Windows), without the clean-up Node's
 * path.join does, and ~ is the home folder os.path.expanduser finds. A rollout line is read as json.loads reads it,
 * keeping whether a number was written as a float, since Python tells 5 from 5.0 where JavaScript does not.
 */
const fs = require('fs');
const os = require('os');
const { json_dumps, py_float } = require('./pycompat');

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* What Python raised for these, under Python's names. */
class PyError extends Error {
  constructor(name, message) {
    super(message);
    this.name = name;
  }
}
const typeError = (m) => new PyError('TypeError', m);
const keyError = (m) => new PyError('KeyError', m);
const valueError = (m) => new PyError('ValueError', m);

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'object') return 'dict';
  return typeof v;
}

/* Whether Python takes `v` as true: an empty list or dict is false, as are None, False, 0 and ''. */
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : Boolean(v));

/* d.get(key, fallback) for a dict `d`; anything else raises what Python raised for it. */
function get(d, key, fallback = null) {
  if (!isDict(d)) throw new PyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return Object.prototype.hasOwnProperty.call(d, key) ? d[key] : fallback;
}

/* `needle in haystack` for a str `haystack`. */
function within(needle, haystack) {
  if (typeof haystack !== 'string') {
    if (Array.isArray(haystack)) return haystack.includes(needle);
    if (isDict(haystack)) return Object.prototype.hasOwnProperty.call(haystack, needle);
    throw typeError(`argument of type '${typeName(haystack)}' is not iterable`);
  }
  if (typeof needle !== 'string') throw typeError(`'in <string>' requires string as left operand, not ${typeName(needle)}`);
  return haystack.includes(needle);
}

/*
 * json.loads(text) of a str: the value, with the numbers written as floats (with a fraction or an exponent) noted for
 * the object or list that holds them, so that isinstance(v, int) and str(v) can answer as Python does, and the digits
 * of each integer too large for a double, which Python keeps whole. Raises ValueError where Python's raised it.
 */
const FLOATS = new WeakMap();
const DIGITS = new WeakMap();
function loads(text) {
  if (typeof text !== 'string') throw typeError(`the JSON object must be str, bytes or bytearray, not ${typeName(text)}`);
  try {
    return JSON.parse(text, function note(key, value, context) {
      if (typeof value === 'number' && context && typeof context.source === 'string') {
        if (/[.eE]/.test(context.source)) {
          let keys = FLOATS.get(this);
          if (!keys) FLOATS.set(this, (keys = new Set()));
          keys.add(key);
        } else if (!Number.isSafeInteger(value)) {
          let digits = DIGITS.get(this);
          if (!digits) DIGITS.set(this, (digits = new Map()));
          digits.set(key, context.source);
        }
      }
      return value;
    });
  } catch (e) {
    throw valueError(String((e && e.message) || e));
  }
}
const heldAsFloat = (holder, key) => !!holder && typeof holder === 'object' && !!FLOATS.get(holder) && FLOATS.get(holder).has(String(key));
/* isinstance(holder[key], int) and not isinstance(it, bool), for a value json.loads gave. */
const has = (d, key) => Object.prototype.hasOwnProperty.call(d, key);
const isInt = (holder, key) => {
  const v = holder[key];
  return typeof v === 'number' && Number.isInteger(v) && !heldAsFloat(holder, key);
};

/* Python's repr of a float. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  return json_dumps(py_float(n));
}

/* The characters str's repr writes as escapes, past ASCII: those Python does not print. */
const UNPRINTABLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;
/* repr(s) for a str. */
function strRepr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, '0')}`;
    else if (c < 0x7f || !UNPRINTABLE.test(ch)) out += ch;
    else if (c <= 0xff) out += `\\x${c.toString(16).padStart(2, '0')}`;
    else if (c <= 0xffff) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += `\\U${c.toString(16).padStart(8, '0')}`;
  }
  return out + quote;
}

/* repr(v) of a value json.loads gave, `holder[key]` when it is held in an object or list (for its floats). */
function repr(v, holder, key) {
  if (typeof v === 'string') return strRepr(v);
  if (Array.isArray(v)) return `[${v.map((x, i) => repr(x, v, i)).join(', ')}]`;
  if (isDict(v)) return `{${Object.keys(v).map((k) => `${strRepr(k)}: ${repr(v[k], v, k)}`).join(', ')}}`;
  return str(v, holder, key);
}

/* str(v) of a value json.loads gave, `holder[key]` when it is held in an object or list. */
function str(v, holder, key) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') {
    if (!Number.isInteger(v) || heldAsFloat(holder, key)) return floatRepr(v);
    const digits = holder && typeof holder === 'object' && DIGITS.get(holder);
    return BigInt(digits && digits.has(String(key)) ? digits.get(String(key)) : v).toString();
  }
  return repr(v, holder, key);
}

/* `value or fallback`, as str(): holder[key] when it is true, else ''. */
const strOr = (holder, key) => (truthy(holder[key]) ? str(holder[key], holder, key) : '');

/* Python's str.strip() with no argument: the characters str.isspace() calls space. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
function strip(s) {
  const c = [...s];
  let a = 0;
  let b = c.length;
  while (a < b && SPACE.includes(c[a])) a += 1;
  while (b > a && SPACE.includes(c[b - 1])) b -= 1;
  return c.slice(a, b).join('');
}

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. */
function splitdrive(p) {
  const c = [...p];
  if (c.length >= 2) {
    const n = c.map((x) => (x === '/' ? '\\' : x));
    if (n[0] === '\\' && n[1] === '\\' && n[2] !== '\\') {
      const i = n.indexOf('\\', 2);
      if (i === -1) return ['', p];
      let j = n.indexOf('\\', i + 1);
      if (j === i + 1) return ['', p];
      if (j === -1) j = c.length;
      return [c.slice(0, j).join(''), c.slice(j).join('')];
    }
    if (n[1] === ':') return [c.slice(0, 2).join(''), c.slice(2).join('')];
  }
  return ['', p];
}

/* os.path.join(a, ...parts) for strings. */
function join(a, ...parts) {
  for (const x of [a, ...parts]) if (typeof x !== 'string') throw typeError(`expected str, bytes or os.PathLike object, not ${typeName(x)}`);
  if (!WINDOWS) {
    let out = a;
    for (const b of parts) {
      if (b.startsWith('/')) out = b;
      else if (!out || out.endsWith('/')) out += b;
      else out += `/${b}`;
    }
    return out;
  }
  let [drive, rest] = splitdrive(a);
  for (const b of parts) {
    const [bDrive, bRest] = splitdrive(b);
    if (bRest && SEPS.includes(bRest[0])) {
      if (bDrive || !drive) drive = bDrive;
      rest = bRest;
      continue;
    }
    if (bDrive && bDrive !== drive) {
      if (bDrive.toLowerCase() !== drive.toLowerCase()) {
        drive = bDrive;
        rest = bRest;
        continue;
      }
      drive = bDrive;
    }
    if (rest && !SEPS.includes(rest[rest.length - 1])) rest += '\\';
    rest += bRest;
  }
  if (rest && !SEPS.includes(rest[0]) && drive && drive.slice(-1) !== ':') return `${drive}\\${rest}`;
  return drive + rest;
}

/* os.path.expanduser('~'). On POSIX: HOME without its trailing slashes ('/' when nothing is left), else the home folder
   of the user's password entry, else '~'. On Windows: USERPROFILE, else HOMEDRIVE joined with HOMEPATH, else '~'. */
function home() {
  const env = process.env;
  if (WINDOWS) {
    if ('USERPROFILE' in env) return env.USERPROFILE;
    if (!('HOMEPATH' in env)) return '~';
    return join('HOMEDRIVE' in env ? env.HOMEDRIVE : '', env.HOMEPATH);
  }
  let userhome;
  if ('HOME' in env) userhome = env.HOME;
  else {
    try { userhome = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return userhome.replace(/\/+$/, '') || '/';
}

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default,
   the others defaulting to `defaults`), bound to the parameters as Python binds them: in order, then by name from a
   last options object. */
function bind(fn, names, required, given, defaults = {}) {
  const args = [...given];
  const last = args[args.length - 1];
  let named = {};
  if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype) {
    const keys = Object.keys(last);
    if (keys.length && keys.every((k) => names.includes(k))) {
      named = last;
      args.pop();
    }
  }
  const out = names.map((_, i) => args[i]);
  for (const [k, v] of Object.entries(named)) {
    const i = names.indexOf(k);
    if (i < args.length) throw typeError(`${fn}() got multiple values for argument '${k}'`);
    out[i] = v;
  }
  if (args.length > names.length) {
    const takes = required === names.length ? `${names.length} positional argument${names.length === 1 ? '' : 's'}`
      : `from ${required} to ${names.length} positional arguments`;
    throw typeError(`${fn}() takes ${takes} but ${args.length} ${args.length === 1 ? 'was' : 'were'} given`);
  }
  const missing = names.slice(0, required).filter((k, i) => i >= args.length && !(k in named));
  if (missing.length) {
    const list = missing.map((k) => `'${k}'`);
    const said = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
    throw typeError(`${fn}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${said}`);
  }
  return out.map((v, i) => (v !== undefined ? v : names[i] in defaults ? defaults[names[i]] : null));
}

/*
 * A pattern Python compiled, as a RegExp whose source reads as Python's pattern: V8 writes a / of the pattern as \/ in
 * `source`, which re keeps as /. The pattern itself is the same; pycompat's match(), fullmatch() and search() build
 * their anchored forms from this source.
 */
function compiled(pattern, flags = '') {
  const re = new RegExp(pattern, flags);
  if (re.source !== pattern) Object.defineProperty(re, 'source', { value: pattern });
  return re;
}

/* shlex.split(s), POSIX rules: words split at space, tab, CR and LF, '...' taken as it is, "..." with \ escaping only
   \ and ", and \ outside quotes escaping the next character. */
function shlexSplit(s) {
  const out = [];
  let token = null;
  let state = ' ';
  let escaped = '';
  for (const c of s) {
    if (state === '\\') {
      if (escaped === '"' && c !== '\\' && c !== '"') token += '\\';
      token += c;
      state = escaped;
    } else if (state === "'") {
      if (c === "'") state = 'a';
      else token += c;
    } else if (state === '"') {
      if (c === '"') state = 'a';
      else if (c === '\\') { escaped = '"'; state = '\\'; } else token += c;
    } else if (' \t\r\n'.includes(c)) {
      if (token !== null) { out.push(token); token = null; }
      state = ' ';
    } else {
      if (token === null) token = '';
      if (c === "'" || c === '"') state = c;
      else if (c === '\\') { escaped = 'a'; state = '\\'; } else { token += c; state = 'a'; }
    }
  }
  if (state === "'" || state === '"') throw valueError('No closing quotation');
  if (state === '\\') throw valueError('No escaped character');
  if (token !== null) out.push(token);
  return out;
}

/* "%s" % v of a value a caller gave. */
const fmt = (v) => str(v);

const AGENT = 'Codex';
const SETTING_PREFIX = 'agentTower.chat';
/* The id its VS Code extension registers its conversations under in Agent Tower (messaging names the sender with it). */
const SOURCE_ID = 'codex';

/* Codex gives every plugin a data directory named <plugin>-<marketplace> under $CODEX_HOME/plugins/data, and puts it in
   the hook's environment as PLUGIN_DATA. This is that same name spelled out, for a caller started outside a hook (the
   MCP server, the row command run by hand). It is also the one directory the VS Code extension reads, so falling back
   to it keeps the two halves looking at one place. */
const PLUGIN_DIR_NAME = 'agent-work-plan-agent-tower';
const DATA_ENV = Object.freeze(['PLUGIN_DATA', 'CLAUDE_PLUGIN_DATA']);

function codex_home(...given) {
  bind('codex_home', [], 0, given);
  const set = process.env.CODEX_HOME;
  return set ? set : join(home(), '.codex');
}

const FALLBACK = join(codex_home(), 'plugins', 'data', PLUGIN_DIR_NAME);

const EXTRA_DEFAULTS = {
  /* The user's model_auto_compact_token_limit from config.toml, which the extension copies here; 0 when none is set.
     Codex compacts at the lower of it and 90% of the full window, so the marks before a compaction are measured against
     the lower one too (refresh-work-plan). */
  compactTokenLimit: 0,
  /* True while the extension's token mode is Interface features, which tells Codex not to load the plugin. Codex goes on
     running the hooks of a conversation that loaded the plugin before, so the notes with no setting of their own read
     this to add nothing (tell-supervisor, and run-event for the note on a message from another conversation), as the
     other hooks do through the settings the mode turns off. */
  unloaded: false,
};

/* The shape of a session id: a UUID, in hex with hyphens. plan_common reads plans by this pattern, so it must not match
   any other file in the data directory. A pattern's text, as Python keeps it. */
const SESSION_ID = '[0-9A-Fa-f][0-9A-Fa-f-]{7,}';
/* The hooks' self-tests name their conversations with ids made from this one. */
const EXAMPLE_SESSION_ID = '5e000000-0000-0000-0000-000000000000';

/* The field of a hook's input that names the turn: one id from a prompt until the turn ends. */
const TURN_FIELD = 'turn_id';

/* Codex names the thread running a shell command in this variable of the command's environment, which retitle reads.
   The model itself renames through the plugin's set_title tool, because a shell command cannot write under CODEX_HOME
   without asking the user. */
const SELF_ENV = 'CODEX_THREAD_ID';
const NO_GROUPING = 'it is grouped by date, not by project';

const WAKEUP_SUFFIX = '.wakeup'; /* the conversation's wake-up (plan-mcp set_wakeup; the extension's src/wakeup.js) */
const WOKE_SUFFIX = '.woke'; /* when the extension last queued that wake-up, and whether it is paused */

/* The model normally changes rows through the MCP server's tools rather than the row command: that command writes under
   CODEX_HOME, which Codex's sandbox does not let a shell command write without an approval. The server's name in
   .mcp.json, and how its tools are named to the model: */
const MCP_SERVER = 'work_plan';
const MCP_TOOLS = `the \`${MCP_SERVER}\` MCP server's \`set_row\` and \`add_row\` tools`;

/* The text of an assistant reply on a rollout line, or null when the line is not one. A rollout is one JSON object per
   line, {timestamp, type, payload}; a sub-agent has a thread, and a rollout, of its own. */
function reply_text(...given) {
  const [line] = bind('reply_text', ['line'], 1, given);
  if (!within('"assistant"', line) && !within('"agent_message"', line)) return null;
  let row;
  try { row = loads(line); } catch (e) { if (e.name === 'ValueError') return null; throw e; }
  const payload = isDict(row) ? get(row, 'payload') : null;
  if (!isDict(payload)) return null;
  if (get(row, 'type') === 'event_msg' && get(payload, 'type') === 'agent_message') return strOr(payload, 'message');
  if (get(row, 'type') === 'response_item' && get(payload, 'type') === 'message' && get(payload, 'role') === 'assistant') {
    const content = get(payload, 'content');
    if (Array.isArray(content)) return content.filter(isDict).map((p) => (has(p, 'text') ? str(p.text, p, 'text') : '')).join('');
  }
  return null;
}

/* The parsed `info` of a token_count event on a rollout line, or null. */
function tokenInfo(line) {
  if (!within('"token_count"', line)) return null;
  let row;
  try { row = loads(line); } catch (e) { if (e.name === 'ValueError') return null; throw e; }
  const payload = isDict(row) ? get(row, 'payload') : null;
  if (!isDict(payload) || get(payload, 'type') !== 'token_count') return null;
  const info = get(payload, 'info');
  return isDict(info) ? info : null;
}

/* The `info` of a token_count event on a rollout line, or null. Codex writes one after every model call: its
   last_token_usage.input_tokens is what that call sent, which is the context in use, and model_context_window is the
   window the model has after Codex's own headroom. */
function token_count(...given) {
  return tokenInfo(bind('token_count', ['line'], 1, given)[0]);
}

/* Input tokens of the model call recorded on a rollout line, or null if the line records none. */
function usage_of(...given) {
  const info = tokenInfo(bind('usage_of', ['line'], 1, given)[0]);
  const last = truthy(info) ? get(info, 'last_token_usage') : null;
  return isDict(last) && has(last, 'input_tokens') && isInt(last, 'input_tokens') ? last.input_tokens : null;
}

/* The context window a token_count event on a rollout line reports, or null. */
function window_of(...given) {
  const info = tokenInfo(bind('window_of', ['line'], 1, given)[0]);
  if (!truthy(info) || !has(info, 'model_context_window')) return null;
  return isInt(info, 'model_context_window') && info.model_context_window > 0 ? info.model_context_window : null;
}

/* The injected block and the reminders tell the model to change rows through the MCP server's tools, whose arguments
   are named this way; the row command is the fallback from a shell. */
const WAITING_ON_WORD = 'waiting_on';
const QUESTION_WORD = 'question';
const AWAITS_WORD = 'awaits';
const AWAITS_TITLE_WORD = 'awaits_title';
/* A sub-agent or a `codex exec` run has a thread of its own. */
const SESSION_HINT = 'If a sub-agent or a codex exec run you started is working on it, set the row to doing.';
const READ_HINT = 'Read it with a tool (cat is enough)';

/* The characters PowerShell takes as a single quote; inside single quotes each is written twice. */
const POWERSHELL_SINGLE = compiled("(['\u2018\u2019\u201a\u201b])");

/* Agent Tower's Node launcher on Windows (its src/node-launcher.js), a batch file. */
const LAUNCHER_CMD = 'run-node.cmd';

/* What str.splitlines() splits a str at. */
const LINE_BREAKS = /\r\n|[\n\r\u000b\u000c\u001c\u001d\u001e\u0085\u2028\u2029]/;

/* [program, electron]: the Node that Agent Tower's launcher at `launcher` would start on this machine, found as the
   launcher finds it: AGENT_TOWER_NODE when it names a file that is there, else the record of this machine beside the
   launcher, nodes/win32-<COMPUTERNAME in lower case> (two lines: the program, then "electron" for VS Code's own program,
   run as Node with ELECTRON_RUN_AS_NODE=1, or "node"), when the program it names is there. null otherwise. */
function recorded_node(...given) {
  const [launcher] = bind('recorded_node', ['launcher'], 1, given);
  const set = process.env.AGENT_TOWER_NODE;
  if (set && fs.existsSync(set)) return [set, false];
  const name = `win32-${(process.env.COMPUTERNAME || os.hostname()).toLowerCase()}`.replace(/:/g, '-').replace(/[^A-Za-z0-9._-]/g, '_');
  if (typeof launcher !== 'string') throw new PyError('AttributeError', `'${typeName(launcher)}' object has no attribute 'rfind'`);
  const cut = Math.max(launcher.lastIndexOf('\\'), launcher.lastIndexOf('/'));
  let lines;
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(join(cut > 0 ? launcher.slice(0, cut) : launcher.slice(0, cut + 1), 'nodes', name)));
    lines = text.split(LINE_BREAKS).filter((l) => l);
  } catch (_) { return null; }
  if (!lines.length || !fs.existsSync(lines[0])) return null;
  return [lines[0], lines.length > 1 && lines[1].toLowerCase() === 'electron'];
}

/* `command`, words quoted for a POSIX shell as plan_common.row_command() gives them, as the line Windows PowerShell and
   PowerShell 7 run: each word in single quotes, with & in front, without which PowerShell reads a quoted first word as
   a string rather than a program. On Windows Codex runs the model's shell commands in PowerShell, and in cmd.exe only
   where it finds no PowerShell.

   A command that starts Agent Tower's launcher starts the Node the launcher would start instead (recorded_node()), when
   there is one: the launcher is a batch file, so the words after it would go through cmd.exe, which puts the value of a
   variable in place of %NAME% and reads ", &, | and ^ in the model's own text. Where that Node is VS Code's program, the
   line sets ELECTRON_RUN_AS_NODE first. */
function powershell_line(...given) {
  const [command] = bind('powershell_line', ['command'], 1, given);
  if (command === null) throw valueError('s argument must not be None');
  if (typeof command !== 'string') throw new PyError('AttributeError', `'${typeName(command)}' object has no attribute 'read'`);
  const single = new RegExp(POWERSHELL_SINGLE.source, 'g');
  const words = shlexSplit(command);
  let prefix = '';
  if (words.length && words[0].split(/[\\/]/).pop().toLowerCase() === LAUNCHER_CMD) {
    const node = recorded_node(words[0]);
    if (node) {
      words[0] = node[0];
      prefix = node[1] ? "$env:ELECTRON_RUN_AS_NODE='1'; " : '';
    }
  }
  return `${prefix}& ${words.map((w) => `'${w.replace(single, '$1$1')}'`).join(' ')}`;
}

/* The injected block's lines on how to change a row of the plan at `path`; `command` is the row command for it and
   `quoted` whether PowerShell needs & in front of it. On Windows the command is given as powershell_line() writes it,
   & included. */
function row_help(...given) {
  let [path, command, quoted] = bind('row_help', ['path', 'command', 'quoted'], 3, given);
  if (WINDOWS) [command, quoted] = [powershell_line(command), false];
  return [`To change a row, use ${MCP_TOOLS} with plan=${fmt(path)}: set_row takes row, state, note, detail, waiting_on, `
    + 'question, awaits and awaits_title; add_row takes state, title, under, note, waiting_on, question, awaits and '
    + 'awaits_title. Both read the clock themselves and need no '
    + `approval. The same changes from a shell are ${fmt(command)} set|add ..., but a shell command cannot write this file `
    + `without an approval in the sandbox.${truthy(quoted) ? ' In PowerShell, put & and a space in front of that command line.' : ''}`,
  "Codex's own update_plan checklist is a different thing: use it for the steps of this turn if you like, and "
    + 'keep this plan for work that outlives the turn.',
  'Send set_row or add_row in the same reply as the tool call it goes with, not in a reply of its own: a reply '
    + 'that holds only a plan call costs a whole model call. If these tools have to be found before use, find '
    + 'set_row, add_row and set_status with one search.'];
}

/* The few words on changing a row that the injected block gives on a turn when it leaves row_help out. */
function row_gist(...given) {
  const [path] = bind('row_gist', ['path', 'command'], 2, given);
  return `set_row or add_row of the \`${MCP_SERVER}\` MCP server, with plan=${fmt(path)}`;
}

/* A rollout line holding an assistant reply, for the hooks' self-tests. */
function fixture_reply(...given) {
  const [text] = bind('fixture_reply', ['text'], 1, given);
  return json_dumps({ timestamp: '2026-01-01T00:00:00Z', type: 'response_item', payload: {
    type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] } });
}

/* A rollout line holding a turn made of a tool call alone, for the hooks' self-tests. */
function fixture_tool_call(...given) {
  bind('fixture_tool_call', [], 0, given);
  return json_dumps({ timestamp: '2026-01-01T00:00:01Z', type: 'response_item', payload: {
    type: 'function_call', name: 'exec_command', arguments: '{}' } });
}

/* A call to one of CHANGING_TOOLS always counts as a change; a call to SHELL_TOOLS counts when its command does
   (changes). apply_patch is Codex's file editor; its matcher aliases are Write and Edit, which a hook may also be
   handed. A hook's input names a shell call Bash, and a rollout names it by the tool that ran it. */
const CHANGING_TOOLS = Object.freeze(['apply_patch', 'Write', 'Edit']);
const SHELL_TOOLS = Object.freeze(['Bash', 'exec_command', 'shell_command', 'shell', 'local_shell']);

/*
 * The user's time zone (tell-time-zone).
 *
 * Codex's own pages already tell the model the user's zone: every turn one of them starts carries a developer message
 * `<codex_apps_client_time_context><timezone>...</timezone> <current_date>...</current_date> ...>`, from the same Intl
 * call the zone here comes from. So nothing is said while that message, naming the same zone, is in the transcript
 * since the last compaction. It is missing from conversations no Codex page started (`codex exec`, the terminal client,
 * sub-agent threads), from a conversation compacted since, and from one that has grown far past it, which are the cases
 * left for the hook. Codex's message names neither this machine's zone nor the time, so when the hook does speak it
 * says more than Codex does.
 */
const TOLD_BY = 'codex';
const CODEX_MARK = 'codex_apps_client_time_context';
const CODEX_ZONE = compiled(`${CODEX_MARK}>\\s*<timezone>([^<\\"\\\\]+)</timezone>`);

/* Whether Codex's own client time message naming `zone` is in the transcript's tail since the last compaction. `tail`
   is plan_common's reader of a transcript's end, whose lines() gives its lines. */
function agent_told(...given) {
  const [tail, zone] = bind('agent_told', ['tail', 'zone'], 2, given);
  if (tail === null) return false;
  if (typeof tail.lines !== 'function') throw new PyError('AttributeError', `'${typeName(tail)}' object has no attribute 'lines'`);
  for (const line of tail.lines()) {
    if (within('"compacted"', line)) {
      let row = null;
      try { row = loads(line); } catch (_) { row = null; }
      if (isDict(row) && get(row, 'type') === 'compacted') return false;
    }
    if (within(CODEX_MARK, line)) {
      const m = CODEX_ZONE.exec(line);
      if (m && m[1] === zone) return true;
    }
  }
  return false;
}

/* A rollout line recording a model call that sent `tokens`, for the hooks' self-tests. */
function fixture_usage(...given) {
  const [tokens] = bind('fixture_usage', ['tokens'], 1, given);
  return json_dumps({ timestamp: '2026-01-01T00:00:00Z', type: 'event_msg', payload: {
    type: 'token_count', info: { last_token_usage: { input_tokens: tokens }, model_context_window: 258400 } } });
}

/* Codex's own client time message, as Codex 0.164's VS Code page has it recorded: a developer message. */
function fixture_agent_told(...given) {
  const [zone] = bind('fixture_agent_told', ['zone'], 1, given);
  return json_dumps({ timestamp: '2026-01-01T00:00:00Z', type: 'response_item', payload: {
    type: 'message', role: 'developer', content: [{ type: 'input_text', text:
      `<${CODEX_MARK}><timezone>${fmt(zone)}</timezone> <current_date>2026-10-18</current_date> Use this client time context `
      + "for user-facing dates, times, and schedules instead of the execution host's timezone and current "
      + `date.</${CODEX_MARK}>` }] } });
}

function fixture_compacted(...given) {
  bind('fixture_compacted', [], 0, given);
  return json_dumps({ timestamp: '2026-01-01T00:00:02Z', type: 'compacted', payload: { message: '' } });
}

/* Reading a turn back from the rollout, and speaking at its end (nudge-work-plan). Strings a line has to hold to be
   parsed at all: a tool call, or the user speaking. */
const MAYBE_CALL = Object.freeze(['"function_call"', '"custom_tool_call"']);
const MAYBE_USER = Object.freeze(['"UserMessage"', '"user_message"']);
const NOTE_WORD = 'note';
const AFTER_OFFER = ' Otherwise finish as you were.';
/* The skill the one offer of a plan names for what a row holds and what the states mean. */
const MAINTAIN_SKILL = 'agent-work-plan:maintain';
/* Codex's Stop hook can only keep the turn going with a reason, so the Stop that follows its own output comes back to
   it. */
const STOP_REENTERS = true;

/* The [name, input] of the tool call recorded on a parsed rollout row, as a list of none or one. */
function tool_calls(...given) {
  const [row] = bind('tool_calls', ['row'], 1, given);
  const payload = get(row, 'type') === 'response_item' ? get(row, 'payload') : null;
  if (!isDict(payload)) return [];
  if (get(payload, 'type') === 'function_call') return [[strOr(payload, 'name'), get(payload, 'arguments')]];
  if (get(payload, 'type') === 'custom_tool_call') return [[strOr(payload, 'name'), get(payload, 'input')]];
  return [];
}

/*
 * True for a row that is the user speaking.
 *
 * Codex records each message the user sent as an item_completed event whose item is a UserMessage. The older
 * user_message event is written only for a thread in its legacy history mode, and the rollouts of Codex 0.159 and
 * 0.164 hold UserMessage items instead. The response_item rows with role "user" are no use here, since Codex also sends
 * its own context to the model that way.
 */
function spoke(...given) {
  const [row] = bind('spoke', ['row'], 1, given);
  const payload = get(row, 'payload');
  if (get(row, 'type') !== 'event_msg' || !isDict(payload)) return false;
  if (get(payload, 'type') === 'item_completed') {
    const item = get(payload, 'item');
    return isDict(item) && get(item, 'type') === 'UserMessage';
  }
  return get(payload, 'type') === 'user_message';
}

/* Codex's Stop hook cannot add context for later; it can only keep the turn going with a reason, which the model reads
   at once. */
function stop_output(...given) {
  const [, text] = bind('stop_output', ['payload', 'text'], 2, given);
  return { decision: 'block', reason: text };
}

function offer_how(...given) {
  const [path] = bind('offer_how', ['path'], 1, given);
  return `start one now with ${MCP_TOOLS}, plan=${fmt(path)}`;
}

function settle_how(...given) {
  const [path] = bind('settle_how', ['path'], 1, given);
  return `Use ${MCP_TOOLS} (plan=${fmt(path)}).`;
}

function ask_how(...given) {
  const [path] = bind('ask_how', ['path'], 1, given);
  return `set_row with waiting_on user and question, or add_row for a new row (${MCP_TOOLS}, plan=${fmt(path)}).`;
}

/* The items of `v` as Python's for loop gives them: a list's, a str's characters, a dict's keys. */
function items(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (isDict(v)) return Object.keys(v);
  throw typeError(`'${typeName(v)}' object is not iterable`);
}

/* The sentence that says how to write each of `parts`, which holds "summary", "status" or both. */
function brief_how(...given) {
  const [path, parts] = bind('brief_how', ['path', 'parts'], 2, given);
  const forms = { summary: 'set_summary with text', status: 'set_status with doing, progress and next' };
  const said = items(parts).map((p) => {
    if (Array.isArray(p) || isDict(p)) throw typeError(`unhashable type: '${typeName(p)}'`);
    if (typeof p !== 'string' || !Object.prototype.hasOwnProperty.call(forms, p)) throw keyError(repr(p));
    return forms[p];
  });
  return `Use the \`${MCP_SERVER}\` MCP server's ${said.join(' and ')} (plan=${fmt(path)}). No approval is needed.`;
}

/* The Stop hook (nudge-work-plan) asks for the status after every turn that did work and did not write it. */
const BRIEF_AFTER_MOVES = false;

/* The sentence that ends the injected block while the brief is on. It asks for set_status during the turn, so that the
   call goes out with the turn's other tool calls; asked for by the Stop hook instead, the status costs two more model
   calls. */
function status_ahead(...given) {
  const [path, whole] = bind('status_ahead', ['path', 'whole'], 2, given);
  if (!truthy(whole)) return 'When this turn does work, call set_status before your final reply, not after it.';
  return `When this turn does work, call set_status (doing, progress and next, plan=${fmt(path)}) before your final reply rather `
    + "than after it, in the same reply as the turn's last other tool call if it has one.";
}

/* The reminder when a turn starts working with nothing `doing` (remind-work-plan). */
const REMIND_EVENT = 'PostToolUse';

/* The one call a PostToolUse event reports, as a list. */
function event_calls(...given) {
  const [payload] = bind('event_calls', ['payload'], 1, given);
  return truthy(get(payload, 'tool_name')) ? [[get(payload, 'tool_name'), get(payload, 'tool_input')]] : [];
}

/* A call that names the plan file, or goes to the plan's own tools, is the plan being kept. */
function keeps_plan(...given) {
  const [tool, givenInput, planName] = bind('keeps_plan', ['tool', 'given', 'plan_name'], 3, given);
  return within(MCP_SERVER, truthy(tool) ? str(tool) : '') || within(planName, json_dumps(givenInput, { ensure_ascii: false }));
}

function remind_how(...given) {
  const [path] = bind('remind_how', ['path'], 1, given);
  return `with ${MCP_TOOLS} (plan=${fmt(path)}): set_row with state doing, or add_row with state doing if this is new work the user `
    + 'asked for or something they asked you to look into. ';
}

/* Where a conversation is shown, and the folder it keeps its own files in (tell-reply-images). The clients that started
   a conversation, as its rollout's first record names it, whose pages draw the images a reply links to: Agent Tower's
   chat page and Codex's own VS Code panel. `codex exec` and the terminal client do not. */
const PANEL_ORIGINATORS = Object.freeze(['agent_tower', 'codex_vscode']);
/* Only the first line of a record is searched, so the s flag gives . what Python's . matches there: any character. */
const META_FIELD = compiled('"(originator|cwd)"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"', 's');
/* Enough of the first record to reach both fields, which Codex writes ahead of the long instructions. */
const META_HEAD = 256 * 1024;
/* in_panel() gives a conversation the same answer every time: it reads the client that started the conversation, which
   never changes. */
const PANEL_FIXED = true;

/* The first `n` bytes of the file at `file`; throws as open() and read() would. */
function head(file, n) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    let got = 0;
    while (got < n) {
      const r = fs.readSync(fd, buf, got, n - got, null);
      if (!r) break;
      got += r;
    }
    return buf.subarray(0, got);
  } finally { fs.closeSync(fd); }
}

/* The originator and cwd of the rollout at `path`, from the start of its first record; {} when it cannot be read. */
function session_meta(...given) {
  const [path] = bind('session_meta', ['path'], 1, given);
  if (typeof path !== 'string') return {};
  let bytes;
  try { bytes = head(path, META_HEAD); } catch (_) { return {}; }
  const end = bytes.indexOf(0x0a);
  /* As bytes.decode('utf-8', 'replace'), which keeps a byte order mark. */
  const first = new TextDecoder('utf-8', { ignoreBOM: true }).decode(end < 0 ? bytes : bytes.subarray(0, end));
  if (!first.includes('"session_meta"')) return {};
  const out = {};
  for (const m of first.matchAll(new RegExp(META_FIELD.source, `${META_FIELD.flags}g`))) {
    if (!(m[1] in out)) {
      try { out[m[1]] = JSON.parse(`"${m[2]}"`); } catch (_) { /* not a JSON string */ }
    }
  }
  return out;
}

/* Whether the conversation was started in a page that draws a reply's images. */
function in_panel(...given) {
  const [payload] = bind('in_panel', ['payload'], 1, given);
  const meta = session_meta(get(payload, 'transcript_path'));
  return PANEL_ORIGINATORS.includes(get(meta, 'originator'));
}

/* The conversation's own folder: $CODEX_HOME/scratch/<its cwd with every character other than a letter or digit
   replaced by "-">/<session id>/, the layout Claude Code's projects folder uses. null without a session id. */
function scratch_dir(...args) {
  const [payload] = bind('scratch_dir', ['payload'], 1, args);
  const sid = get(payload, 'session_id');
  const session = strip(truthy(sid) ? str(sid, payload, 'session_id') : '');
  if (!/^[0-9A-Fa-f][0-9A-Fa-f-]{7,}$/.test(session)) return null;
  const given = get(payload, 'cwd');
  const cwd = (truthy(given) ? str(given, payload, 'cwd') : '') || get(session_meta(get(payload, 'transcript_path')), 'cwd', '');
  return join(codex_home(), 'scratch', cwd.replace(/[^A-Za-z0-9]/gu, '-') || '-', session);
}

/* How scratch_dir() ends, with forward slashes, for the self-tests' conversation, whose cwd is /work/repo. */
function fixture_scratch_suffix(...given) {
  const [sessionId] = bind('fixture_scratch_suffix', ['session_id'], 1, given);
  if (typeof sessionId !== 'string') throw typeError(`can only concatenate str (not "${typeName(sessionId)}") to str`);
  return `/scratch/-work-repo/${sessionId}`;
}

/* The first record of a rollout, for the hooks' self-tests. */
function fixture_session_meta(...given) {
  const [originator, cwd] = bind('fixture_session_meta', ['originator', 'cwd'], 1, given, { cwd: '/work/repo' });
  return json_dumps({ timestamp: '2026-01-01T00:00:00Z', type: 'session_meta', payload: {
    id: EXAMPLE_SESSION_ID, cwd, originator, base_instructions: { text: 'x'.repeat(2000) } } });
}

/* Skill search (tell-skill-search): how the model runs the search command, and what it does with the skill it
   picks. */
const SKILL_SEARCH_RUN = 'in a shell command';
const SKILL_SEARCH_LOAD = 'open its SKILL.md and follow it';
/* The skill-search skill, as the note names it; the plugin ships it as a skill of its own. */
const SKILL_SEARCH_SKILL = 'agent-work-plan:skill-search';

module.exports = {
  AGENT, SETTING_PREFIX, SOURCE_ID, PLUGIN_DIR_NAME, DATA_ENV, codex_home, FALLBACK, EXTRA_DEFAULTS, SESSION_ID,
  EXAMPLE_SESSION_ID, TURN_FIELD, SELF_ENV, NO_GROUPING, WAKEUP_SUFFIX, WOKE_SUFFIX, MCP_SERVER, MCP_TOOLS, reply_text,
  token_count, usage_of, window_of, WAITING_ON_WORD, QUESTION_WORD, AWAITS_WORD, AWAITS_TITLE_WORD, SESSION_HINT,
  READ_HINT, POWERSHELL_SINGLE, LAUNCHER_CMD, recorded_node, powershell_line, row_help, row_gist, fixture_reply, fixture_tool_call, CHANGING_TOOLS,
  SHELL_TOOLS, TOLD_BY, CODEX_MARK, CODEX_ZONE, agent_told, fixture_usage, fixture_agent_told, fixture_compacted,
  MAYBE_CALL, MAYBE_USER, NOTE_WORD, AFTER_OFFER, MAINTAIN_SKILL, STOP_REENTERS, tool_calls, spoke, stop_output,
  offer_how, settle_how, ask_how, brief_how, BRIEF_AFTER_MOVES, status_ahead, REMIND_EVENT, event_calls, keeps_plan,
  remind_how, PANEL_ORIGINATORS, META_FIELD, META_HEAD, PANEL_FIXED, session_meta, in_panel, scratch_dir,
  fixture_scratch_suffix, fixture_session_meta, SKILL_SEARCH_RUN, SKILL_SEARCH_LOAD, SKILL_SEARCH_SKILL,
};
