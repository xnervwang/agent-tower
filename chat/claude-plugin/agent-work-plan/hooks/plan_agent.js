// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/plan_agent.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Claude Code's side of the work plan hooks: its plugin data directory, how a transcript line is read, and what it
 * calls things. plan_common.js requires this module, which needs nothing from the plugin but claude_data.js (and
 * pycompat.js). The few functions that use plan_common.js require it when they are called, since plan_common.js
 * requires this module as it loads.
 *
 * The values these functions are handed come from JSON, and they treat them as Python treats the same values: a
 * value's truth (an empty list or dict is false), its str(), and the errors Python raises on the wrong kind of value
 * (AttributeError for .get on what is not a dict, TypeError, KeyError) with Python's messages. A transcript line is
 * parsed as json.loads parses it, which tells a whole number written 5 from one written 5.0 and takes NaN and Infinity.
 * Folders are put together as Python's os.path does (posixpath, or ntpath on Windows), without the clean-up Node's
 * path.join does.
 */
const fs = require('fs');
const os = require('os');
const nodePath = require('path');

const claude_data = require('./claude_data');
const { PyFloat, json_dumps, match, shlex_quote } = require('./pycompat');

/* Python's view of JSON values. */

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof PyFloat);

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'string') return 'str';
  if (Array.isArray(v)) return 'list';
  return 'dict';
}

/* bool(v): None, False, a zero, '' and an empty list or dict are false; NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return Boolean(v);
}

function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* o.get(key, fallback), raising Python's AttributeError when `o` is not a dict. */
function get(o, key, fallback = null) {
  if (!isDict(o)) throw pyError('AttributeError', `'${typeName(o)}' object has no attribute 'get'`);
  return hasOwn(o, key) && o[key] !== undefined ? o[key] : fallback;
}

/* `needle in hay` for a str `needle`: a substring of a str, an item of a list, a key of a dict. */
function contains(hay, needle) {
  if (typeof hay === 'string') {
    if (typeof needle !== 'string') throw new TypeError(`'in <string>' requires string as left operand, not ${typeName(needle)}`);
    return hay.includes(needle);
  }
  if (Array.isArray(hay)) return hay.some((x) => x === needle);
  if (isDict(hay)) return hasOwn(hay, needle);
  throw new TypeError(`argument of type '${typeName(hay)}' is not iterable`);
}

/* a + b for str `a`. */
function concat(a, b) {
  if (typeof b !== 'string') throw new TypeError(`can only concatenate str (not "${typeName(b)}") to str`);
  return a + b;
}

/* The items `for x in v` goes through: a list's items, a str's characters, a dict's keys. */
function items(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return Array.from(v);
  if (v instanceof Set) return [...v];
  if (isDict(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}

/* repr() of float `n`: the shortest form that reads back as `n`, in exponent form below 1e-4 and from 1e16. */
function floatStr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0';
  const abs = Math.abs(n);
  if (abs >= 1e16 || abs < 1e-4) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const s = String(n);
  return s.includes('.') ? s : `${s}.0`;
}

/* Characters str.isprintable() refuses: Unicode's Other and Separator categories, the ASCII space excepted. */
const UNPRINTABLE = /[\p{C}\p{Z}]/u;
const hex = (c, width) => c.toString(16).padStart(width, '0');

/* repr() of str `s`: in single quotes unless it holds one and no double quote, with the escapes Python writes. */
function strRepr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += `\\x${hex(c, 2)}`;
    else if (c < 0x7f || !UNPRINTABLE.test(ch)) out += ch;
    else if (c <= 0xff) out += `\\x${hex(c, 2)}`;
    else if (c <= 0xffff) out += `\\u${hex(c, 4)}`;
    else out += `\\U${hex(c, 8)}`;
  }
  return out + quote;
}

/* repr(v). A whole number past 2**53 has already lost digits on its way into JavaScript. */
function repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return Number.isInteger(v) ? (Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString()) : floatStr(v);
  if (v instanceof PyFloat) return floatStr(v.value);
  if (typeof v === 'string') return strRepr(v);
  if (Array.isArray(v)) return `[${v.map(repr).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${strRepr(k)}: ${repr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str(v). */
const str = (v) => (typeof v === 'string' ? v : repr(v));
/* str(v or ""). */
const strOr = (v) => (truthy(v) ? str(v) : '');

/* What str.strip() takes off: the characters str.isspace() accepts, which include \x1c-\x1f and \x85 and leave out
   \ufeff. */
function isSpace(c) {
  return (c >= 0x09 && c <= 0x0d) || (c >= 0x1c && c <= 0x20) || c === 0x85 || c === 0xa0 || c === 0x1680
    || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000;
}

/* s.strip(), or s.lstrip() with { right: false }. */
function strip(s, { right = true } = {}) {
  let i = 0;
  let j = s.length;
  while (i < j && isSpace(s.charCodeAt(i))) i += 1;
  while (right && j > i && isSpace(s.charCodeAt(j - 1))) j -= 1;
  return s.slice(i, j);
}

/* json.loads: the document `s` holds, or a Refused for one Python's decoder refuses (its JSONDecodeError, a
   ValueError). A number with a fraction or an exponent, and NaN, Infinity and -Infinity, come back as PyFloat, a whole
   number written without either as a number. */
class Refused extends Error {}

const WS = /[ \t\n\r]*/y;
const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const PLAIN = /[^"\\\x00-\x1f]*/y;
const HEX4 = /^[0-9A-Fa-f]{4}$/;
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const CONSTANTS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => new PyFloat(NaN)],
  ['Infinity', () => new PyFloat(Infinity)], ['-Infinity', () => new PyFloat(-Infinity)]];

function loads(s) {
  if (typeof s !== 'string') throw new TypeError(`the JSON object must be str, bytes or bytearray, not ${typeName(s)}`);
  if (s.startsWith('\ufeff')) throw new Refused('Unexpected UTF-8 BOM (decode using utf-8-sig)');
  let i = 0;
  const skip = () => { WS.lastIndex = i; WS.exec(s); i = WS.lastIndex; };
  const refuse = (what) => { throw new Refused(what); };
  const string = () => {
    i += 1;
    let out = '';
    for (;;) {
      PLAIN.lastIndex = i;
      PLAIN.exec(s);
      out += s.slice(i, PLAIN.lastIndex);
      i = PLAIN.lastIndex;
      const ch = s[i];
      if (ch === '"') { i += 1; return out; }
      if (ch !== '\\') refuse(ch === undefined ? 'Unterminated string' : 'Invalid control character');
      const e = s[i + 1];
      if (e === 'u') {
        const h = s.slice(i + 2, i + 6);
        if (!HEX4.test(h)) refuse('Invalid \\uXXXX escape');
        out += String.fromCharCode(parseInt(h, 16));
        i += 6;
      } else if (e !== undefined && hasOwn(ESCAPES, e)) {
        out += ESCAPES[e];
        i += 2;
      } else refuse('Invalid \\escape');
    }
  };
  const value = () => {
    const ch = s[i];
    if (ch === '"') return string();
    if (ch === '{') {
      i += 1;
      skip();
      const o = {};
      if (s[i] === '}') { i += 1; return o; }
      for (;;) {
        if (s[i] !== '"') refuse('Expecting property name enclosed in double quotes');
        const k = string();
        skip();
        if (s[i] !== ':') refuse("Expecting ':' delimiter");
        i += 1;
        skip();
        const v = value();
        if (k === '__proto__') Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
        else o[k] = v;
        skip();
        if (s[i] === '}') { i += 1; return o; }
        if (s[i] !== ',') refuse("Expecting ',' delimiter");
        i += 1;
        skip();
      }
    }
    if (ch === '[') {
      i += 1;
      skip();
      const a = [];
      if (s[i] === ']') { i += 1; return a; }
      for (;;) {
        a.push(value());
        skip();
        if (s[i] === ']') { i += 1; return a; }
        if (s[i] !== ',') refuse("Expecting ',' delimiter");
        i += 1;
        skip();
      }
    }
    for (const [word, make] of CONSTANTS) if (s.startsWith(word, i)) { i += word.length; return make(); }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(s);
    if (!m) refuse('Expecting value');
    i = NUMBER.lastIndex;
    if (m[1] === undefined && m[2] === undefined) {
      const n = Number(m[0]);
      return n === 0 ? 0 : n;
    }
    return new PyFloat(Number(m[0]));
  };
  skip();
  const got = value();
  skip();
  if (i !== s.length) refuse('Extra data');
  return got;
}

/* os.path, as posixpath or, on Windows, ntpath has it. */

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. Indexed by code point, as
   Python indexes a str. */
function splitdrive(p) {
  const c = [...p];
  if (c.length >= 2) {
    const n = c.map((x) => (x === '/' ? '\\' : x));
    if (n[0] === '\\' && n[1] === '\\' && n[2] !== '\\') {
      const at = n.indexOf('\\', 2);
      if (at === -1) return ['', p];
      let end = n.indexOf('\\', at + 1);
      if (end === at + 1) return ['', p];
      if (end === -1) end = c.length;
      return [c.slice(0, end).join(''), c.slice(end).join('')];
    }
    if (n[1] === ':') return [c.slice(0, 2).join(''), c.slice(2).join('')];
  }
  return ['', p];
}

/* os.path.join(a, ...parts) for strings. */
function join(a, ...parts) {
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

/* os.path.split(p): [head, tail]. posixpath keeps a head made only of slashes as it is; ntpath does the same. */
function split(p) {
  const [drive, rest] = WINDOWS ? splitdrive(p) : ['', p];
  let i = rest.length;
  while (i && !SEPS.includes(rest[i - 1])) i -= 1;
  const head = rest.slice(0, i);
  let trimmed = head;
  while (trimmed && SEPS.includes(trimmed[trimmed.length - 1])) trimmed = trimmed.slice(0, -1);
  return [drive + (trimmed || head), rest.slice(i)];
}
const dirname = (p) => split(p)[0];
const basename = (p) => split(p)[1];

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

/* What plugin-host.json beside this file says: the extension that installed the plugin. Agent Tower ships the file
   with its copy of the plugin. {} when it is missing or does not parse: read as Python reads it, so a file that is not
   UTF-8, or starts with a byte order mark, does not parse. */
function host() {
  let got;
  try {
    const bytes = fs.readFileSync(nodePath.join(__dirname, 'plugin-host.json'));
    got = loads(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
  } catch (_) {
    return {};
  }
  return isDict(got) ? got : {};
}

const HOST = host();

/* Only letters, digits, dots, hyphens and underscores, as Python's [\w.-] reads them; Python's $ also matches before a
   final newline, so a name may end with one. */
const NAME_SHAPE = /^[\p{L}\p{N}_.-]+\n?$/u;

/* The name plugin-host.json gives for `key`, else `fallback`. */
function named(key, fallback) {
  const value = get(HOST, key);
  return typeof value === 'string' && match(NAME_SHAPE, value) ? value : fallback;
}

const AGENT = 'Claude Code';
/* Where the user switches the plan off: <prefix>.workPlan, the prefix plugin-host.json names, else Agent Tower's. */
const SETTING_PREFIX = named('settingPrefix', 'agentTower.chat');
/* The id its VS Code extension registers its conversations under in Agent Tower (messaging.js names the sender with it). */
const SOURCE_ID = 'claude-code';

/* The platform gives every plugin a data directory named <plugin>-<marketplace>, and hooks.json passes ours in as
   ${CLAUDE_PLUGIN_DATA}. This is that same name spelled out, for the case where the expansion did not happen: the one
   plugin-host.json names, else Agent Tower's. */
const DATA_ENV = Object.freeze(['CLAUDE_PLUGIN_DATA']);
const FALLBACK = join(claude_data.config_dir(), 'plugins', 'data', named('dataFolder', claude_data.NAME));

const EXTRA_DEFAULTS = {
  /* True while the extension's token mode is Interface features, which tells Claude Code not to load the plugin. A
     claude program that loaded it before goes on running its hooks until it is started again, so the notes with no
     setting of their own read this to add nothing (steward, and run-event for the note on a message from another
     conversation), as the other hooks do through the settings the mode turns off. */
  unloaded: false,
};

/* The shape of a session id: a UUID, in hex with hyphens. plan_common reads plans by this pattern, so it must not
   match any other file in the data directory. */
const SESSION_ID = '[0-9A-Fa-f][0-9A-Fa-f-]{7,}';
/* The hooks' self-tests name their conversations with ids made from this one. */
const EXAMPLE_SESSION_ID = '5e000000-0000-0000-0000-000000000000';

/* The field of a hook's input that names the turn: one id from a prompt until the next. */
const TURN_FIELD = 'prompt_id';

/* The variable Claude Code puts in a shell command's environment naming the conversation that runs it (retitle). */
const SELF_ENV = 'CLAUDE_CODE_SESSION_ID';
const NO_GROUPING = 'the project part there is the starting directory with every character other than a letter or digit '
  + 'replaced, and that substitution cannot be reversed';

/* A transcript line as json.loads reads it, or null when it does not parse. */
function parsed(line) {
  try {
    return loads(line);
  } catch (e) {
    if (e instanceof Refused) return null;
    throw e;
  }
}

/* The text of an assistant message on a transcript line, or null when the line is not one. The file holds only the
   main thread: a sub-agent's transcript is its own, under <session>/subagents/. */
function reply_text(line) {
  if (!contains(line, '"assistant"')) return null;
  const row = parsed(line);
  if (!isDict(row) || get(row, 'type') !== 'assistant') return null;
  const message = get(row, 'message');
  const content = get(truthy(message) ? message : {}, 'content');
  if (!Array.isArray(content)) return null;
  return content.filter((p) => isDict(p) && get(p, 'type') === 'text').map((p) => str(get(p, 'text', ''))).join('');
}

const USAGE_KEYS = Object.freeze(['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']);

/* Input tokens, cache reads and writes included, of the assistant call on a transcript line, or null if the line has
   no usage. Only whole numbers count, true and false among them as 1 and 0, as Python's isinstance(v, int) has it. */
function usage_of(line) {
  if (!contains(line, '"usage"')) return null;
  const row = parsed(line);
  if (!isDict(row) || get(row, 'type') !== 'assistant') return null;
  const message = get(row, 'message');
  const usage = isDict(message) ? get(message, 'usage') : null;
  if (!isDict(usage)) return null;
  let total = 0;
  for (const k of USAGE_KEYS) {
    const v = get(usage, k);
    if (typeof v === 'number' || typeof v === 'boolean') total += Number(v);
  }
  return total;
}

/* Claude Code's transcript does not record the context window; refresh-work-plan works it out from the model. */
function window_of(line) {
  return null;
}

/* The injected block and the reminders tell the model to change rows with the row command (plan-row), giving its full
   path. */
const WAITING_ON_WORD = '--waiting-on';
const QUESTION_WORD = '--question';
const AWAITS_WORD = '--awaits';
const AWAITS_TITLE_WORD = '--awaits-title';
const SESSION_HINT = 'If an agent you started with claude --bg or claude -p --resume is working on it, set the row to doing.';
const READ_HINT = 'Read it with a tool';

/* The injected block's lines on how to change a row of the plan at `path`; `command` is the row command for it. On
   Windows, where the row command starts the Node Agent Tower recorded for this machine (windows_row()), its line for
   Bash is given, and a sentence gives the one for PowerShell. */
function row_help(path, command, quoted) {
  const node = recorded_node();
  if (node) {
    command = bash_line([node.program, require('./plan_common').ROW_TOOL, path], node.electron);
    return [`To change a row: ${command} set <row> <state> [--note TEXT] [--waiting-on WHO] [--question TEXT] [--awaits KEY|ROW]. `
      + `To add one: ${command} add <state> TITLE [--under <row>] [--waiting-on WHO] [--question TEXT] [--awaits KEY|ROW]. Both `
      + 'read the clock themselves. That command line is for Bash. In PowerShell, start it with '
      + `${powershell_line([node.program, require('./plan_common').ROW_TOOL, path], node.electron)} instead, followed by the same set or add and its arguments.`];
  }
  return [`To change a row: ${str(command)} set <row> <state> [--note TEXT] [--waiting-on WHO] [--question TEXT] [--awaits KEY|ROW]. `
    + `To add one: ${str(command)} add <state> TITLE [--under <row>] [--waiting-on WHO] [--question TEXT] [--awaits KEY|ROW]. Both `
    + `read the clock themselves.${truthy(quoted) ? ' In PowerShell, put & and a space in front of either command line.' : ''}`];
}

/* The few words on changing a row that the injected block gives on a turn when it leaves row_help out. */
function row_gist(path, command) {
  return `${str(command)} set <row> <state>, or add <state> TITLE`;
}

/* A transcript line holding an assistant reply, for the hooks' self-tests. */
function fixture_reply(text) {
  return json_dumps({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
}

/* A transcript line holding a turn made of a tool call alone, for the hooks' self-tests. */
function fixture_tool_call() {
  return json_dumps({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: {} }] } });
}

/* A call to one of CHANGING_TOOLS always counts as a change; a call to SHELL_TOOLS counts when its command does
   (changes). */
const CHANGING_TOOLS = Object.freeze(['Write', 'Edit', 'NotebookEdit']);
const SHELL_TOOLS = Object.freeze(['Bash', 'PowerShell']);

/* The user's time zone (tell-time-zone). Claude Code itself never tells the model the reader's zone. */
const TOLD_BY = 'claude';

function agent_told(tail, zone) {
  return false;
}

/* A transcript line recording a model call that sent `tokens`, for the hooks' self-tests. */
function fixture_usage(tokens) {
  return json_dumps({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: tokens } } });
}

function fixture_agent_told(zone) {
  return '';
}

function fixture_compacted() {
  return '';
}

/* Reading a turn back from the transcript, and speaking at its end (nudge-work-plan). */
/* Strings a line has to hold to be parsed at all: a tool call, or a user row. */
const MAYBE_CALL = Object.freeze(['"tool_use"']);
const MAYBE_USER = Object.freeze(['"user"']);
const NOTE_WORD = '--note';
const AFTER_OFFER = '';
/* The skill the one offer of a plan names for what a row holds and what the states mean. */
const MAINTAIN_SKILL = 'agent-work-plan:maintain';
/* Context a Stop hook adds keeps the turn going: the model answers it before the turn ends, and the Stop after that
   answer carries stop_hook_active. */
const STOP_REENTERS = true;

/* The [name, input] of each tool call on a parsed transcript row: the tool_use blocks of an assistant message. */
function tool_calls(row) {
  let content = null;
  if (get(row, 'type') === 'assistant') {
    const message = get(row, 'message');
    content = get(truthy(message) ? message : {}, 'content');
  }
  if (!Array.isArray(content)) return [];
  return content.filter((block) => isDict(block) && get(block, 'type') === 'tool_use').map((block) => {
    const name = get(block, 'name');
    return [truthy(name) ? name : '', get(block, 'input')];
  });
}

/*
 * True for a user row that is a real message, not a tool result or a row the client wrote.
 *
 * All of these are recorded as `user`. Rows the client writes are marked isMeta (skill text, scheduled wake-ups,
 * image-resize notes) or isCompactSummary (compaction summaries), and an interruption is a line of its own that starts
 * "[Request interrupted". Counted as the user, a skill loaded at the end of a turn would move the turn's start past all
 * its work, and a worker addressed once would look addressed three times after two compactions.
 */
function spoke(row) {
  if (get(row, 'type') !== 'user' || truthy(get(row, 'isMeta')) || truthy(get(row, 'isCompactSummary'))) return false;
  const message = get(row, 'message');
  let content = isDict(message) ? get(message, 'content') : null;
  if (Array.isArray(content)) {
    const texts = content.filter((b) => isDict(b) && get(b, 'type') === 'text').map((b) => str(get(b, 'text', '')));
    if (!texts.length) return false;
    content = texts.join('');
  }
  return typeof content === 'string' && !strip(content, { right: false }).startsWith('[Request interrupted');
}

function stop_output(payload, text) {
  return { hookSpecificOutput: { hookEventName: get(payload, 'hook_event_name', 'Stop'), additionalContext: text } };
}

function offer_how(path) {
  return `start one at ${str(path)} now`;
}

/* plan_common.row_command(plan), with plan_common required at the call: it requires this module as it loads. */
function row_command(plan) {
  return require('./plan_common').row_command(plan);
}

/*
 * The Node that Agent Tower's launcher would start on this machine, on Windows, as the launcher finds it:
 * AGENT_TOWER_NODE when it names a file that is there, else the record src/node-launcher.js writes beside the launcher,
 * nodes/win32-<COMPUTERNAME in lower case> (two lines: the program, then "electron" for VS Code's own program, which runs
 * as Node only with ELECTRON_RUN_AS_NODE=1, or "node"), when the program it names is there. { program, electron }, or
 * null elsewhere and when there is none.
 */
function recorded_node() {
  if (!WINDOWS) return null;
  const set = process.env.AGENT_TOWER_NODE;
  if (set && fs.existsSync(set)) return { program: set, electron: false };
  const launcher = require('./plan_common').launcher()[0];
  const name = `win32-${String(process.env.COMPUTERNAME || os.hostname() || '').toLowerCase()}`.replace(/:/g, '-').replace(/[^A-Za-z0-9._-]/g, '_');
  let lines;
  try { lines = fs.readFileSync(nodePath.join(nodePath.dirname(launcher), 'nodes', name), 'utf8').split(/\r?\n/); } catch (_) { return null; }
  const program = lines[0] || '';
  if (!program || !fs.existsSync(program)) return null;
  return { program, electron: lines[1] === 'electron' };
}

/* `words` as a command line for Bash (Git Bash on Windows, the shell of Claude Code's Bash tool there): each word quoted
   as shlex.quote() does, with ELECTRON_RUN_AS_NODE=1 for that one command in front when `electron`. */
const bash_line = (words, electron) => `${electron ? 'ELECTRON_RUN_AS_NODE=1 ' : ''}${words.map(shlex_quote).join(' ')}`;

/* The characters PowerShell takes as a single quote; inside single quotes each is written twice. */
const POWERSHELL_SINGLE = /(['\u2018\u2019\u201a\u201b])/g;

/* `words` as a command line for PowerShell (the shell of Claude Code's PowerShell tool): each word in single quotes,
   with & in front, without which PowerShell reads a quoted first word as a string, and ELECTRON_RUN_AS_NODE set first
   when `electron`, which PowerShell cannot set for one command alone. */
const powershell_line = (words, electron) => `${electron ? "$env:ELECTRON_RUN_AS_NODE='1'; " : ''}& ${words.map((w) => `'${w.replace(POWERSHELL_SINGLE, '$1$1')}'`).join(' ')}`;

/*
 * The row command for the plan at `plan` on Windows, which plan_common.row_command() gives in place of its own: the
 * Node of recorded_node() and the row tool, as a line for Bash, or null to leave plan_common's. The launcher is a batch
 * file, so the words after it would go through cmd.exe, which puts the value of a variable in place of %NAME% and reads
 * ", &, | and ^ in the text the model adds to the line; started directly, the program gets the words as the shell gives
 * them. row_help() gives the line for PowerShell as well.
 */
function windows_row(plan) {
  const node = recorded_node();
  return node ? bash_line([node.program, require('./plan_common').ROW_TOOL, plan], node.electron) : null;
}

function settle_how(path) {
  return `To change a row: ${str(row_command(path))} set <row> <state> [--note TEXT] [--waiting-on WHO] [--question TEXT].`;
}

function ask_how(path) {
  return `${str(row_command(path))} set <row> <state> --waiting-on user --question TEXT, or \`add\` for a new row.`;
}

/* The sentence that says how to write each of `parts`, which holds "summary", "status" or both. */
function brief_how(path, parts) {
  const command = str(row_command(path));
  const forms = { summary: `${command} summary TEXT`, status: `${command} status --doing TEXT --progress TEXT --next TEXT` };
  const each = items(parts);
  const what = each.map((p) => concat('the ', p)).join(' and ');
  const how = each.map((p) => {
    if (!hasOwn(forms, p)) throw pyError('KeyError', repr(p));
    return forms[p];
  }).join(' and ');
  return `Write ${what} with ${how}.`;
}

/* The Stop hook (nudge-work-plan) asks about the brief only after a turn in which a row of the plan changed state.
   After any other turn the brief stays as it was until a row moves, and nothing is spent on rewriting it. */
const BRIEF_AFTER_MOVES = true;

/* The sentence that ends the injected block while the brief is on. It asks for the status during the turn, so that the
   call goes out with the turn's other tool calls; asked for by the Stop hook instead, the status costs two more model
   calls. */
function status_ahead(path, whole) {
  if (!truthy(whole)) return 'If you move a row during this turn, write the status before your final reply.';
  return 'If you move a row to another state during this turn, write the status before your final reply, and send '
    + `it with your last other tool call if there is one. The command is ${str(row_command(path))} status --doing TEXT --progress TEXT `
    + '--next TEXT.';
}

/* The reminder when a turn starts working with nothing `doing` (remind-work-plan). */
const REMIND_EVENT = 'PostToolBatch';

/* The [name, input] of each call a PostToolBatch event reports. */
function event_calls(payload) {
  const calls = get(payload, 'tool_calls');
  return Array.isArray(calls) ? calls.filter((c) => isDict(c)).map((c) => [get(c, 'tool_name'), get(c, 'tool_input')]) : [];
}

/* A call that names the plan file is the plan being kept. */
function keeps_plan(tool, given, plan_name) {
  return contains(json_dumps(given, { ensure_ascii: false }), plan_name);
}

function remind_how(path) {
  const command = str(row_command(path));
  return '- or, if this is new work the user asked for or something they asked you to look into, add it as `doing`:\n'
    + `  ${command} set <row> doing\n  ${command} add doing TITLE [--under <row>]\n`;
}

/* Where a conversation is shown, and the folder it keeps its own files in (tell-reply-images). */
/* What Claude Code sets CLAUDE_CODE_ENTRYPOINT to, in its own environment and so in its hooks', when the conversation
   runs in the VS Code panel. The terminal and `claude -p` set other values, and nothing there draws a reply's images. */
const PANEL_ENTRYPOINT = 'claude-vscode';
/* A chat page that starts the program itself (Agent Tower's Claude Code engine) cannot set the panel's entry point,
   which also tells Claude Code what kind of run it is; it names the conversation it shows here instead. Only that
   conversation counts: a `claude -p` the conversation runs from its Bash tool inherits the variable but has a session
   of its own. */
const PANEL_SESSION_VAR = 'AGENT_WORK_PLAN_PANEL_SESSION';
/* in_panel() can give a conversation a different answer later: one resumed in a terminal is no longer in the panel. */
const PANEL_FIXED = false;

/* Whether the conversation runs in Claude Code's VS Code panel, or in a chat page that shows it. */
function in_panel(payload) {
  if (process.env.CLAUDE_CODE_ENTRYPOINT === PANEL_ENTRYPOINT) return true;
  const shown = strip(process.env[PANEL_SESSION_VAR] === undefined ? '' : process.env[PANEL_SESSION_VAR]);
  return shown !== '' && shown === strip(strOr(get(payload, 'session_id')));
}

/* A session id as scratch_dir() takes it. It is matched after strip(), so Python's $ before a final newline never
   comes into it. */
const SCRATCH_SESSION = /^[0-9A-Fa-f][0-9A-Fa-f-]{7,}$/;

/* The conversation's own folder: ~/.claude/scratch/<project folder name>/<session id>/, the project folder name being
   the one its transcript sits in under projects/. null without a session id. */
function scratch_dir(payload) {
  const session = strip(strOr(get(payload, 'session_id')));
  if (!match(SCRATCH_SESSION, session)) return null;
  const transcript = strOr(get(payload, 'transcript_path'));
  let project = transcript ? basename(dirname(transcript)) : '';
  if (!project) project = strOr(get(payload, 'cwd')).replace(/[^A-Za-z0-9]/gu, '-') || '-';
  const base = process.env.CLAUDE_CONFIG_DIR || join(home(), '.claude');
  return join(base, 'scratch', project, session);
}

/* How scratch_dir() ends, with forward slashes, for the self-tests' conversation, whose transcript is in
   projects/-work-repo. */
function fixture_scratch_suffix(session_id) {
  return concat('/scratch/-work-repo/', session_id);
}

/* Claude Code's transcript has no record of where it runs; the self-tests set the environment instead. `options` may
   name { cwd } (default '/work/repo'), which changes nothing here. */
function fixture_session_meta(originator, options = {}) {
  return '';
}

/* Skill search (tell-skill-search): how the model runs the search command, and what it does with the skill it picks. */
const SKILL_SEARCH_RUN = 'with the Bash tool';
const SKILL_SEARCH_LOAD = 'load it with the Skill tool';
/* The skill-search skill, as the note names it; the plugin ships it as a skill of its own. */
const SKILL_SEARCH_SKILL = 'agent-work-plan:skill-search';

module.exports = {
  AGENT, SETTING_PREFIX, SOURCE_ID, DATA_ENV, FALLBACK, EXTRA_DEFAULTS, SESSION_ID, EXAMPLE_SESSION_ID, TURN_FIELD, SELF_ENV,
  NO_GROUPING, reply_text, USAGE_KEYS, usage_of, window_of, WAITING_ON_WORD, QUESTION_WORD, AWAITS_WORD, AWAITS_TITLE_WORD,
  SESSION_HINT, READ_HINT, row_help, row_gist, recorded_node, bash_line, powershell_line, windows_row, fixture_reply, fixture_tool_call, CHANGING_TOOLS, SHELL_TOOLS, TOLD_BY,
  agent_told, fixture_usage, fixture_agent_told, fixture_compacted, MAYBE_CALL, MAYBE_USER, NOTE_WORD, AFTER_OFFER,
  MAINTAIN_SKILL, STOP_REENTERS, tool_calls, spoke, stop_output, offer_how, settle_how, ask_how, brief_how,
  BRIEF_AFTER_MOVES, status_ahead, REMIND_EVENT, event_calls, keeps_plan, remind_how, PANEL_ENTRYPOINT, PANEL_SESSION_VAR,
  PANEL_FIXED, in_panel, scratch_dir, fixture_scratch_suffix, fixture_session_meta, SKILL_SEARCH_RUN, SKILL_SEARCH_LOAD,
  SKILL_SEARCH_SKILL,
};
