// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/steward_table.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * The stewards table: stewards.json in Agent Tower's supervisors folder, read with the same rules the extension uses
 * (settle in src/stewards.js, leadOf in src/steward-leads.js), so that a table written by an older build reads the same
 * here. These hooks only read it; every write is a VS Code window's, under the table's lock.
 *
 * Several stewards can manage the same conversation, but a steward is never on a list. An entry's "ticked" is the part
 * of its list ticked by hand rather than added by "all"; it is written only for a steward with "all" on. "title" is the
 * steward's own title, and "newSince", "newSkip" and "newBefore" belong to its "New conversations" switch. "since" gives
 * when the steward started managing each conversation, and "allSince" when "All, including new ones" was turned on.
 * "allSkip" lists the conversations a steward with "all" on does not manage, because the user moved them to another
 * steward (steward-relay.js --transfer); it is written only with "all" on. "byNew" lists the conversations its "New
 * conversations" switch added and that the user has not ticked, unticked or moved since. The steward may move only these
 * to another steward without the user's request (steward-relay.js --transfer --auto).
 *
 * Of the stewards that manage a conversation, one is its lead, the only one that may act on it; the others observe it.
 * Version 4 keeps the leads beside the stewards: "leads" maps a key to { lead, term, at, why, was, pending, tell }, where
 * "term" goes up by one at every change of lead, "pending" is a hand-over under way and "tell" a note the conversation
 * has not been shown yet. "tickets" holds the take-over questions a steward asked: "<steward> <key>" -> { at, term }. A
 * table without "leads", as version 3 writes it, has no lead for any conversation until a window assigns them.
 *
 * A conversation is a key: a Claude Code session id in lower case, or "<source id>:<session id>" for another agent's
 * conversation, whose session id keeps its case (src/steward-keys.js, the same pattern). Version 5 lets a steward be
 * another agent's conversation too: a key of "stewards", the lead, "was", "pending.to" and "tell.from" of a lead entry,
 * and the steward of a ticket may each be either form. A version 4 table, which names only Claude Code stewards, reads as
 * it always did. "paths" gives the plan file of each other agent's conversation, as the panel recorded it when the
 * conversation was ticked; these hooks cannot ask Agent Tower where it is. A table Agent Tower writes has a path for each
 * Claude Code conversation too (plan_path()).
 *
 * A Windows file name cannot hold a colon, so a file kept for a conversation or a steward is named by file_name(key): a
 * bare id as it is, and any other key with its colon made "__". A source id has no underscore, so the first "__" is
 * where the two parts meet; no key is ever read back from a file name.
 *
 * These modules are copied into every agent's plugin (the scripts of every agent call the supervisor functions too), so
 * a Claude Code session id is matched here by a pattern of its own rather than by the agent's plan_agent, and the
 * table is read from the same folder (claude_data_dir(), supervisors_dir()) wherever the caller runs: Agent Tower's
 * supervisors folder.
 *
 * A table is a Table: its own enumerable keys are the stewards' ids, each with its entry, and `leads`, `tickets` and
 * `version` are properties that Object.keys() and json_dumps() leave out, as a Python dict's attributes are not among its
 * items. Look a key up with Object.prototype.hasOwnProperty, since a Table, like any object, inherits names such as
 * "constructor".
 */
const fs = require('fs');
const { match, sleep } = require('./pycompat');
const claude_data = require('./claude_data');
const { LOCK_SUFFIX, listed } = require('./plan_path');
const { alive, here } = require('./proc_alive');
const source_ids = require('./source_ids');
const supervisor_line = require('./supervisor_line');

const STEWARDS_FILE = 'stewards.json';
const WINDOWS_DIR = 'windows';
/* Agent Tower rewrites a window's entry while the window is open (shared/host/window-entries.js). */
const WINDOW_STALE_SECONDS = 120;
const MAX_MANAGED = 100;
const MAX_NAME = 200;
const CLAUDE = 'claude-code';
/* Who takes a supervisor's request, in the words of an answer that says nothing took it: `%s` is the conversation whose
   window takes it when the windows carry requests out. */
const CARRIED_BY = "Agent Tower's background process carries out such requests only while "
  + "agentTower.chat.runInBackground is on and every conversation on this machine belongs to Agent Tower's own "
  + 'chat pages; otherwise a VS Code window that shows %s carries them out, so it has to be open in a VS Code window';
/* In each pattern below, (?=\n?$) is Python's $, which also matches before a newline that ends the text: a key given
   with a newline at its end is taken as Python takes it. */
const KEY = /^([a-z0-9][a-z0-9-]{0,63}):([A-Za-z0-9][A-Za-z0-9_-]{0,199})(?=\n?$)/;
/* OpenCode's conversations carry either of its two ids, "opencode" or the earlier "opencode-plus" (source_ids). */
const OTHER_SOURCES = [...source_ids.OPENCODE_IDS, 'codex', 'antigravity'];
/* Antigravity is not here though builds that wrote version 5 tables did not know it: they keep its keys when they write
   the table, so "all" in a version 5 table covers its conversations. */
const NEW_IN_5 = ['codex'];
const LABELS = {
  ...Object.fromEntries(source_ids.OPENCODE_IDS.map((k) => [k, 'OpenCode'])),
  codex: 'Codex',
  antigravity: 'Antigravity',
  [CLAUDE]: 'Claude Code',
};
/* The other agents whose session ids have a Claude Code session id's shape, so that one given bare may name theirs. */
const SAME_SHAPE = ['codex', 'antigravity'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\n?$)/;
/* A Claude Code session id as Claude Code's plan_agent.SESSION_ID matches it. */
const CLAUDE_ID = /^[0-9A-Fa-f][0-9A-Fa-f-]{7,}(?=\n?$)/;
/* OpenCode's own session ids start with "ses_", so one given alone names an OpenCode conversation. */
const OPENCODE_SESSION = /^ses_[A-Za-z0-9]{8,195}(?=\n?$)/;
const WHY = ['first', 'opened', 'new', 'migrated', 'takeover', 'panel', 'dead', 'dropped', 'archived', 'none', 'handover'];
const TELL_KINDS = ['handover', 'intro', 'farewell'];
const MAX_TELL = 4000;
const TICKET_SECONDS = 30 * 60;

/* ── Python's view of values, files and paths ── */

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* Whether `v` is what Python reads as a dict: an object that is not a list (a Table is one). */
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/* `key in d` for dict `d`, whose keys are strings: an own key only, never an inherited name. */
const has = (d, key) => isDict(d) && typeof key === 'string' && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key, dflt). */
const get = (d, key, dflt = null) => (has(d, key) ? d[key] : dflt);

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false; NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return Boolean(v);
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);
/* `x in container`: a list's items, a dict's keys or a str's substrings. */
function contains(container, x) {
  if (Array.isArray(container)) return container.includes(x);
  if (typeof container === 'string') return typeof x === 'string' && container.includes(x);
  return has(container, x);
}
/* list(v): a copy of a list, a dict's keys, a str's characters. */
function pylist(v) {
  if (Array.isArray(v)) return v.slice();
  if (typeof v === 'string') return [...v];
  return isDict(v) ? Object.keys(v) : [];
}
/* s[:n], counted in code points as Python counts a str. */
const head = (s, n) => (s.length <= n ? s : [...s].slice(0, n).join(''));
/* int(n) of a number: toward zero. */
const int = (n) => Math.trunc(n);
/* Python's order of two str: by code point, where JavaScript's < compares UTF-16 units. */
function cmpStr(a, b) {
  if (a === b) return 0;
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    const p = x[i].codePointAt(0);
    const q = y[i].codePointAt(0);
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length < y.length ? -1 : x.length > y.length ? 1 : 0;
}

/* For each object or list load_json() read, the keys whose number was written as a float (1.0, 1e3): Python reads them
   as floats, which a JavaScript number cannot tell from an integer. */
const FLOATS = new WeakMap();
const floatAt = (holder, key) => {
  const keys = holder !== null && typeof holder === 'object' ? FLOATS.get(holder) : undefined;
  return Boolean(keys) && keys.has(key);
};

/* json.loads(text): JSON as Python reads it, which takes NaN, Infinity and -Infinity for numbers. Each number written as
   a float is noted in FLOATS. A text Python cannot read throws SyntaxError. */
function load_json(text) {
  const tag = `NaN ${Math.random()}`;
  const nan = `\u0000${tag}`;
  let src = text;
  if (/NaN|Infinity/.test(text)) {
    /* Python's words for the numbers JSON has no words for, outside strings, become JSON that reads back as the same
       numbers; the spaces keep them from running into what is next to them, which Python does not take either. */
    let out = '';
    let last = 0;
    let i = 0;
    while (i < text.length) {
      if (text[i] === '"') {
        i += 1;
        while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
        i += 1;
        continue;
      }
      const word = text.startsWith('NaN', i) ? 'NaN' : text.startsWith('Infinity', i) ? 'Infinity' : text.startsWith('-Infinity', i) ? '-Infinity' : '';
      if (!word) {
        i += 1;
        continue;
      }
      out += text.slice(last, i) + (word === 'NaN' ? ` "\\u0000${tag}" ` : word === 'Infinity' ? ' 1e999 ' : ' -1e999 ');
      i += word.length;
      last = i;
    }
    src = out + text.slice(last);
  }
  return JSON.parse(src, function revive(key, value, context) {
    if (key === nan) throw new SyntaxError('Expecting property name enclosed in double quotes');
    if (value === nan) return NaN;
    if (typeof value === 'number' && context && typeof context.source === 'string' && /[.eE]/.test(context.source)) {
      let keys = FLOATS.get(this);
      if (!keys) FLOATS.set(this, (keys = new Set()));
      keys.add(key);
    }
    return value;
  });
}

const DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
/* open(file, encoding="utf-8").read(): bytes that are not UTF-8 fail, and a byte order mark stays, as it does for
   Python, whose json then refuses it. */
const read_text = (file) => DECODER.decode(fs.readFileSync(file));
/* Whether `e` is what Python's OSError or ValueError would have been for a read of a file as JSON. */
const readFailed = (e) => Boolean(e) && (typeof e.syscall === 'string' || e instanceof SyntaxError
  || e.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' || e.code === 'ERR_INVALID_ARG_VALUE');
/* Whether `e` is what Python's OSError would have been. */
const isOSError = (e) => Boolean(e) && typeof e.syscall === 'string';

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  return typeof v === 'object' ? 'dict' : typeof v;
}

/* `a - b` for float `a`: a bool counts as 0 or 1, and anything but a number raises the TypeError Python raised. */
function minus(a, b) {
  if (typeof b === 'number') return a - b;
  if (typeof b === 'boolean') return a - Number(b);
  throw new TypeError(`unsupported operand type(s) for -: 'float' and '${typeName(b)}'`);
}

/* Characters repr() writes as an escape (str.isprintable() is false for them), the space aside. */
const UNPRINTED = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;
/* repr() of str `s`. */
function reprString(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch !== ' ' && UNPRINTED.test(ch)) {
      const [mark, width] = c < 0x100 ? ['x', 2] : c < 0x10000 ? ['u', 4] : ['U', 8];
      out += `\\${mark}${c.toString(16).padStart(width, '0')}`;
    } else out += ch;
  }
  return out + quote;
}
/* repr() of float `n`. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e16 || abs < 1e-4)) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const s = Object.is(n, -0) ? '-0' : String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
}
/* repr() of a value read from JSON; `float` when it is a number Python read as a float. */
function pyRepr(v, float = false) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return float || !Number.isInteger(v) ? floatRepr(v) : BigInt(v).toString();
  if (typeof v === 'string') return reprString(v);
  if (Array.isArray(v)) return `[${v.map((x, i) => pyRepr(x, floatAt(v, String(i)))).join(', ')}]`;
  return `{${Object.keys(v).map((k) => `${reprString(k)}: ${pyRepr(v[k], floatAt(v, k))}`).join(', ')}}`;
}
/* str(v) of a value read from JSON. */
const pyStr = (v, float = false) => (typeof v === 'string' ? v : pyRepr(v, float));

/* os.fspath(v) for a string: `v` itself, or the TypeError Python raised for anything else. */
function fspath(v) {
  if (typeof v === 'string') return v;
  throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(v)}`);
}
/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share, indexed by code point. */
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
/* os.path.join(a, ...parts), which unlike path.join leaves "..", "." and doubled separators as they are. */
function join(a, ...parts) {
  const first = fspath(a);
  if (!WINDOWS) {
    let out = first;
    for (const b of parts) {
      if (b.startsWith('/')) out = b;
      else if (!out || out.endsWith('/')) out += b;
      else out += `/${b}`;
    }
    return out;
  }
  let [drive, rest] = splitdrive(first);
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
/* os.path.isabs(s). */
function isabs(s) {
  if (!WINDOWS) return s.startsWith('/');
  if (s.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(s)[1];
  return rest.length > 0 && SEPS.includes(rest[0]);
}
/* os.path.basename(p): what follows the last separator, '' when the path ends in one (path.basename drops it). */
function basename(p) {
  const rest = WINDOWS ? splitdrive(p)[1] : p;
  let i = rest.length;
  while (i && !SEPS.includes(rest[i - 1])) i -= 1;
  return rest.slice(i);
}
/* os.path.exists(p). */
function exists(p) {
  try {
    fs.statSync(p);
    return true;
  } catch (_) {
    return false;
  }
}
/* os.path.isdir(p). */
function isdir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch (_) {
    return false;
  }
}
/* time.monotonic(). */
const monotonic = () => Number(process.hrtime.bigint()) / 1e9;

/* ── The table ── */

/* The folder of stewards.json and the relay folder: Agent Tower's supervisors folder (claude_data.supervisors()). */
function claude_data_dir() {
  return claude_data.supervisors();
}

/* `data` given as itself or as { data } (a keyword argument). */
const dataArg = (data) => (isDict(data) && Object.getPrototypeOf(data) === Object.prototype ? get(data, 'data') : data);

/* claude_data.supervisors(data): the folder of the table, given `data`, the plugin data folder a Claude Code script was
   given. */
function supervisors_dir(data = null) {
  return claude_data.supervisors(dataArg(data));
}

/* claude_data.claude_plans(data): the folder of Claude Code's plans. */
function claude_plans(data = null) {
  return claude_data.claude_plans(dataArg(data));
}

/* The plan file of conversation `key`: where the table recorded it, else for a Claude Code conversation its plan in
   `plans`, the folder of Claude Code's plans; "" for another agent's conversation the table has no path for. Agent
   Tower records the path of every conversation it puts on a list. */
function plan_path(table, key, plans) {
  const k = managed_id(key);
  if (!k) return '';
  let found = '';
  for (const t of Object.values(or(table, {}))) {
    if (truthy(get(get(t, 'paths', {}), k))) {
      found = t.paths[k];
      break;
    }
  }
  if (truthy(found) || is_other(k)) return found;
  return join(plans, `${k}.json`);
}

/* [source id, session id] of a key, or null. */
function parse(key) {
  if (typeof key !== 'string') return null;
  if (match(CLAUDE_ID, key)) return [CLAUDE, key.toLowerCase()];
  if (match(OPENCODE_SESSION, key)) return [source_ids.canonical_source(source_ids.OPENCODE), key];
  const m = match(KEY, key);
  return m ? [source_ids.canonical_source(m[1]), m[2]] : null;
}

function is_other(key) {
  const p = parse(key);
  return Boolean(p) && p[0] !== CLAUDE;
}

function allowed(key) {
  const p = parse(key);
  return Boolean(p) && OTHER_SOURCES.includes(p[0]);
}

/* The other agents whose supervisors ask with steward-relay.js from a shell tool, as Claude Code's do, and have no
   supervise_* tools (src/supervisors/keys.js SCRIPT_SOURCES). */
const SCRIPT_SOURCES = ['antigravity'];

/* Whether supervisor `key` asks with the supervise_* tools: another agent's, other than those of SCRIPT_SOURCES
   (src/supervisors/keys.js usesTools). */
function uses_tools(key) {
  const p = parse(key);
  return Boolean(p) && p[0] !== CLAUDE && !SCRIPT_SOURCES.includes(p[0]);
}

function managed_id(x) {
  const p = parse(x);
  if (!p) return '';
  if (p[0] === CLAUDE) return match(CLAUDE_ID, p[1]) ? p[1].toLowerCase() : '';
  return `${p[0]}:${p[1]}`;
}

/* [key, why] for the conversation a supervisor named with `given`: managed_id(given), except that a bare id of a Claude
   Code session id's shape that the table knows for `steward` only as a conversation of one agent of SAME_SHAPE
   (codex:<id> or antigravity:<id> on its list, or among the titles or plan paths kept for it) gives that key, since
   Codex's thread ids and Antigravity's session ids have the same shape. When the table knows the id more than one way,
   `key` is "" and `why` says how to name each of the other agents' ones; otherwise `why` is "". */
function key_for(table, steward, given) {
  const key = managed_id(given);
  if (!key || is_other(key) || given.includes(':')) return [key, ''];
  const t = or(get(or(table, {}), _k(steward)), {});
  const known = (k) => contains(get(t, 'manages', []), k) || contains(or(get(t, 'names'), {}), k) || contains(or(get(t, 'paths'), {}), k);
  const others = SAME_SHAPE.map((source) => `${source}:${key}`).filter(known);
  if (!others.length) return [key, ''];
  const ways = [...(known(key) ? ['a Claude Code conversation'] : []), ...others];
  if (ways.length === 1) return [others[0], ''];
  const said = ways.length === 2 ? `both as ${ways[0]} and as ${ways[1]}` : `as ${ways.slice(0, -1).join(', as ')} and as ${ways[ways.length - 1]}`;
  return ['', `${given} is on your list ${said}; name ${others.map((k) => `the ${label_of(k)} one ${k}`).join(' and ')}`];
}

function file_name(key) {
  const k = managed_id(key);
  return k ? k.split(':').join('__') : '';
}

/* The path of the file kept for `key`: in `directory`, named by file_name() and `suffix`. A file named with the other of
   OpenCode's ids (source_ids.file_names()), written before OpenCode moved to the id in use or by an older build, is
   renamed to the path above on the first lookup, unless a file is already there. If the rename fails, the file's
   present path is given. */
function kept_path(directory, key, suffix) {
  const name = file_name(key);
  const file = join(directory, name + suffix);
  for (const other of source_ids.file_names(name).slice(1)) {
    const was = join(directory, other + suffix);
    if (!exists(file) && exists(was)) {
      try {
        fs.renameSync(was, file);
      } catch (e) {
        if (!isOSError(e)) throw e;
        return exists(file) ? file : was;
      }
    }
  }
  return file;
}

function label_of(key) {
  const p = parse(key);
  return p ? (has(LABELS, p[0]) ? LABELS[p[0]] : p[0]) : '';
}

function plan_file_ok(key, file) {
  const p = parse(key);
  return Boolean(p) && typeof file === 'string' && isabs(file) && basename(file) === `${p[1]}.json`;
}

function _ids(value, not_) {
  const out = [];
  for (const given of listed(value)) {
    const x = managed_id(given);
    if (x && x !== not_ && !out.includes(x)) out.push(x);
  }
  return out.slice(0, MAX_MANAGED);
}

/* `d` with each key replaced by `norm(key)` (managed_id by default); keys it maps to nothing are dropped. */
function keyed(d, norm = null) {
  if (isDict(norm) && Object.getPrototypeOf(norm) === Object.prototype) norm = get(norm, 'norm');
  norm = norm || managed_id;
  const out = {};
  if (isDict(d)) {
    for (const k of Object.keys(d)) {
      const n = norm(k);
      if (truthy(n) && (!has(out, n) || k === n)) out[n] = d[k];
    }
  }
  return out;
}

function _when(v) {
  return typeof v === 'number' && !Number.isNaN(v) && Math.abs(v) !== Infinity ? v : 0;
}

/* `v` when it is a number above 0, else 0 (num in src/steward-leads.js). */
function _positive(v) {
  const w = _when(v);
  return w > 0 ? w : 0;
}

/* A steward's key as the table names it: a Claude Code session id (a UUID) in lower case, or another agent's
   "<source id>:<session id>" as it is; "" for anything else. */
function steward_key(v) {
  if (typeof v !== 'string') return '';
  if (match(UUID, v.toLowerCase())) return v.toLowerCase();
  const m = match(KEY, v);
  if (!m) return '';
  if (m[1] === CLAUDE) return match(UUID, m[2].toLowerCase()) ? m[2].toLowerCase() : '';
  return source_ids.canonical_key(v);
}

/* The entries of a parsed file, with `ticked` null when it is not written. */
function entries_of(data) {
  const found = isDict(data) ? get(data, 'stewards') : null;
  const out = {};
  const stewards = keyed(found, (key) => (typeof key === 'string' && match(CLAUDE_ID, key) ? key.toLowerCase() : steward_key(key)));
  for (const sid of Object.keys(stewards)) {
    const v = stewards[sid];
    if (!isDict(v)) continue;
    const manages = _ids(get(v, 'manages'), sid);
    const given = keyed(get(v, 'names'));
    const names = {};
    for (const m of manages) if (typeof get(given, m) === 'string') names[m] = head(given[m], MAX_NAME);
    const files = keyed(get(v, 'paths'));
    const paths = {};
    for (const m of manages) if (plan_file_ok(m, get(files, m))) paths[m] = files[m];
    const since = _when(get(v, 'newSince')) > 0 ? get(v, 'newSince') : 0;
    const began = keyed(get(v, 'since'));
    const from = {};
    for (const m of manages) if (truthy(_positive(get(began, m)))) from[m] = _positive(get(began, m));
    const all = get(v, 'all') === true;
    out[sid] = {
      manages,
      ticked: Array.isArray(get(v, 'ticked')) ? _ids(get(v, 'ticked'), sid) : null,
      names,
      paths,
      since: from,
      allSince: _positive(get(v, 'allSince')),
      at: _when(get(v, 'at')),
      all,
      allSkip: all ? _ids(get(v, 'allSkip'), sid) : [],
      title: typeof get(v, 'title') === 'string' ? head(v.title, MAX_NAME) : '',
      newSince: since,
      newSkip: truthy(since) ? _ids(get(v, 'newSkip'), sid) : [],
      newBefore: truthy(since) ? _ids(get(v, 'newBefore'), sid) : [],
      byNew: _ids(get(v, 'byNew'), sid).filter((m) => manages.includes(m)),
    };
  }
  return out;
}

/* The "leads" of a parsed file, each entry checked by the rules of leadsOf in src/steward-leads.js. */
function leads_of(data) {
  const found = isDict(data) ? get(data, 'leads') : null;
  const out = {};
  const leads = keyed(found);
  for (const key of Object.keys(leads)) {
    const v = leads[key];
    if (!isDict(v)) continue;
    const e = {
      lead: steward_key(get(v, 'lead')),
      term: int(_positive(get(v, 'term'))),
      at: _positive(get(v, 'at')),
      why: WHY.includes(get(v, 'why')) ? get(v, 'why') : 'first',
      was: steward_key(get(v, 'was')),
    };
    const p = get(v, 'pending');
    if (isDict(p) && steward_key(get(p, 'to'))) {
      e.pending = { to: steward_key(p.to), at: _positive(get(p, 'at')), by: get(p, 'by') === 'panel' ? 'panel' : 'consent' };
    }
    const t = get(v, 'tell');
    if (isDict(t) && TELL_KINDS.includes(get(t, 'kind')) && typeof get(t, 'text') === 'string') {
      e.tell = { kind: t.kind, from: steward_key(get(t, 'from')), text: head(t.text, MAX_TELL), at: _positive(get(t, 'at')) };
    }
    out[key] = e;
  }
  return out;
}

/* "<steward> <key>" -> {at, term} for each take-over question in a parsed file. */
function tickets_of(data) {
  const found = isDict(data) ? get(data, 'tickets') : null;
  const out = {};
  const norm = (k) => {
    const parts = String(k).split(' ');
    const s = steward_key(parts[0]);
    const key = parts.length > 1 ? managed_id(parts[1]) : '';
    return s && key ? `${s} ${key}` : '';
  };
  const tickets = keyed(found, norm);
  for (const k of Object.keys(tickets)) {
    const v = tickets[k];
    if (isDict(v)) out[k] = { at: _positive(get(v, 'at')), term: int(_positive(get(v, 'term'))) };
  }
  return out;
}

/* Sets `name` of `obj` as a property that Object.keys() and JSON leave out. */
function hidden(obj, name, value) {
  Object.defineProperty(obj, name, { value, writable: true, configurable: true, enumerable: false });
}

/* The settled stewards, steward id -> entry, and the file's leads, tickets and version. */
class Table {
  constructor(stewards = null, leads = null, tickets = null, version = 0) {
    Object.assign(this, or(stewards, {}));
    hidden(this, 'leads', or(leads, {}));
    hidden(this, 'tickets', or(tickets, {}));
    hidden(this, 'version', version);
  }
}

/* `key` as the table holds it when it names an OpenCode conversation with either id; any other key as given, since
   callers pass keys from managed_id() or steward_key(). */
function _k(key) {
  return source_ids.canonical_key(key);
}

/* Steward `sid`'s "byNew" list (see the top of this file). */
function by_new(table, sid) {
  const e = truthy(table) ? get(table, _k(sid)) : null;
  return truthy(e) ? pylist(or(get(e, 'byNew'), [])) : [];
}

function is_steward(e) {
  if (!truthy(e)) return false;
  if (truthy(get(e, 'manages'))) return true;
  if (truthy(get(e, 'all'))) return e.all;
  return get(e, 'newSince') > 0;
}

/* `{c: d[c] for c in keys if c in d}`. */
function pick(d, keys) {
  const out = {};
  for (const c of keys) if (has(d, c)) out[c] = d[c];
  return out;
}

/* Apply the rules to `entries`, oldest entry first. Each entry keeps the conversations it manages that are not stewards
   yet. An entry that keeps anything, or has a switch on, is a steward, so it is taken off every list it was on. */
function settle(entries) {
  const order = Object.keys(entries).sort((a, b) => {
    const x = entries[a].at;
    const y = entries[b].at;
    return x === y ? cmpStr(a, b) : x < y ? -1 : 1;
  });
  const out = {};

  const drop = (h, c) => {
    const t = out[h];
    t.manages = t.manages.filter((x) => x !== c);
    t.ticked = t.ticked.filter((x) => x !== c);
    if (has(t.names, c)) delete t.names[c];
    if (has(t.paths, c)) delete t.paths[c];
    const since = get(t, 'since', {});
    if (has(since, c)) delete since[c];
    t.byNew = get(t, 'byNew', []).filter((x) => x !== c);
    if (!is_steward(t)) delete out[h];
  };

  for (const sid of order) {
    const e = entries[sid];
    const mine = new Set(truthy(e.all) ? or(e.ticked, []) : e.manages);
    const kept = e.manages.filter((c) => c !== sid && !has(out, c));
    const since = or(get(e, 'newSince'), 0);
    const t = {
      manages: kept,
      ticked: kept.filter((c) => mine.has(c)),
      names: pick(e.names, kept),
      paths: pick(get(e, 'paths', {}), kept),
      since: pick(get(e, 'since', {}), kept),
      allSince: or(get(e, 'allSince'), 0),
      at: e.at,
      all: e.all,
      allSkip: truthy(e.all) ? or(get(e, 'allSkip'), []).filter((c) => !kept.includes(c)) : [],
      title: or(get(e, 'title'), ''),
      newSince: since,
      newSkip: truthy(since) ? pylist(or(get(e, 'newSkip'), [])) : [],
      newBefore: truthy(since) ? pylist(or(get(e, 'newBefore'), [])) : [],
      byNew: or(get(e, 'byNew'), []).filter((c) => kept.includes(c)),
    };
    if (!is_steward(t)) continue;
    for (const h of Object.keys(out)) {
      if (out[h].manages.includes(sid)) drop(h, sid);
    }
    out[sid] = t;
  }
  return out;
}

/* How long a read waits for a window that is writing stewards.json. */
const READ_WAIT_SECONDS = 0.2;

/* Parse `file` as JSON; null when it is missing or does not parse. On Windows a read can fail, or find no file at all, at
   the moment a window renames the new file over the old one, and the window holds the lock directory <file>.lock all
   through it (src/supervisors/lock.js in Agent Tower); so a read that fails is tried again while the lock is there, for
   up to READ_WAIT_SECONDS, and once more after it goes. */
function read_whole(file) {
  const until = monotonic() + READ_WAIT_SECONDS;
  let free = 0;
  for (;;) {
    try {
      return load_json(read_text(file));
    } catch (e) {
      if (!readFailed(e)) throw e;
    }
    if (isdir(file + LOCK_SUFFIX)) {
      free = 0;
      if (monotonic() >= until) return null;
      sleep(0.002);
    } else {
      free += 1;
      if (free > 1) return null;
    }
  }
}

/* The settled table, a Table: steward id -> {manages, ticked, names, paths, since, at, all, ...}, with the leads and
   tickets beside it; empty when there is no readable file. */
function read(directory) {
  const data = read_whole(join(directory, STEWARDS_FILE));
  if (data === null) return new Table();
  const version = isDict(data) ? get(data, 'version') : 0;
  const whole = typeof version === 'number' && Number.isInteger(version) && !floatAt(data, 'version');
  return new Table(settle(entries_of(data)), leads_of(data), tickets_of(data), whole ? version : 0);
}

/* Whether `steward` manages `sid`: `sid` is on its list, or `steward` has "all" on and `sid` is neither a steward nor one
   it was moved away from. */
function manages(table, steward, sid) {
  steward = _k(steward);
  sid = _k(sid);
  const t = get(table, steward);
  if (!truthy(t)) return false;
  if (contains(t.manages, sid)) return true;
  /* A table older than version 5 comes from a build that knew no Codex conversations, so its "all" leaves them out. */
  const p = parse(sid);
  if (p && NEW_IN_5.includes(p[0]) && (table instanceof Table ? table.version : 5) < 5) return false;
  if (!truthy(t.all)) return t.all;
  return sid !== steward && !has(table, sid) && !contains(get(t, 'allSkip', []), sid);
}

/* The stewards that manage `sid`, in table order (stewardsOf in src/stewards.js). */
function stewards_of(table, sid) {
  sid = _k(sid);
  if (typeof sid !== 'string' || !sid || has(table, sid)) return [];
  if (is_other(sid) && !allowed(sid)) return [];
  return Object.keys(table).filter((s) => manages(table, s, sid));
}

/* The open windows' entries, as Agent Tower writes them: name, folders and the conversations shown. An entry is open
   while it was rewritten in the last WINDOW_STALE_SECONDS and, when it is this machine's, its process runs: an entry
   with the pid domain of another machine sharing this home folder (its "domain") names a pid that cannot be checked
   here, so its time alone decides. */
function open_windows(directory) {
  const out = [];
  const folder = join(directory, WINDOWS_DIR);
  let names;
  try {
    names = fs.readdirSync(folder).sort(cmpStr);
  } catch (e) {
    if (isOSError(e)) return out;
    throw e;
  }
  const now = Date.now();
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    let w;
    try {
      w = load_json(read_text(join(folder, name)));
    } catch (e) {
      if (readFailed(e)) continue;
      throw e;
    }
    /* A pid read as a float is no int, so alive() takes it for no process, as Python's does. */
    if (!isDict(w) || !(minus(now, get(w, 'at', 0)) < WINDOW_STALE_SECONDS * 1000)
      || (here(get(w, 'domain')) && !(!floatAt(w, 'pid') && alive(get(w, 'pid'))))) continue;
    out.push(w);
  }
  return out;
}

/* True when a window in `found` shows `sid`. */
function shown(found, sid) {
  return found.some((w) => {
    const sessions = listed(get(w, 'sessions'));
    return sessions.map((s, i) => pyStr(s, floatAt(sessions, String(i))).toLowerCase()).includes(pyStr(sid).toLowerCase());
  });
}

/* Whether `key` is on the list of `steward`. A steward with "all" on has every conversation a window shows on its list,
   so unlike manages() this has no shortcut for it: src/steward-leads.js decides leads by the lists alone. */
function on_list(table, steward, key) {
  const t = get(table, _k(steward));
  return truthy(t) && contains(t.manages, _k(key));
}

/* The table's entry for `key` under "leads", or null. */
function lead_entry(table, key) {
  return get(table instanceof Table ? table.leads : {}, _k(key));
}

/* The lead of `key`, or "": the steward its entry names, if that steward has `key` on its list and `key` is not a steward
   itself (leadOf in src/steward-leads.js). A window assigns a lead where this gives "". */
function lead_of(table, key) {
  key = _k(key);
  const e = lead_entry(table, key);
  if (!truthy(e) || !truthy(e.lead) || has(table, key)) return '';
  return on_list(table, e.lead, key) ? e.lead : '';
}

/* "lead" or "observer" for a steward with `key` on its list, else "". */
function role_of(table, steward, key) {
  if (!on_list(table, steward, key)) return '';
  return lead_of(table, key) === _k(steward) ? 'lead' : 'observer';
}

/* The lead term of `key`: 0 while it has no entry under "leads". */
function term_of(table, key) {
  const e = lead_entry(table, key);
  return truthy(e) ? e.term : 0;
}

/* The title the table records for conversation `key`, from any steward's list, or "". */
function title_of(table, key) {
  key = _k(key);
  for (const t of Object.values(table)) {
    if (truthy(get(t.names, key))) return t.names[key];
  }
  return '';
}

/* [steward key, title] named by the first line of `text`, the line Agent Tower puts on a steward's message
   (supervisor_line), or null. */
function sender_of(text) {
  const got = supervisor_line.sender_of(text);
  return truthy(got) ? [got.key, got.title] : null;
}

/* How the hooks name steward `sid`: its title in quotes and its session id. */
function name_of(table, sid) {
  sid = _k(sid);
  const title = or(get(or(get(table, sid), {}), 'title'), '');
  return truthy(title) && title !== sid ? `"${pyStr(title)}" (${pyStr(sid)})` : sid;
}

module.exports = {
  STEWARDS_FILE, WINDOWS_DIR, WINDOW_STALE_SECONDS, MAX_MANAGED, MAX_NAME, CLAUDE, CARRIED_BY, KEY, OTHER_SOURCES, NEW_IN_5,
  LABELS, SAME_SHAPE, UUID, CLAUDE_ID, OPENCODE_SESSION, WHY, TELL_KINDS, MAX_TELL, TICKET_SECONDS, SCRIPT_SOURCES,
  READ_WAIT_SECONDS,
  claude_data_dir, supervisors_dir, claude_plans, plan_path, parse, is_other, allowed, uses_tools, managed_id, key_for,
  file_name, kept_path, label_of, plan_file_ok, _ids, keyed, _when, _positive, steward_key, entries_of, leads_of,
  tickets_of, Table, _k, by_new, is_steward, settle, read_whole, read, manages, stewards_of, open_windows, shown, on_list,
  lead_entry, lead_of, role_of, term_of, title_of, sender_of, name_of,
};
