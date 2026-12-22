// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/record-background.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Record the background work a conversation has in flight when a turn or a subagent ends.
 *
 * From 2.1.326 the Stop and SubagentStop hooks get background_tasks, the work registered in the session that is running
 * or waiting to run (background commands, subagents, monitors, workflows), and session_crons, the timers that will wake
 * it. This keeps both in <session id>.tasks beside the plan, with the time, the claude process's pid and the pid domain
 * it belongs to (proc_alive.pid_domain(); machines sharing a home folder share this file), and removes the file when
 * both are empty. Work that ends wakes the conversation, and that turn's Stop writes the file again, so it stays current
 * while the process runs.
 * A build that does not send the fields leaves no file.
 *
 * It must print nothing and exit 0: a Stop hook that prints a decision, or exits with status 2, keeps the turn from
 * ending and puts its words in front of Claude.
 */
const fs = require('fs');
const nodePath = require('path');

const { SystemExit, json_dumps, run_cli } = require('./pycompat');
const planCommon = require('./plan_common');

const IMPORTED = ['data_dir', 'plan_file', 'read_payload', 'side_file', 'write_quietly'];
/* A name the module does not have fails the require, as a missing name fails a Python import, rather than surfacing as
   a TypeError that main()'s fail-open would swallow. */
for (const name of IMPORTED) {
  if (planCommon[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_common'`);
    e.name = 'ImportError';
    throw e;
  }
}
const { data_dir, plan_file, read_payload, side_file, write_quietly } = planCommon;

const TASKS_SUFFIX = '.tasks';
const MAX_ITEMS = 50;
const MAX_TEXT = 200;
const TASK_KEYS = Object.freeze(['id', 'type', 'status', 'description', 'agent_type', 'name', 'server', 'tool']);
const CRON_KEYS = Object.freeze(['id', 'schedule', 'prompt']);

const WINDOWS = process.platform === 'win32';

/* --- The few Python semantics the code below relies on ------------------------------------------------------------ */

/* Whether `v` is what json.loads gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* Whether dict `d` has `key` of its own (`key in d`). */
const has = (d, key) => Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key): the value at `key`, or null. */
const get = (d, key) => (has(d, key) && d[key] !== undefined ? d[key] : null);
/* d[key] = value, as an own key whatever its name ("__proto__" included). */
const put = (d, key, value) => Object.defineProperty(d, key, { value, writable: true, enumerable: true, configurable: true });

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (isDict(v)) return 'dict';
  return typeof v;
}

/*
 * The arguments `given` to function `fn`, whose parameters `names` are all required, as Python binds them: in order, or
 * by name in an options object given last (a plain object with at least one key, every key one of `names`). A call
 * that fits none of them raises the TypeError Python raised for it.
 */
function bind(fn, names, given) {
  const args = [...given];
  let byName = {};
  const last = args[args.length - 1];
  if (args.length && isDict(last)) {
    const keys = Object.keys(last);
    if (keys.length && keys.every((k) => names.includes(k))) {
      byName = last;
      args.pop();
    }
  }
  if (args.length > names.length) {
    throw new TypeError(`${fn}() takes ${names.length} positional argument${names.length === 1 ? '' : 's'} but ${args.length} were given`);
  }
  const out = [...args];
  for (const k of Object.keys(byName)) {
    const i = names.indexOf(k);
    if (i < args.length) throw new TypeError(`${fn}() got multiple values for argument '${k}'`);
    out[i] = byName[k];
  }
  const missing = names.filter((k, i) => i >= args.length && !has(byName, k));
  if (missing.length) throw new TypeError(`${fn}() missing ${missing.length} required positional argument(s): ${missing.join(', ')}`);
  return out;
}

/* What a for loop walks of `v`: a list's items, a string's characters, a dict's keys; Python's TypeError for anything
   else. */
function iterate(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (isDict(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}

/* d.get(k) for a key of any type. A dict read from JSON has only string keys, so another key that can be hashed finds
   nothing, and a list or a dict raises the TypeError Python raised for it. */
function lookup(d, k) {
  if (typeof k === 'string') return get(d, k);
  if (Array.isArray(k) || isDict(k)) throw new TypeError(`unhashable type: '${typeName(k)}'`);
  return null;
}

class ValueError extends Error {
  constructor(message) { super(message); this.name = 'ValueError'; }
}

/* Whether `e` is what Python raised as ImportError: a module that is not there, or a name it does not have. */
const isImportError = (e) => Boolean(e) && (e.code === 'MODULE_NOT_FOUND' || e.name === 'ImportError');

// The characters str.isdigit() takes as digits besides the decimal ones: those of Numeric_Type=Digit.
const DIGIT_TYPE = '\u00b2\u00b3\u00b9\u1369-\u1371\u19da\u2070\u2074-\u2079\u2080-\u2089\u2460-\u2468\u2474-\u247c\u2488-\u2490'
  + '\u24ea\u24f5-\u24fd\u24ff\u2776-\u277e\u2780-\u2788\u278a-\u2792\u{10a40}-\u{10a43}\u{10e60}-\u{10e68}\u{11052}-\u{1105a}'
  + '\u{1f100}-\u{1f10a}';
const DIGITS = new RegExp(`^[\\p{Nd}${DIGIT_TYPE}]+$`, 'u');
/* s.isdigit(). */
const isdigit = (s) => DIGITS.test(s);

const DECIMAL = /^\p{Nd}$/u;
/* The value of decimal digit `cp`, or -1. Unicode keeps every script's digits in runs of ten from zero. */
function decimalValue(cp) {
  if (!DECIMAL.test(String.fromCodePoint(cp))) return -1;
  let k = 0;
  while (cp - k - 1 >= 0 && DECIMAL.test(String.fromCodePoint(cp - k - 1))) k += 1;
  return k % 10;
}

/* The most digits int() converts: sys.get_int_max_str_digits() as Python sets it by default. */
const INT_MAX_STR_DIGITS = 4300;

/*
 * int(s) for a string isdigit() is true of, as the text json.dumps writes for it: each decimal digit of any script read
 * as its value, leading zeros dropped. A digit that is not decimal (a superscript, a circled digit), and more digits
 * than Python converts, raise the ValueError int() raised. The number stays text because a JavaScript number holds a
 * whole number exactly only up to 2**53, and Python's int has no such limit.
 */
function intText(s) {
  const chars = [...s];
  let out = '';
  for (const ch of chars) {
    const v = decimalValue(ch.codePointAt(0));
    if (v < 0) throw new ValueError(`invalid literal for int() with base 10: '${s}'`);
    out += String(v);
  }
  if (chars.length > INT_MAX_STR_DIGITS) {
    throw new ValueError(`Exceeds the limit (${INT_MAX_STR_DIGITS}) for integer string conversion: value has ${chars.length} digits`);
  }
  return out.replace(/^0+(?=.)/, '');
}

/*
 * os.makedirs(dir, exist_ok=True). Node's recursive mkdir walks up the given text as os.makedirs does, without
 * normalizing it, and raises where os.makedirs raised: on a path that is there but is not a folder (EEXIST), and on a
 * parent that is a file (ENOTDIR).
 */
function makedirs(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/*
 * os.remove(path), with the OSError it raises ignored. On Windows Python's remove refuses a read-only file, where Node
 * clears the attribute and deletes it, so such a file is left there too.
 */
function removeQuietly(path) {
  try {
    if (WINDOWS) {
      const st = fs.lstatSync(path);
      if (!st.isDirectory() && (st.mode & 0o200) === 0) return;
    }
    fs.unlinkSync(path);
  } catch (e) {
    if (!(e && typeof e.errno === 'number')) throw e;
  }
}

/* --- The record ---------------------------------------------------------------------------------------------------- */

/* value[:MAX_TEXT] for a string, counted in code points as Python counts them; '' for anything else. */
function clipValue(value) {
  if (typeof value !== 'string') return '';
  return value.length <= MAX_TEXT ? value : [...value].slice(0, MAX_TEXT).join('');
}

/* The first MAX_ITEMS dicts of list `items`, each as the string fields of `keys` it has, clipped, and `recurring` as
   whether it is true, when the item has one. Anything that is not a list gives []. */
function entriesOf(items, keys) {
  const out = [];
  for (const item of Array.isArray(items) ? items.slice(0, MAX_ITEMS) : []) {
    if (isDict(item)) {
      const entry = {};
      for (const k of iterate(keys)) if (typeof lookup(item, k) === 'string') put(entry, k, clipValue(lookup(item, k)));
      if (has(item, 'recurring')) put(entry, 'recurring', get(item, 'recurring') === true);
      out.push(entry);
    }
  }
  return out;
}

/* clipValue and entriesOf as a caller of this module calls them, with Python's keyword arguments (bind()). The record
   below calls the two directly: a value read from the event can be an object whose keys happen to be the parameters'
   names, and it is still a value. */
const clip = (...given) => clipValue(...bind('clip', ['value'], given));
const entries = (...given) => entriesOf(...bind('entries', ['items', 'keys'], given));

/* Writes or removes the conversation's .tasks file from the hook's event: `io`.stdin() when a script's io is given,
   else this process's standard input. */
function record({ io = null } = {}) {
  const payload = read_payload(io);
  const plan = isDict(payload) ? plan_file(payload, data_dir()) : null;
  if (!plan) return;
  const path = side_file(plan, TASKS_SUFFIX);
  const tasks = entriesOf(get(payload, 'background_tasks'), TASK_KEYS);
  const crons = entriesOf(get(payload, 'session_crons'), CRON_KEYS);
  if (!tasks.length && !crons.length) {
    removeQuietly(path);
    return;
  }
  const env = (io && io.env) || process.env;
  const pid = env.CLAUDE_PID !== undefined ? env.CLAUDE_PID : '';
  makedirs(nodePath.dirname(path));
  let domain;
  try {
    const { pid_domain } = require('./proc_alive');
    if (pid_domain === undefined) {
      const e = new Error("cannot import name 'pid_domain' from 'proc_alive'");
      e.name = 'ImportError';
      throw e;
    }
    domain = pid_domain();
  } catch (e) {
    if (!isImportError(e)) throw e;
    domain = '';
  }
  // int(time.time() * 1000): Date.now() is that, the milliseconds since the epoch as a whole number.
  const at = Date.now();
  const pidText = isdigit(pid) ? intText(pid) : 'null';
  const rest = json_dumps({ domain, event: clipValue(get(payload, 'hook_event_name')), tasks, crons }, { ensure_ascii: false });
  // The object json.dumps wrote, its first two keys put in front of the rest as text (intText says why).
  write_quietly(path, `{"at": ${at}, "pid": ${pidText}, ${rest.slice(1)}\n`);
}

/* Records, and says nothing whatever happens: exit status 0 always. `argv` is not read; the data directory comes from
   the command line as plan_common.data_dir() reads it. */
function main(argv = process.argv.slice(2), io = null) {
  try {
    record({ io });
  } catch (e) {
    if (e instanceof SystemExit) throw e;
  }
  return 0;
}

module.exports = { TASKS_SUFFIX, MAX_ITEMS, MAX_TEXT, TASK_KEYS, CRON_KEYS, clip, entries, record, main };

if (require.main === module) run_cli(main);
