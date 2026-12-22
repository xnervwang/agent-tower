// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/pycompat.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * What the plugin's Node scripts share so that each one behaves as the Python script of the same name did: the same
 * bytes in the files they write, the same words on their output, the same exit status.
 *
 * Every script <name>.js stands beside <name>.py, takes over its names unchanged (snake_case functions, UPPER_CASE
 * constants) and runs only on Node's own modules. Its rules:
 *   - A Python keyword argument is a key of an options object given last, under the same name:
 *     request_message(kind, session, to=x, via="tool") is request_message(kind, session, { to: x, via: 'tool' }).
 *   - Everything is synchronous, as it is in Python: files with fs.*Sync, waits with sleep() below.
 *   - A script exports main(argv, io) and leaves the process alone: it writes with io.out() and io.err(), reads its
 *     input with io.stdin(), its environment with io.env, and returns its exit status (sys.exit(n) is
 *     throw new SystemExit(n)). Its last line, `if (require.main === module) run_cli(main);`, runs it as a program only
 *     when it is started as one. So one process can run several scripts in turn, as OpenCode's hook runner does, and a
 *     check can run one without spawning.
 *   - A module that raised an exception class of its own exports a class extending Error under the same name.
 *   - A compiled pattern is a RegExp with the same source, with named groups written (?<name>...); match(),
 *     fullmatch() and search() below give re's three ways of applying it. Python's $ also matches before a final
 *     newline and JavaScript's does not; a pattern that relies on that says so where it is written.
 *   - JSON goes out through json_dumps() below, never JSON.stringify, so that a file written by the Node script has the
 *     bytes the Python one wrote. JavaScript has one number type, so a value Python kept as a float is given as
 *     py_float(n) wherever it can be whole (json_dumps writes py_float(2) as 2.0, as Python wrote 2.0). An object whose
 *     keys look like integers is ordered differently by JavaScript (integer keys first, in order); the plugin's files
 *     have none.
 */
const fs = require('fs');

/* The exit status a script asks for, as Python's sys.exit(code). */
class SystemExit extends Error {
  constructor(code = 0) {
    super(`exit ${code}`);
    this.name = 'SystemExit';
    this.code = code === null || code === undefined ? 0 : code;
  }
}

/* What json.dumps writes for a string: \", \\, \n, \r, \t, \b, \f and other controls as \u00xx, and with
   ensure_ascii every character past U+007F as \uxxxx (a pair of them past U+FFFF). */
function quote(s, ensureAscii) {
  let out = '"';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    const ch = s[i];
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (c < 0x20 || (ensureAscii && c > 0x7e)) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

/* A number Python kept as a float: json_dumps writes it as Python's repr of a float does, 2.0 rather than 2. */
class PyFloat {
  constructor(value) { this.value = Number(value); }
  valueOf() { return this.value; }
}
const py_float = (value) => new PyFloat(value);

/* Python's repr of float `n`: the shortest form that reads back as `n`, with ".0" on a whole one and Python's exponent
   (1e-07, 1e+16) past the range Python writes in full. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'NaN';
  if (n === Infinity) return 'Infinity';
  if (n === -Infinity) return '-Infinity';
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0';
  const abs = Math.abs(n);
  if (abs >= 1e16 || abs < 1e-4) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const s = String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
}

/* What Python wrote for number `n`: an int when it is whole and short of 1e16, else its float repr. */
function number(n) {
  if (Number.isInteger(n) && Math.abs(n) < 1e16) return String(n);
  if (Number.isInteger(n)) return floatRepr(n).replace(/\.0$/, '');
  return floatRepr(n);
}

/**
 * json.dumps(value, indent=, ensure_ascii=, separators=, sort_keys=): the same text. `indent` is a number of spaces or
 * a string; `separators` [item, key] defaults as in Python: [', ', ': '] without an indent and [',', ': '] with one.
 */
function json_dumps(value, { indent = null, ensure_ascii = true, separators = null, sort_keys = false } = {}) {
  const pad = indent === null || indent === undefined ? null : typeof indent === 'number' ? ' '.repeat(indent) : String(indent);
  const [itemSep, keySep] = separators || (pad === null ? [', ', ': '] : [',', ': ']);
  const walk = (v, depth) => {
    if (v === null || v === undefined) return 'null';
    if (v === true) return 'true';
    if (v === false) return 'false';
    if (typeof v === 'number') return number(v);
    if (v instanceof PyFloat) return floatRepr(v.value);
    if (typeof v === 'string') return quote(v, ensure_ascii);
    if (typeof v.toJSON === 'function') return walk(v.toJSON(), depth);
    const open = pad === null ? '' : `\n${pad.repeat(depth + 1)}`;
    const close = pad === null ? '' : `\n${pad.repeat(depth)}`;
    const sep = pad === null ? itemSep : `${itemSep}${open}`;
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      return `[${open}${v.map((x) => walk(x, depth + 1)).join(sep)}${close}]`;
    }
    let keys = Object.keys(v).filter((k) => v[k] !== undefined);
    if (sort_keys) keys = keys.sort();
    if (!keys.length) return '{}';
    return `{${open}${keys.map((k) => `${quote(k, ensure_ascii)}${keySep}${walk(v[k], depth + 1)}`).join(sep)}${close}}`;
  };
  return walk(value, 0);
}

/* json.loads(text). */
const json_loads = (text) => JSON.parse(String(text));

const anchored = new Map();
/* `re` anchored as `kind` asks ('start', 'full' or 'any'), kept for the next call. */
function variant(re, kind) {
  const key = `${kind}\u0000${re.flags}\u0000${re.source}`;
  let got = anchored.get(key);
  if (!got) {
    const src = kind === 'full' ? `^(?:${re.source})$` : kind === 'start' ? `^(?:${re.source})` : re.source;
    got = new RegExp(src, re.flags.replace(/[gym]/g, ''));
    anchored.set(key, got);
  }
  return got;
}
/* re.match(pattern, text): a match at the start of `text`, or null. */
const match = (re, text) => variant(re, 'start').exec(String(text));
/* re.fullmatch(pattern, text): a match of the whole of `text`, or null. */
const fullmatch = (re, text) => variant(re, 'full').exec(String(text));
/* re.search(pattern, text): the first match anywhere in `text`, or null. */
const search = (re, text) => variant(re, 'any').exec(String(text));

/* shlex.quote(s). */
function shlex_quote(s) {
  const t = String(s);
  if (!t) return "''";
  if (!/[^\w@%+=:,./-]/.test(t)) return t;
  return `'${t.replace(/'/g, "'\"'\"'")}'`;
}

/**
 * datetime.isoformat() of the moment `ms` (milliseconds since the epoch), in UTC with "+00:00" as Python writes it.
 * `timespec` as Python's: 'seconds', 'minutes', 'milliseconds' or 'microseconds' (the microseconds are the
 * milliseconds and three zeros: JavaScript's clock has no finer reading).
 */
function isoformat(ms, { timespec = 'seconds' } = {}) {
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  const day = `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
  let time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  if (timespec !== 'minutes') time += `:${two(d.getUTCSeconds())}`;
  if (timespec === 'milliseconds') time += `.${String(d.getUTCMilliseconds()).padStart(3, '0')}`;
  if (timespec === 'microseconds') time += `.${String(d.getUTCMilliseconds()).padStart(3, '0')}000`;
  return `${day}T${time}+00:00`;
}

/* time.sleep(seconds), blocking as Python's does. */
function sleep(seconds) {
  const ms = Math.max(0, Number(seconds) * 1000);
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/* The whole of this process's standard input, read once; '' when there is none to read. */
let stdinText = null;
/* Standard input as Python's sys.stdin gives it in a UTF-8 locale: decoded strictly, so that bytes that are not UTF-8
   raise UnicodeDecodeError (a ValueError in Python) each time it is read, as a script's read of it would have. */
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function readStdin() {
  if (stdinText === null) {
    let buf;
    try { buf = fs.readFileSync(0); } catch (_) { buf = Buffer.alloc(0); }
    try { stdinText = STRICT_UTF8.decode(buf); } catch (_) { stdinText = { undecodable: true }; }
  }
  if (typeof stdinText !== 'string') {
    const e = new Error("'utf-8' codec can't decode the bytes of standard input: invalid utf-8");
    e.name = 'UnicodeDecodeError';
    throw e;
  }
  return stdinText;
}

/**
 * Runs `main(argv, io)` as this process: its arguments, its standard input (read when main asks for it), its
 * environment; writes what it wrote and exits with its status. An exception main did not catch is written to standard
 * error with its stack and the exit status is 1, as Python's for an uncaught exception.
 */
function run_cli(main, { argv = process.argv.slice(2) } = {}) {
  const out = [];
  const err = [];
  const io = { argv, env: process.env, stdin: readStdin, out: (t) => { out.push(String(t)); }, err: (t) => { err.push(String(t)); } };
  let code = 0;
  try {
    const got = main(argv, io);
    code = typeof got === 'number' ? got : 0;
  } catch (e) {
    if (e instanceof SystemExit) {
      if (typeof e.code === 'number') code = e.code;
      else { err.push(`${e.code}\n`); code = 1; }
    } else {
      err.push(`${(e && e.stack) || e}\n`);
      code = 1;
    }
  }
  if (out.length) fs.writeSync(1, out.join(''));
  if (err.length) fs.writeSync(2, err.join(''));
  process.exitCode = code;
  return code;
}

module.exports = { SystemExit, PyFloat, py_float, json_dumps, json_loads, match, fullmatch, search, shlex_quote, isoformat, sleep, run_cli };
