// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/resources.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Register what this conversation made on this machine, so that Agent Tower can offer to remove it along with the
 * conversation.
 *
 *   resources.js PLAN add PATH [--kind file|dir|worktree] [--note TEXT]
 *   resources.js PLAN drop PATH
 *   resources.js PLAN list
 *   resources.js PLAN share KEY [PATH ...] [--move]
 *
 * PLAN is this conversation's plan file, as the injected block gives it; it need not exist. Its name gives the session
 * id, and plan_agent.SOURCE_ID the source id. The registration is one file per conversation, in Agent Tower's own
 * folder rather than beside the plan, because each agent deletes what sits beside a plan when it deletes the
 * conversation, and because a resource held by two conversations is found by reading one folder:
 *
 *   <AGENT_TOWER_CHAT_HOME, else ~/.agent-tower-chat>/resources/<source id>/<session id>.json
 *   {"format": 1, "resources": [{"path", "kind", "added", "machine", "stat": {"dev", "ino"}, "note"?, "repo"?, "from"?}]}
 *
 * `path` is absolute, its folder resolved with realpath and its last part left as it is, so that a symbolic link is
 * registered as the link. `stat` is the lstat of that moment: Agent Tower does not offer to remove a path whose dev and
 * ino no longer match. They are written as decimal text: Agent Tower reads JSON in JavaScript, where an integer above
 * 2^53, as NTFS gives a file whose record was reused many times, loses its low digits, and the file renamed over a
 * registered one could then pass for it. An entry written before has them as numbers; a write turns those that a
 * JavaScript number holds exactly into text and leaves larger ones as they are, because Agent Tower may have rewritten
 * them as its rounded numbers. `repo` is a worktree's main work tree. `from` is the key of the conversation a resource
 * was shared or handed over from. `machine` is the host name of the machine that made it: a home folder can be shared by
 * several machines, and Agent Tower removes only what its own machine made. A newer `format` than FORMAT is read only,
 * and a format that changes the meaning of a field goes into a file of another name.
 *
 * `add` refuses (exit status 2, nothing written) a path that does not exist, a file system root, the home folder, the
 * temporary folder itself, the working folder or one above it, a git repository's main work tree, this conversation's
 * scratch folder or one above it, and Agent Tower's own folders of plans and registrations. A worktree is registered
 * only with `--kind worktree`, and only a linked worktree of a repository. `drop` changes only this conversation's file
 * and touches nothing on disk. `share` copies resources into another conversation's file, KEY written as a plan's
 * `awaits` key (a Claude Code session id, codex:<id>, opencode:<id>); with `--move` they leave this file too.
 *
 * Every write holds plan_common.plan_lock on the registration file, the rule the plans use; Agent Tower takes the same
 * lock when it changes a registration. Other refusals (the lock, a file that cannot be read or is newer, the feature
 * switched off) exit with status 1.
 *
 * What the command line, the files and the errors look like is what resources.py gave, and these pieces of Python are
 * written out below for it:
 *   - The command line is read as Python's argparse reads it, and its help and its errors are argparse's (as Python 3.12
 *     words them: "options:", "[paths ...]", choices without quotes), wrapped to the width argparse takes from COLUMNS
 *     or the terminal.
 *   - A registration is read as json.load reads it: a whole number stays a whole number (one past 2^53 as a BigInt, so
 *     that its digits survive), a number written with a fraction or an exponent is a float (PyFloat), and the errors
 *     have Python's words and positions. An object keeps its keys in the file's order, those that look like integers
 *     included. It is written as json.dumps(indent=2, ensure_ascii=False) writes it.
 *   - Paths are taken apart, made absolute and resolved as os.path does (posixpath, or ntpath on Windows), and the
 *     temporary folder is the one tempfile.gettempdir() finds.
 *   - An error of the file system is Node's own, and is worded with the C library's words for its code, as Python's
 *     OSError.strerror gives them.
 */
const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const nodePath = require('path');
const tty = require('tty');

const { PyFloat, SystemExit, json_dumps, py_float, run_cli } = require('./pycompat');
const A = require('./plan_agent');
const planCommon = require('./plan_common');

const IMPORTED = ['CLAUDE_SOURCE', 'PLAN_NAME', 'canonical_source', 'conversation_key', 'key_parts', 'now_stamp', 'own_key',
  'plan_lock', 'settings', 'write_atomic', 'match_end'];
/* A name plan_common does not have fails the require, as a missing name fails a Python import. */
for (const name of IMPORTED) {
  if (planCommon[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_common'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  CLAUDE_SOURCE, PLAN_NAME, canonical_source, conversation_key, key_parts, now_stamp, own_key, plan_lock, settings,
  write_atomic, match_end,
} = planCommon;

const WINDOWS = process.platform === 'win32';
const SEP = WINDOWS ? '\\' : '/';
const SEPS = WINDOWS ? '\\/' : '/';

/* ── Python's reading of values ── */

class ValueError extends Error {
  constructor(message) { super(message); this.name = 'ValueError'; }
}
/* What reading bytes that are not UTF-8 raises; a ValueError, as in Python. */
class UnicodeDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'UnicodeDecodeError'; }
}
/* What json.load raises for text that is not JSON; a ValueError, as in Python. */
class JSONDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'JSONDecodeError'; }
}

const hasOwn = (d, key) => Object.prototype.hasOwnProperty.call(d, key);

/* The order a dict read from JSON had its keys in. JavaScript puts the keys that look like integers ("1", "20") of an
   object first, where Python keeps them where the file had them; the loader below records the file's order here, and
   an object copied with {...o} takes it along. */
const ORDER = Symbol('key order');
/* The keys of dict `d` in Python's order: those it was read with, in the file's order, then any added since. */
function keysOf(d) {
  const keys = Object.keys(d);
  const order = d[ORDER];
  if (!Array.isArray(order)) return keys;
  const read = order.filter((k) => hasOwn(d, k));
  const known = new Set(read);
  return [...read, ...keys.filter((k) => !known.has(k))];
}

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* d.get(key) on a dict: its value at `key`, or null. */
const get = (d, key) => (isDict(d) && hasOwn(d, key) && d[key] !== undefined ? d[key] : null);
/* Whether `v` is a Python int (not a bool): a whole JavaScript number, or a BigInt. */
const isInt = (v) => (typeof v === 'number' && Number.isInteger(v)) || typeof v === 'bigint';

/* Whether Python takes `v` as true: None, False, 0, 0.0, '' and an empty list or dict are false. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'bigint') return v !== 0n;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}

/* The characters str.isspace() is true of, which strip() and split() take away. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
const isSpace = (c) => c.length === 1 && SPACE.includes(c);

/* s.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && isSpace(s[i])) i += 1;
  while (j > i && isSpace(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* s.split(). */
function split(s) {
  const out = [];
  let word = '';
  for (const c of s) {
    if (isSpace(c)) {
      if (word) out.push(word);
      word = '';
    } else word += c;
  }
  if (word) out.push(word);
  return out;
}

/* s.rstrip(chars). */
function rstripChars(s, chars) {
  let j = s.length;
  while (j > 0 && chars.includes(s[j - 1])) j -= 1;
  return s.slice(0, j);
}

/* s.partition(sep): [before, sep, after], or [s, '', ''] when `sep` is not in `s`. */
function partition(s, sep) {
  const i = s.indexOf(sep);
  return i < 0 ? [s, '', ''] : [s.slice(0, i), sep, s.slice(i + sep.length)];
}

/* len(s), in code points. */
const cpLength = (s) => [...s].length;
/* s[:n], in code points. */
const cpHead = (s, n) => (s.length <= n ? s : [...s].slice(0, n).join(''));
/* Python's order of two strings: by code point. */
function cpCompare(a, b) {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0);
  }
  return x.length - y.length;
}
/* s.lower(): each character lowered on its own, as Python lowers it (a capital sigma is always σ). */
const lower = (s) => [...s].map((c) => c.toLowerCase()).join('');

/* s.splitlines(). */
function splitlines(s) {
  const out = [];
  let line = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '\r' && s[i + 1] === '\n') {
      out.push(line);
      line = '';
      i += 1;
    } else if ('\n\r\u000b\u000c\u001c\u001d\u001e\u0085\u2028\u2029'.includes(c)) {
      out.push(line);
      line = '';
    } else line += c;
  }
  if (line) out.push(line);
  return out;
}

const hex = (n, width) => n.toString(16).padStart(width, '0');
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
/* repr() of a str. */
function reprStr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const c of s) {
    const n = c.codePointAt(0);
    if (c === quote || c === '\\') out += `\\${c}`;
    else if (c === '\t') out += '\\t';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (n < 0x20 || n === 0x7f) out += `\\x${hex(n, 2)}`;
    else if (n < 0x7f || c === ' ' || !NOT_PRINTABLE.test(c)) out += c;
    else out += n <= 0xff ? `\\x${hex(n, 2)}` : n <= 0xffff ? `\\u${hex(n, 4)}` : `\\U${hex(n, 8)}`;
  }
  return out + quote;
}

/* str() of a float. */
function floatStr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  return json_dumps(py_float(n));
}

/* repr() of a value json.load can give. */
function pyRepr(v) {
  if (typeof v === 'string') return reprStr(v);
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof PyFloat) return floatStr(v.value);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : floatStr(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  if (isDict(v)) return `{${keysOf(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str() of a value json.load can give. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* `a == b` for two values json.load can give. */
function pyEqual(a, b) {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  const n = (v) => (v instanceof PyFloat ? v.value : typeof v === 'boolean' ? Number(v) : v);
  const x = n(a);
  const y = n(b);
  // eslint-disable-next-line eqeqeq
  if ((typeof x === 'number' || typeof x === 'bigint') && (typeof y === 'number' || typeof y === 'bigint')) return x == y;
  return a === b;
}

/* ── Errors of the file system ── */

/* The C library's words for an error code, which Python gives as OSError.strerror. */
const STRERROR = {
  EPERM: 'Operation not permitted', ENOENT: 'No such file or directory', ESRCH: 'No such process',
  EINTR: 'Interrupted system call', EIO: 'Input/output error', ENXIO: 'No such device or address',
  EBADF: 'Bad file descriptor', EAGAIN: 'Resource temporarily unavailable', ENOMEM: 'Cannot allocate memory',
  EACCES: 'Permission denied', EFAULT: 'Bad address', EBUSY: 'Device or resource busy', EEXIST: 'File exists',
  EXDEV: 'Invalid cross-device link', ENODEV: 'No such device', ENOTDIR: 'Not a directory', EISDIR: 'Is a directory',
  EINVAL: 'Invalid argument', ENFILE: 'Too many open files in system', EMFILE: 'Too many open files',
  ETXTBSY: 'Text file busy', EFBIG: 'File too large', ENOSPC: 'No space left on device', EROFS: 'Read-only file system',
  EMLINK: 'Too many links', EPIPE: 'Broken pipe', ENAMETOOLONG: 'File name too long', ENOTEMPTY: 'Directory not empty',
  ELOOP: 'Too many levels of symbolic links', EOVERFLOW: 'Value too large for defined data type',
  ESTALE: 'Stale file handle', EDQUOT: 'Disk quota exceeded', ENOTSUP: 'Operation not supported',
  EOPNOTSUPP: 'Operation not supported',
};
/* Where macOS's C library words them differently. */
const STRERROR_DARWIN = {
  ENXIO: 'Device not configured', EBUSY: 'Resource busy', EXDEV: 'Cross-device link',
  ENODEV: 'Operation not supported by device', EOVERFLOW: 'Value too large to be stored in data type',
  ESTALE: 'Stale NFS file handle', EDQUOT: 'Disc quota exceeded', EOPNOTSUPP: 'Operation not supported on socket',
};
/* The subclass of OSError Python raises for an error code. */
const OS_CLASSES = {
  EEXIST: 'FileExistsError', ENOENT: 'FileNotFoundError', EISDIR: 'IsADirectoryError', ENOTDIR: 'NotADirectoryError',
  EINTR: 'InterruptedError', EACCES: 'PermissionError', EPERM: 'PermissionError', ESRCH: 'ProcessLookupError',
  ETIMEDOUT: 'TimeoutError', EPIPE: 'BrokenPipeError',
};

/* An OSError this module raises itself, with Python's errno, strerror and message, "[Errno 2] words". */
class OSError extends Error {
  constructor(code, strerror) {
    const errno = os.constants.errno[code] !== undefined ? Math.abs(os.constants.errno[code]) : 0;
    super(`[Errno ${errno}] ${strerror}`);
    this.name = OS_CLASSES[code] || 'OSError';
    this.code = code;
    this.errno = errno;
    this.strerror = strerror;
  }
}

/* Whether `e` is an error of the file system: Node's, or OSError above. */
const isOSError = (e) => e instanceof OSError || (!!e && typeof e.code === 'string' && typeof e.errno === 'number'
  && hasOwn(os.constants.errno, e.code));

/* OSError.strerror of `e`, or '' when it has none. */
function strerror(e) {
  if (e instanceof OSError) return e.strerror;
  if (!isOSError(e)) return '';
  if (process.platform === 'darwin' && STRERROR_DARWIN[e.code]) return STRERROR_DARWIN[e.code];
  if (STRERROR[e.code]) return STRERROR[e.code];
  const said = /^[A-Z0-9_]+: ([^,]*)/.exec(String(e.message));
  return said ? said[1].charAt(0).toUpperCase() + said[1].slice(1) : e.code;
}

/* `e.strerror or e` for an error Python would have raised as OSError. */
const oserrorText = (e) => strerror(e) || String(e && e.message !== undefined ? e.message : e);

/* What Node raises for a path with a NUL in it, which Python refuses as a ValueError. */
const isNulPath = (e) => Boolean(e) && e.code === 'ERR_INVALID_ARG_VALUE';

/* ── os.path ── */

/* os.getcwd(). */
const getcwd = () => process.cwd();

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. */
function splitdrive(p) {
  if (!WINDOWS) return ['', p];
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

/* os.path.join(a, ...parts). */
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

/* os.path.split(p). */
function splitPath(p) {
  if (!WINDOWS) {
    const i = p.lastIndexOf('/') + 1;
    let head = p.slice(0, i);
    if (head && head !== '/'.repeat(head.length)) head = head.replace(/\/+$/, '');
    return [head, p.slice(i)];
  }
  const [d, rest] = splitdrive(p);
  let i = rest.length;
  while (i && !SEPS.includes(rest[i - 1])) i -= 1;
  const head = rest.slice(0, i);
  return [d + (head.replace(/[\\/]+$/, '') || head), rest.slice(i)];
}
const dirname = (p) => splitPath(p)[0];
const basename = (p) => splitPath(p)[1];

/* os.path.splitext(p): [root, ext], ext from the last dot of the last part when that part is not all dots before it. */
function splitext(p) {
  const sepIndex = WINDOWS ? Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')) : p.lastIndexOf('/');
  const dotIndex = p.lastIndexOf('.');
  if (dotIndex > sepIndex) {
    for (let i = sepIndex + 1; i < dotIndex; i += 1) if (p[i] !== '.') return [p.slice(0, dotIndex), p.slice(dotIndex)];
  }
  return [p, ''];
}

/* os.path.isabs(s). */
function isabs(s) {
  if (!WINDOWS) return s.startsWith('/');
  if (s.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(s)[1];
  return rest.length > 0 && SEPS.includes(rest[0]);
}

/* os.path.normpath(p). */
function normpath(p) {
  if (!WINDOWS) {
    if (!p) return '.';
    let initial = p.startsWith('/') ? 1 : 0;
    if (initial && p.startsWith('//') && !p.startsWith('///')) initial = 2;
    const comps = [];
    for (const comp of p.split('/')) {
      if (comp === '' || comp === '.') continue;
      if (comp !== '..' || (!initial && !comps.length) || (comps.length && comps[comps.length - 1] === '..')) comps.push(comp);
      else if (comps.length) comps.pop();
    }
    return ('/'.repeat(initial) + comps.join('/')) || '.';
  }
  if (p.startsWith('\\\\.\\') || p.startsWith('\\\\?\\')) return p;
  let [prefix, rest] = splitdrive(p.replace(/\//g, '\\'));
  if (rest.startsWith('\\')) {
    prefix += '\\';
    rest = rest.replace(/^\\+/, '');
  }
  const comps = rest.split('\\');
  let i = 0;
  while (i < comps.length) {
    if (!comps[i] || comps[i] === '.') comps.splice(i, 1);
    else if (comps[i] === '..') {
      if (i > 0 && comps[i - 1] !== '..') {
        comps.splice(i - 1, 2);
        i -= 1;
      } else if (i === 0 && prefix.endsWith('\\')) comps.splice(i, 1);
      else i += 1;
    } else i += 1;
  }
  if (!prefix && !comps.length) comps.push('.');
  return prefix + comps.join('\\');
}

/* os.path.abspath(p). */
function abspath(p) {
  if (WINDOWS) return normpath(nodePath.win32.resolve(p));
  return normpath(isabs(p) ? p : join(getcwd(), p));
}

/* The home folder of user `name` from the password file, or null. */
function passwordHome(name) {
  try {
    const me = os.userInfo();
    if (me.username === name) return me.homedir;
  } catch (_) { /* no entry for this process's user */ }
  let text;
  try { text = fs.readFileSync('/etc/passwd', 'utf8'); } catch (_) { return null; }
  for (const line of text.split('\n')) {
    const f = line.split(':');
    if (f.length >= 7 && f[0] === name) return f[5];
  }
  return null;
}

/* os.path.expanduser(p). */
function expanduser(p) {
  if (!p.startsWith('~')) return p;
  const env = process.env;
  if (WINDOWS) {
    let i = 1;
    while (i < p.length && !SEPS.includes(p[i])) i += 1;
    let userhome;
    if (hasOwn(env, 'USERPROFILE')) userhome = env.USERPROFILE;
    else if (!hasOwn(env, 'HOMEPATH')) return p;
    else userhome = join(hasOwn(env, 'HOMEDRIVE') ? env.HOMEDRIVE : '', env.HOMEPATH);
    if (i !== 1) {
      const target = p.slice(1, i);
      const current = env.USERNAME;
      if (target !== current) {
        if (current !== basename(userhome)) return p;
        userhome = join(dirname(userhome), target);
      }
    }
    return userhome + p.slice(i);
  }
  let i = p.indexOf('/', 1);
  if (i < 0) i = p.length;
  let userhome;
  if (i === 1) {
    if (hasOwn(env, 'HOME')) userhome = env.HOME;
    else {
      try { userhome = os.userInfo().homedir; } catch (_) { return p; }
    }
  } else {
    userhome = passwordHome(p.slice(1, i));
    if (userhome === null) return p;
  }
  userhome = userhome.replace(/\/+$/, '');
  return (userhome + p.slice(i)) || '/';
}

/* Whether `p` is a symbolic link; false when it cannot be read. */
function islink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch (e) {
    if (isOSError(e)) return false;
    throw e;
  }
}

/* posixpath._joinrealpath(): `rest` resolved onto `path`, and whether it resolved without a loop. */
function joinRealpath(path, rest, seen) {
  if (isabs(rest)) {
    rest = rest.slice(1);
    path = '/';
  }
  while (rest) {
    let name;
    [name, , rest] = partition(rest, '/');
    if (!name || name === '.') continue;
    if (name === '..') {
      if (path) {
        [path, name] = splitPath(path);
        if (name === '..') path = join(path, '..', '..');
      } else path = '..';
      continue;
    }
    const newpath = join(path, name);
    if (!islink(newpath)) {
      path = newpath;
      continue;
    }
    if (seen.has(newpath)) {
      path = seen.get(newpath);
      if (path !== null) continue;
      return [join(newpath, rest), false];
    }
    seen.set(newpath, null);
    let ok;
    [path, ok] = joinRealpath(path, fs.readlinkSync(newpath), seen);
    if (!ok) return [join(path, rest), false];
    seen.set(newpath, path);
  }
  return [path, true];
}

/* os.path.realpath(p): every link in it resolved, a part that is not there kept as it is. */
function realpath(p) {
  if (!WINDOWS) return abspath(joinRealpath('', p, new Map())[0]);
  let head = abspath(p);
  const tail = [];
  for (;;) {
    try {
      let got = fs.realpathSync.native(head);
      if (got.startsWith('\\\\?\\')) got = got.slice(4);
      return tail.length ? join(got, ...tail.reverse()) : got;
    } catch (_) {
      const [up, name] = splitPath(head);
      if (!name || up === head) return abspath(p);
      tail.push(name);
      head = up;
    }
  }
}

/* os.path.normcase(p). */
const normcase = (p) => (WINDOWS ? lower(p.replace(/\//g, '\\')) : p);

/* os.path.relpath(path, start). */
function relpath(path, start) {
  if (!path) throw new ValueError('no path specified');
  const parts = (p) => abspath(p).split(SEP).filter(Boolean);
  const s = parts(start);
  const t = parts(path);
  const same = WINDOWS ? (a, b) => normcase(a) === normcase(b) : (a, b) => a === b;
  let i = 0;
  while (i < s.length && i < t.length && same(s[i], t[i])) i += 1;
  const rel = [...Array(s.length - i).fill('..'), ...t.slice(i)];
  return rel.length ? join(...rel) : '.';
}

/* os.path.lexists(p). */
function lexists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch (_) {
    return false;
  }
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
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

/* os.makedirs(name, exist_ok=exist_ok): each missing folder made in turn, the error the first one that fails raised. */
function makedirs(name, exist_ok = false) {
  let [head, tail] = splitPath(name);
  if (!tail) [head, tail] = splitPath(head);
  if (head && tail && !exists(head)) {
    try {
      makedirs(head, exist_ok);
    } catch (e) {
      if (!(isOSError(e) && e.code === 'EEXIST')) throw e;
    }
    if (tail === '.') return;
  }
  try {
    fs.mkdirSync(name);
  } catch (e) {
    if (!exist_ok || !isdir(name)) throw e;
  }
}

/* os.lstat(p), its dev and ino as BigInt so that every digit is kept. */
function lstat(p) {
  try {
    return fs.lstatSync(p, { bigint: true });
  } catch (e) {
    if (isNulPath(e)) throw new ValueError('embedded null byte');
    throw e;
  }
}

/* ── Reading and writing a registration ── */

const STRICT = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const LENIENT = new TextDecoder('utf-8', { ignoreBOM: true });

/* The UnicodeDecodeError Python's UTF-8 codec raises for `b`: the first byte, or bytes, it could not decode, and why. */
function decodeError(b) {
  const cont = (x) => x >= 0x80 && x <= 0xbf;
  const n = b.length;
  let i = 0;
  while (i < n) {
    const c = b[i];
    let k;
    if (c < 0x80) { i += 1; continue; }
    if (c < 0xc2) k = 1;
    else if (c < 0xe0) {
      if (n - i < 2) k = 0;
      else if (!cont(b[i + 1])) k = 2;
      else { i += 2; continue; }
    } else if (c < 0xf0) {
      const c2 = b[i + 1];
      if (n - i < 2) k = 0;
      else if (!cont(c2) || (c === 0xe0 && c2 < 0xa0) || (c === 0xed && c2 >= 0xa0)) k = 2;
      else if (n - i < 3) k = 0;
      else if (!cont(b[i + 2])) k = 3;
      else { i += 3; continue; }
    } else if (c < 0xf5) {
      const c2 = b[i + 1];
      if (n - i < 2) k = 0;
      else if (!cont(c2) || (c === 0xf0 && c2 < 0x90) || (c === 0xf4 && c2 >= 0x90)) k = 2;
      else if (n - i < 3) k = 0;
      else if (!cont(b[i + 2])) k = 3;
      else if (n - i < 4) k = 0;
      else if (!cont(b[i + 3])) k = 4;
      else { i += 4; continue; }
    } else k = 1;
    const reason = k === 0 ? 'unexpected end of data' : k === 1 ? 'invalid start byte' : 'invalid continuation byte';
    const end = k === 0 ? n : k === 1 ? i + 1 : i + k - 1;
    return new UnicodeDecodeError(end - i === 1
      ? `'utf-8' codec can't decode byte 0x${hex(b[i], 2)} in position ${i}: ${reason}`
      : `'utf-8' codec can't decode bytes in position ${i}-${end - 1}: ${reason}`);
  }
  return new UnicodeDecodeError("'utf-8' codec can't decode the data");
}

/* open(path, encoding="utf-8").read(): bytes that are not UTF-8 raise, and "\r\n" and "\r" read as "\n". */
function readText(p) {
  let raw;
  try {
    // Python opens a folder on Windows as access denied, not as a folder.
    if (WINDOWS && isdir(p)) throw Object.assign(new Error(`EACCES: permission denied, open '${p}'`), { code: 'EACCES', errno: os.constants.errno.EACCES, path: p });
    raw = fs.readFileSync(p);
  } catch (e) {
    if (isNulPath(e)) throw new ValueError('embedded null byte');
    throw e;
  }
  let text;
  try { text = STRICT.decode(raw); } catch (_) { throw decodeError(raw); }
  return text.replace(/\r\n?/g, '\n');
}

const JSON_SPACE = /[ \t\n\r]*/y;
const JSON_NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const JSON_PLAIN = /[^"\\\x00-\x1f]*/y;
const JSON_ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const JSON_CONSTANTS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => py_float(NaN)],
  ['Infinity', () => py_float(Infinity)], ['-Infinity', () => py_float(-Infinity)]];

/* json.loads(s), as Python's decoder reads it: a whole number as a number, or a BigInt past what a number holds
   exactly; one written with a fraction or an exponent, and NaN, Infinity and -Infinity, as PyFloat; anything else
   raises JSONDecodeError with Python's words and position. */
function loadsJson(s) {
  const refuse = (what, at) => {
    const before = s.slice(0, at);
    const pos = cpLength(before);
    const line = before.split('\n').length;
    const column = pos - cpLength(before.slice(0, before.lastIndexOf('\n') + 1)) + 1;
    throw new JSONDecodeError(`${what}: line ${line} column ${column} (char ${pos})`);
  };
  if (s.startsWith('\ufeff')) refuse('Unexpected UTF-8 BOM (decode using utf-8-sig)', 0);
  let i = 0;
  const skip = () => { JSON_SPACE.lastIndex = i; JSON_SPACE.exec(s); i = JSON_SPACE.lastIndex; };
  const string = () => {
    const begin = i;
    i += 1;
    let out = '';
    for (;;) {
      JSON_PLAIN.lastIndex = i;
      JSON_PLAIN.exec(s);
      out += s.slice(i, JSON_PLAIN.lastIndex);
      i = JSON_PLAIN.lastIndex;
      const ch = s[i];
      if (ch === '"') { i += 1; return out; }
      if (ch === undefined) refuse('Unterminated string starting at', begin);
      if (ch !== '\\') refuse('Invalid control character at', i);
      const e = s[i + 1];
      if (e === 'u') {
        const h = s.slice(i + 2, i + 6);
        if (!/^[0-9A-Fa-f]{4}$/.test(h)) refuse('Invalid \\uXXXX escape', i + 1);
        out += String.fromCharCode(parseInt(h, 16));
        i += 6;
      } else if (e !== undefined && hasOwn(JSON_ESCAPES, e)) {
        out += JSON_ESCAPES[e];
        i += 2;
      } else refuse('Invalid \\escape', i);
    }
  };
  const value = () => {
    const ch = s[i];
    if (ch === '"') return string();
    if (ch === '{') {
      i += 1;
      skip();
      const o = {};
      const order = [];
      o[ORDER] = order;
      if (s[i] === '}') { i += 1; return o; }
      for (;;) {
        if (s[i] !== '"') refuse('Expecting property name enclosed in double quotes', i);
        const k = string();
        skip();
        if (s[i] !== ':') refuse("Expecting ':' delimiter", i);
        i += 1;
        skip();
        const v = value();
        if (!hasOwn(o, k)) order.push(k);
        Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
        skip();
        if (s[i] === '}') { i += 1; return o; }
        if (s[i] !== ',') refuse("Expecting ',' delimiter", i);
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
        if (s[i] !== ',') refuse("Expecting ',' delimiter", i);
        i += 1;
        skip();
      }
    }
    for (const [word, make] of JSON_CONSTANTS) if (s.startsWith(word, i)) { i += word.length; return make(); }
    JSON_NUMBER.lastIndex = i;
    const m = JSON_NUMBER.exec(s);
    if (!m) refuse('Expecting value', i);
    i = JSON_NUMBER.lastIndex;
    if (m[1] === undefined && m[2] === undefined) {
      const n = Number(m[0]);
      if (Number.isSafeInteger(n)) return n === 0 ? 0 : n;
      return BigInt(m[0]);
    }
    return py_float(Number(m[0]));
  };
  skip();
  const got = value();
  skip();
  if (i !== s.length) refuse('Extra data', i);
  return got;
}

/* json.dumps(v, ensure_ascii=False, indent=2): the same text, a BigInt written with all its digits. */
function dumpsJson(v, depth = 0) {
  if (v === null || v === undefined) return 'null';
  if (v === true) return 'true';
  if (v === false) return 'false';
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'number' || typeof v === 'string' || v instanceof PyFloat) return json_dumps(v, { ensure_ascii: false });
  const open = `\n${'  '.repeat(depth + 1)}`;
  const close = `\n${'  '.repeat(depth)}`;
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    return `[${open}${v.map((x) => dumpsJson(x, depth + 1)).join(`,${open}`)}${close}]`;
  }
  const keys = keysOf(v).filter((k) => v[k] !== undefined);
  if (!keys.length) return '{}';
  return `{${open}${keys.map((k) => `${json_dumps(k, { ensure_ascii: false })}: ${dumpsJson(v[k], depth + 1)}`).join(`,${open}`)}${close}}`;
}

/* ── tempfile, socket, subprocess ── */

/* What tempfile.gettempdir() found, kept for the process as tempfile.tempdir keeps it. */
let tempdir = null;

/* tempfile.gettempdir(): the first of TMPDIR, TEMP, TMP, the system's folders and the working folder that a file can be
   made in, tried by making and removing one; FileNotFoundError when none can. */
function gettempdir() {
  if (tempdir !== null) return tempdir;
  const dirlist = [];
  for (const name of ['TMPDIR', 'TEMP', 'TMP']) if (process.env[name]) dirlist.push(process.env[name]);
  if (WINDOWS) {
    dirlist.push(expanduser('~\\AppData\\Local\\Temp'),
      process.env.SYSTEMROOT !== undefined ? `${process.env.SYSTEMROOT}\\Temp` : '%SYSTEMROOT%\\Temp',
      'c:\\temp', 'c:\\tmp', '\\temp', '\\tmp');
  } else dirlist.push('/tmp', '/var/tmp', '/usr/tmp');
  try { dirlist.push(getcwd()); } catch (_) { dirlist.push('.'); }
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789_';
  const flags = fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0);
  for (let dir of dirlist) {
    if (dir !== '.') dir = abspath(dir);
    for (let seq = 0; seq < 100; seq += 1) {
      const name = [...crypto.randomBytes(8)].map((b) => letters[b % letters.length]).join('');
      const filename = join(dir, name);
      try {
        const fd = fs.openSync(filename, flags, 0o600);
        try {
          try { fs.writeSync(fd, 'blat'); } finally { fs.closeSync(fd); }
        } finally {
          fs.unlinkSync(filename);
        }
        tempdir = dir;
        return dir;
      } catch (e) {
        if (isOSError(e) && e.code === 'EEXIST') continue;
        if (isOSError(e) && (e.code === 'EACCES' || e.code === 'EPERM')) {
          if (WINDOWS && isdir(dir)) {
            try { fs.accessSync(dir, fs.constants.W_OK); continue; } catch (_) { /* not writable */ }
          }
          break;
        }
        if (isOSError(e) || isNulPath(e)) break;
        throw e;
      }
    }
  }
  throw new OSError('ENOENT', `No usable temporary directory found in [${dirlist.map(reprStr).join(', ')}]`);
}

/* socket.gethostname(). */
const gethostname = () => os.hostname();

/* ── The registration ── */

const FORMAT = 1;
const KINDS = Object.freeze(['file', 'dir', 'worktree']);
const MAX_NOTE = 300;
const GIT_SECONDS = 10;

class Refused extends Error {
  constructor(text, status = 1) {
    super(text);
    this.name = 'Refused';
    this.status = status;
  }
}

function path_refused(text) {
  return new Refused(text, 2);
}

/* Agent Tower's folder for its own conversations and records (chat/src/paths.js root()). */
function chat_home() {
  return process.env.AGENT_TOWER_CHAT_HOME || join(expanduser('~'), '.agent-tower-chat');
}

function registry_dir() {
  return join(chat_home(), 'resources');
}

/* The registration file of one conversation. A Claude Code id is kept in lower case, as its key is. */
function file_for(source, session) {
  source = canonical_source(source);
  if (source === CLAUDE_SOURCE) session = lower(session);
  return join(registry_dir(), source, `${session}.json`);
}

function own_file(plan) {
  const session = splitext(basename(plan))[0];
  return file_for(A.SOURCE_ID, session);
}

/* `given` as an absolute path whose folder is resolved and whose last part is not. */
function normal(given) {
  const p = abspath(expanduser(given));
  const [head, tail] = splitPath(p);
  if (!tail) return p;
  return join(realpath(head), tail);
}

function real(p) {
  return normcase(realpath(p));
}

/* Whether `child` is `parent` or below it, both already resolved. */
function within(child, parent) {
  if (child === parent) return true;
  return child.startsWith(rstripChars(parent, SEP) + SEP);
}

/* The output lines of a git command, or null when it fails or is not installed. */
function git(args, cwd) {
  let r;
  try {
    r = childProcess.spawnSync('git', ['-C', cwd, ...args], {
      stdio: ['inherit', 'pipe', 'ignore'], timeout: GIT_SECONDS * 1000, killSignal: 'SIGKILL', maxBuffer: Infinity,
    });
  } catch (e) {
    if (e instanceof TypeError) throw e;
    return null;
  }
  if (r.error || r.status !== 0) return null;
  return splitlines(LENIENT.decode(r.stdout));
}

/* [main work tree, linked] for a folder at the top of a git work tree, or null for any other folder. */
function worktree_of(path) {
  const got = git(['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'], path);
  if (!truthy(got) || got.length < 3) return null;
  const top = got[0];
  let own_dir = got[1];
  let common = got[2];
  if (real(top) !== real(path)) return null;
  own_dir = isabs(own_dir) ? own_dir : join(path, own_dir);
  common = isabs(common) ? common : join(path, common);
  if (real(own_dir) === real(common)) return [path, false];
  const listed = git(['worktree', 'list', '--porcelain'], path) || [];
  const trees = listed.filter((line) => line.startsWith('worktree ')).map((line) => line.slice('worktree '.length));
  if (!trees.length || !trees.slice(1).some((t) => real(t) === real(path))) return null;
  return [trees[0], true];
}

/* [the scratch root, how many folders below it a conversation's scratch folder is, the session id]. */
function scratch_parts(plan) {
  const session = splitext(basename(plan))[0];
  let mine;
  try {
    mine = A.scratch_dir({ session_id: session, cwd: getcwd() });
  } catch (_) {
    mine = null;
  }
  if (!truthy(mine)) return null;
  let root = mine;
  let depth = 0;
  while (basename(root) !== 'scratch') {
    const parent = dirname(root);
    if (parent === root) return null;
    root = parent;
    depth += 1;
  }
  return [real(root), depth, session];
}

/* Raises when `path` is one that removing with the conversation would take far more than the conversation made. */
function refuse_place(path, plan, kind) { // eslint-disable-line no-unused-vars
  const p = real(path);
  if (dirname(p) === p) throw path_refused(`Not registered: ${path} is the root of a file system.`);
  if (p === real(expanduser('~'))) throw path_refused(`Not registered: ${path} is the home folder.`);
  if ([real(gettempdir()), real('/tmp')].includes(p)) {
    throw path_refused(`Not registered: ${path} is the temporary folder itself; register what you made in it.`);
  }
  let here;
  try {
    here = real(getcwd());
  } catch (e) {
    if (!isOSError(e)) throw e;
    here = '';
  }
  if (here && within(here, p)) throw path_refused(`Not registered: ${path} is the working folder or a folder above it.`);
  for (const mine of [dirname(abspath(plan)), dirname(own_file(plan)), registry_dir()]) {
    if (within(real(mine), p)) throw path_refused(`Not registered: ${path} holds Agent Tower's records of this conversation.`);
  }
  const scratch = scratch_parts(plan);
  if (scratch) {
    const [root, depth, session] = scratch;
    if (within(root, p)) throw path_refused(`Not registered: ${path} holds every conversation's scratch folder.`);
    if (within(p, root)) {
      const parts = relpath(p, root).split(SEP);
      if (parts.length < depth || (parts.length === depth && lower(parts[parts.length - 1]) === lower(session))) {
        throw path_refused(`Not registered: ${path} is this conversation's scratch folder or a folder above it; `
          + 'Agent Tower offers to remove the scratch folder anyway.');
      }
    }
  }
}

/* [the kind to register `path` as, the main work tree for a worktree]; raises when the kind does not fit. */
function check_kind(path, kind) {
  const st = lstat(path);
  const is_dir = st.isDirectory();
  const tree = is_dir && exists(join(path, '.git')) ? worktree_of(path) : null;
  if (kind === 'worktree') {
    if (!is_dir) throw path_refused(`Not registered: ${path} is not a folder, so it is not a worktree.`);
    if (tree === null) throw path_refused(`Not registered: ${path} is not the top folder of a git worktree.`);
    if (!tree[1]) throw path_refused(`Not registered: ${path} is a repository's main work tree, not a worktree added to it.`);
    return ['worktree', tree[0]];
  }
  if (tree !== null) {
    if (tree[1]) {
      throw path_refused(`Not registered: ${path} is a git worktree; register it with --kind worktree, so that it is `
        + 'removed with git worktree remove.');
    }
    throw path_refused(`Not registered: ${path} is a repository's main work tree.`);
  }
  if (kind === 'dir' && !is_dir) throw path_refused(`Not registered: ${path} is not a folder; leave out --kind or give --kind file.`);
  if (kind === 'file' && is_dir) throw path_refused(`Not registered: ${path} is a folder; leave out --kind or give --kind dir.`);
  return [truthy(kind) ? kind : (is_dir ? 'dir' : 'file'), null];
}

/* [the registration, whether it may be written]. Raises when the file cannot be read. */
function load(f) {
  let data;
  try {
    data = loadsJson(readText(f));
  } catch (e) {
    if (isOSError(e) && e.code === 'ENOENT') return [{ format: FORMAT, resources: [] }, true];
    if (isOSError(e) || e instanceof ValueError) {
      throw new Refused(`${f} could not be read (${strerror(e) || e.message}); nothing was changed.`);
    }
    throw e;
  }
  const fmt = get(data, 'format');
  if (!isDict(data) || !Array.isArray(get(data, 'resources')) || !isInt(fmt)) {
    throw new Refused(`${f} is not a registration of resources; nothing was changed.`);
  }
  return [data, fmt <= FORMAT];
}

function writable(f) {
  const [data, ok] = load(f);
  if (!ok) {
    throw new Refused(`${f} was written by a newer Agent Tower (format ${pyStr(get(data, 'format'))}), so this one only reads `
      + 'it; nothing was changed.');
  }
  return data;
}

/* The largest integer every value up to which a JavaScript number holds exactly. */
const EXACT_IN_JS = 2 ** 53 - 1;

/* A stat's dev or ino as it is written: text, or a number of an earlier entry left as it is when JavaScript would have
   changed its digits. */
function id_text(v) {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= EXACT_IN_JS) return String(v);
  if (typeof v === 'bigint' && v >= 0n && v <= BigInt(EXACT_IN_JS)) return v.toString();
  return v;
}

/* The items of `v` as Python iterates them: a list's values, a dict's keys, a string's characters. */
const items = (v) => (Array.isArray(v) ? v : isDict(v) ? Object.keys(v) : typeof v === 'string' ? [...v] : []);

function save(f, data) {
  const given = get(data, 'resources');
  const entries = truthy(given) ? given : [];
  if (!truthy(entries)) {
    try {
      fs.unlinkSync(f);
    } catch (e) {
      if (!(isOSError(e) && e.code === 'ENOENT')) throw e;
    }
    return;
  }
  for (const r of items(entries)) {
    const st = get(r, 'stat');
    if (isDict(r) && isDict(st)) {
      const ids = {};
      for (const k of Object.keys(st)) if (k === 'dev' || k === 'ino') ids[k] = id_text(st[k]);
      r.stat = { ...st, ...ids };
    }
  }
  makedirs(dirname(f), true);
  write_atomic(f, `${dumpsJson(data)}\n`);
}

/* plan_lock on each of `files`, taken in sorted order so that two shares the other way round cannot deadlock. Held
   from __enter__() to __exit__(), as a `with` statement holds it. */
class held {
  constructor(files) {
    this.files = [...new Set(files)].sort(cpCompare);
    this.stack = [];
  }

  __enter__() {
    for (const f of this.files) {
      try {
        makedirs(dirname(f), true);
      } catch (e) {
        if (!isOSError(e)) throw e;
        this.__exit__();
        throw new Refused(`Could not create ${dirname(f)} (${oserrorText(e)}); nothing was changed.`);
      }
      const missed = [];
      const lock = plan_lock(f, (why) => { missed.push(why); });
      const taken = lock.__enter__();
      this.stack.push(lock);
      if (!taken) {
        this.__exit__();
        throw new Refused(`Nothing was changed, because the lock could not be taken: ${missed.length ? missed[0] : f}. Run the `
          + 'same command again.');
      }
    }
    return this;
  }

  __exit__() {
    while (this.stack.length) this.stack.pop().__exit__();
    return false;
  }
}

/* `body` run while `files` are held. */
function holding(files, body) {
  const h = new held(files);
  h.__enter__();
  try {
    return body();
  } finally {
    h.__exit__();
  }
}

function switched_off(plan) {
  const given = settings(dirname(abspath(plan)));
  return !truthy(hasOwn(given, 'resources') ? given.resources : true);
}

const OFF = 'Registering resources is switched off for this editor (by the agentTower.tokenMode token mode, or by '
  + 'agentTower.chat.resources when that mode is Custom), so nothing was registered.';

function find(entries, path) {
  for (let i = 0; i < entries.length; i += 1) {
    const r = entries[i];
    if (isDict(r) && pyEqual(get(r, 'path'), path)) return i;
  }
  return -1;
}

function add(args) {
  if (switched_off(args.plan)) throw new Refused(OFF);
  const path = normal(args.path);
  if (!lexists(path)) throw path_refused(`Not registered: ${path} does not exist; register a path once it is made.`);
  refuse_place(path, args.plan, args.kind);
  const [kind, repo] = check_kind(path, args.kind);
  const st = lstat(path);
  const entry = { path, kind, added: now_stamp() };
  const note = split(truthy(args.note) ? args.note : '').join(' ');
  if (note) entry.note = cpHead(note, MAX_NOTE);
  if (truthy(repo)) entry.repo = repo;
  entry.machine = gethostname();
  entry.stat = { dev: st.dev.toString(), ino: st.ino.toString() };
  const f = own_file(args.plan);
  return holding([f], () => {
    const data = writable(f);
    const i = find(data.resources, path);
    let said;
    if (i >= 0) {
      data.resources[i] = entry;
      said = `registered ${path} (${kind}) again`;
    } else {
      data.resources.push(entry);
      said = `registered ${path} (${kind})`;
    }
    save(f, data);
    return said;
  });
}

function drop(args) {
  const path = normal(args.path);
  const f = own_file(args.plan);
  const gone = holding([f], () => {
    const data = writable(f);
    let i = find(data.resources, path);
    if (i < 0) i = find(data.resources, abspath(args.path));
    if (i < 0) throw new Refused(`${path} is not registered by this conversation; nothing was changed.`);
    const [taken] = data.resources.splice(i, 1);
    save(f, data);
    return taken;
  });
  return `dropped ${pyStr(get(gone, 'path'))} (${pyStr(get(gone, 'kind'))}); it was left on disk`;
}

function describe(r, me) {
  let text = `${pyStr(get(r, 'path'))} (${pyStr(get(r, 'kind'))})`;
  if (truthy(get(r, 'note'))) text += ` - ${pyStr(r.note)}`;
  if (truthy(get(r, 'from'))) text += `, from ${pyStr(r.from)}`;
  if (truthy(get(r, 'machine')) && !pyEqual(r.machine, me)) text += `, made on ${pyStr(r.machine)}`;
  else if (typeof get(r, 'path') === 'string' && !lexists(r.path)) text += ', no longer there';
  return text;
}

function list_them(args) {
  const f = own_file(args.plan);
  const [data, ok] = load(f);
  const entries = data.resources.filter((r) => isDict(r) && typeof get(r, 'path') === 'string');
  if (!entries.length) return 'no resources registered by this conversation';
  const me = gethostname();
  const lines = entries.map((r) => describe(r, me));
  if (!ok) lines.push(`(written by a newer Agent Tower, format ${pyStr(get(data, 'format'))}: read only)`);
  return lines.join('\n');
}

/* `v` as a member of a set, which Python refuses for a list or a dict. */
function hashable(v) {
  if (Array.isArray(v) || isDict(v)) throw new TypeError(`unhashable type: '${Array.isArray(v) ? 'list' : 'dict'}'`);
  return v;
}

function share(args) {
  if (switched_off(args.plan)) throw new Refused(OFF);
  const key = conversation_key(args.key);
  if (!key) {
    throw new Refused(`${pyRepr(args.key)} is not a conversation key: give a Claude Code session id, codex:<id> or opencode:<id>.`);
  }
  const me = own_key(args.plan);
  if (conversation_key(me) === key) throw new Refused(`${key} is this conversation; give another conversation's key.`);
  const [source, session] = key_parts(key);
  const theirs = file_for(source, session);
  const mine = own_file(args.plan);
  const picked = holding([mine, theirs], () => {
    const data = writable(mine);
    const entries = data.resources.filter((r) => isDict(r) && typeof get(r, 'path') === 'string');
    let chosen;
    if (truthy(args.paths)) {
      chosen = [];
      for (const given of args.paths) {
        const p = normal(given);
        const i = find(entries, p);
        if (i < 0) throw new Refused(`${p} is not registered by this conversation; nothing was shared.`);
        chosen.push(entries[i]);
      }
    } else chosen = entries;
    if (!chosen.length) throw new Refused('This conversation has no resources registered to share.');
    const target = writable(theirs);
    for (const r of chosen) {
      const copy = { ...r, from: me };
      const i = find(target.resources, r.path);
      if (i >= 0) target.resources[i] = copy;
      else target.resources.push(copy);
    }
    save(theirs, target);
    if (args.move) {
      const paths = new Set(chosen.map((r) => r.path));
      data.resources = data.resources.filter((r) => !(isDict(r) && paths.has(hashable(get(r, 'path')))));
      save(mine, data);
    }
    return chosen;
  });
  const n = picked.length;
  const what = `${n} resource${n === 1 ? '' : 's'}`;
  if (args.move) return `moved ${what} to ${key}`;
  return `shared ${what} with ${key}, kept here too`;
}

/* The work of one command: `args` as the command line gives it, { plan, action, path, kind, note, key, paths, move }
   (Codex's plan-mcp builds the same names). Returns what is printed; raises Refused or an error of the file system. */
function run(args) {
  const path = abspath(args.plan);
  if (!match_end(PLAN_NAME, basename(path))) {
    throw new Refused(`${path} is not a work plan: a plan is named by its conversation's session id.`);
  }
  const actions = { add, drop, list: list_them, share };
  if (!hasOwn(actions, args.action)) {
    const e = new Error(pyRepr(args.action));
    e.name = 'KeyError';
    throw e;
  }
  return actions[args.action](args);
}

/* ── The command line, read as argparse reads it ── */

const SUPPRESS = '==SUPPRESS==';
const OPTIONAL = '?';
const ZERO_OR_MORE = '*';
const ONE_OR_MORE = '+';
const PARSER = 'A...';
const REMAINDER = '...';
const UNRECOGNIZED = '_unrecognized_args';

/* shutil.get_terminal_size().columns: COLUMNS when it is a positive whole number, else the terminal's, else 80. */
function terminalColumns() {
  const given = process.env.COLUMNS;
  if (given !== undefined) {
    const t = strip(given);
    if (/^[+-]?[0-9]+(?:_[0-9]+)*$/.test(t) && Number(t.replace(/_/g, '')) > 0) return Number(t.replace(/_/g, ''));
  }
  try {
    if (tty.isatty(1) && process.stdout.isTTY && process.stdout.columns) return process.stdout.columns;
  } catch (_) { /* no terminal */ }
  return 80;
}

/* textwrap.wrap(text, width, initial_indent=, subsequent_indent=) for text without hyphens, whose chunks are its words
   and the spaces between them. */
function wrap(text, width, initial = '', subsequent = '') {
  const chunks = text.replace(/[\t\n\u000b\u000c\r]/g, ' ').split(/( +)/).filter((c) => c !== '');
  const lines = [];
  chunks.reverse();
  const len = (s) => cpLength(s);
  const blank = (s) => strip(s) === '';
  while (chunks.length) {
    let cur = [];
    let curLen = 0;
    const indent = lines.length ? subsequent : initial;
    const room = width - len(indent);
    if (blank(chunks[chunks.length - 1]) && lines.length) chunks.pop();
    while (chunks.length) {
      const l = len(chunks[chunks.length - 1]);
      if (curLen + l <= room) {
        cur.push(chunks.pop());
        curLen += l;
      } else break;
    }
    if (chunks.length && len(chunks[chunks.length - 1]) > room) {
      const spaceLeft = room < 1 ? 1 : room - curLen;
      const chunk = [...chunks[chunks.length - 1]];
      cur.push(chunk.slice(0, spaceLeft).join(''));
      chunks[chunks.length - 1] = chunk.slice(spaceLeft).join('');
      curLen = cur.reduce((n, c) => n + len(c), 0);
    }
    if (cur.length && blank(cur[cur.length - 1])) {
      curLen -= len(cur[cur.length - 1]);
      cur = cur.slice(0, -1);
    }
    if (cur.length) lines.push(indent + cur.join(''));
  }
  return lines;
}

/* HelpFormatter's tidying of text: every run of ASCII white space as one space, the ends stripped. */
const tidy = (text) => strip(text.replace(/[ \t\n\r\f\v]+/g, ' '));

/* HelpFormatter.format_help() of the pieces `parts`: runs of blank lines as one, one newline at the end. */
function finish(parts) {
  const text = parts.filter(Boolean).join('');
  return text ? `${text.replace(/\n\n\n+/g, '\n\n').replace(/^\n+|\n+$/g, '')}\n` : '';
}

class ArgAction {
  constructor(o) {
    this.option_strings = o.option_strings || [];
    this.dest = o.dest;
    this.nargs = o.nargs === undefined ? null : o.nargs;
    this.const = o.const === undefined ? null : o.const;
    this.default = o.default === undefined ? null : o.default;
    this.choices = o.choices === undefined ? null : o.choices;
    this.required = Boolean(o.required);
    this.help = o.help === undefined ? null : o.help;
    this.metavar = o.metavar === undefined ? null : o.metavar;
    this.call = o.call || null;
    this.subactions = o.subactions || null;
  }

  /* The names it takes, a parser map's keys. */
  choiceList() {
    return this.choices instanceof Map ? [...this.choices.keys()] : this.choices;
  }
}

/* _get_action_name(): how an error names an argument. */
function actionName(a) {
  if (a === null) return null;
  if (a.option_strings.length) return a.option_strings.join('/');
  if (a.metavar !== null && a.metavar !== SUPPRESS) return a.metavar;
  if (a.dest !== null && a.dest !== SUPPRESS) return a.dest;
  if (a.choices !== null && a.choiceList().length) return `{${a.choiceList().join(',')}}`;
  return null;
}

class ArgumentError extends Error {
  constructor(action, message) {
    const name = actionName(action);
    super(name === null ? message : `argument ${name}: ${message}`);
    this.name = 'ArgumentError';
  }
}

/* The metavar an argument is shown with. */
function metavarOf(a, fallback) {
  if (a.metavar !== null) return a.metavar;
  if (a.choices !== null) return `{${a.choiceList().join(',')}}`;
  return fallback;
}

/* _format_args(): the argument part of an argument's usage. */
function formatArgs(a, fallback) {
  const m = metavarOf(a, fallback);
  if (a.nargs === null) return m;
  if (a.nargs === OPTIONAL) return `[${m}]`;
  if (a.nargs === ZERO_OR_MORE) return `[${m} ...]`;
  if (a.nargs === ONE_OR_MORE) return `${m} [${m} ...]`;
  if (a.nargs === REMAINDER) return '...';
  if (a.nargs === PARSER) return `${m} ...`;
  if (a.nargs === SUPPRESS) return '';
  return Array(a.nargs).fill(m).join(' ');
}

/* _format_action_invocation(): how an argument is named in the help. */
function invocation(a) {
  if (!a.option_strings.length) return metavarOf(a, a.dest);
  if (a.nargs === 0) return a.option_strings.join(', ');
  const args = formatArgs(a, a.dest.toUpperCase());
  return a.option_strings.map((o) => `${o} ${args}`).join(', ');
}

/* _format_actions_usage(). */
function actionsUsage(actions) {
  const parts = [];
  for (const a of actions) {
    if (a.help === SUPPRESS) continue;
    if (!a.option_strings.length) parts.push(formatArgs(a, a.dest));
    else {
      let part = a.nargs === 0 ? a.option_strings[0] : `${a.option_strings[0]} ${formatArgs(a, a.dest.toUpperCase())}`;
      if (!a.required) part = `[${part}]`;
      parts.push(part);
    }
  }
  return strip(parts.join(' ').replace(/([[(]) /g, '$1').replace(/ ([\])])/g, '$1').replace(/[[(] *[\])]/g, ''));
}

/* _format_usage(): "usage: " (or `prefix`) and the usage of `actions`, wrapped to `width`. */
function formatUsage(prog, actions, prefix, width) {
  let usage;
  if (!actions.length) usage = prog;
  else {
    const optionals = actions.filter((a) => a.option_strings.length);
    const positionals = actions.filter((a) => !a.option_strings.length);
    usage = [prog, actionsUsage([...optionals, ...positionals])].filter(Boolean).join(' ');
    const textWidth = width;
    if (cpLength(prefix) + cpLength(usage) > textWidth) {
      const partRe = /\(.*?\)+(?=\s|$)|\[.*?\]+(?=\s|$)|\S+/g;
      const optParts = actionsUsage(optionals).match(partRe) || [];
      const posParts = actionsUsage(positionals).match(partRe) || [];
      const getLines = (parts, indent, pre = null) => {
        const lines = [];
        let line = [];
        let lineLen = pre !== null ? cpLength(pre) - 1 : indent.length - 1;
        for (const part of parts) {
          if (lineLen + 1 + cpLength(part) > textWidth && line.length) {
            lines.push(indent + line.join(' '));
            line = [];
            lineLen = indent.length - 1;
          }
          line.push(part);
          lineLen += cpLength(part) + 1;
        }
        if (line.length) lines.push(indent + line.join(' '));
        if (pre !== null) lines[0] = lines[0].slice(indent.length);
        return lines;
      };
      let lines;
      if (cpLength(prefix) + cpLength(prog) <= 0.75 * textWidth) {
        const indent = ' '.repeat(cpLength(prefix) + cpLength(prog) + 1);
        if (optParts.length) lines = [...getLines([prog, ...optParts], indent, prefix), ...getLines(posParts, indent)];
        else if (posParts.length) lines = getLines([prog, ...posParts], indent, prefix);
        else lines = [prog];
      } else {
        const indent = ' '.repeat(cpLength(prefix));
        lines = getLines([...optParts, ...posParts], indent);
        if (lines.length > 1) lines = [...getLines(optParts, indent), ...getLines(posParts, indent)];
        lines = [prog, ...lines];
      }
      usage = lines.join('\n');
    }
  }
  return `${prefix}${usage}\n\n`;
}

/* The regular expression of the strings an argument takes, in the pattern of 'A' (argument), 'O' (option) and '-'
   (the "--" after which everything is an argument). */
function nargsPattern(a) {
  const opt = a.option_strings.length > 0;
  if (a.nargs === null) return opt ? '([A])' : '(-*A-*)';
  if (a.nargs === OPTIONAL) return opt ? '(A?)' : '(-*A?-*)';
  if (a.nargs === ZERO_OR_MORE) return opt ? '(A*)' : '(-*[A-]*)';
  if (a.nargs === ONE_OR_MORE) return opt ? '(A+)' : '(-*A[A-]*)';
  if (a.nargs === REMAINDER) return opt ? '([AO]*)' : '(.*)';
  if (a.nargs === PARSER) return opt ? '(A[AO]*)' : '(-*A[-AO]*)';
  if (a.nargs === SUPPRESS) return opt ? '()' : '(-*)';
  return opt ? `([AO]{${a.nargs}})` : `((?:-*A){${a.nargs}}-*)`;
}

/* A negative number, as argparse tells one from an option (\d of any script; $ also before a final newline). */
const NEGATIVE_NUMBER = /^-\p{Nd}+\n?$|^-\p{Nd}*\.\p{Nd}+\n?$/u;

/* An ArgumentParser of the kinds of argument this command has, which parses, explains itself and fails as argparse
   does. Its output goes to `io` (main's), set when it parses. */
class ArgParser {
  constructor(prog, description = null) {
    this.prog = prog;
    this.description = description;
    this.actions = [];
    this.positionals = [];
    this.optionals = [];
    this.optionMap = new Map();
    this.io = null;
    this.addAction({
      option_strings: ['-h', '--help'], dest: SUPPRESS, default: SUPPRESS, nargs: 0, help: 'show this help message and exit',
      call: (parser) => {
        const text = parser.format_help();
        if (text) parser.io.out(text);
        throw new SystemExit(0);
      },
    });
  }

  addAction(o) {
    const a = new ArgAction(o);
    this.actions.push(a);
    (a.option_strings.length ? this.optionals : this.positionals).push(a);
    for (const s of a.option_strings) this.optionMap.set(s, a);
    return a;
  }

  /* add_argument(name, nargs=, choices=, help=, action="store" or "store_true"). */
  add_argument(name, { nargs = null, choices = null, help = null, action = 'store' } = {}) {
    if (!name.startsWith('-')) {
      return this.addAction({
        dest: name, nargs, choices, help, required: ![OPTIONAL, ZERO_OR_MORE, REMAINDER, SUPPRESS].includes(nargs),
        call: (parser, ns, values) => { ns[name] = values; },
      });
    }
    const dest = name.replace(/^-+/, '').replace(/-/g, '_');
    if (action === 'store_true') {
      return this.addAction({ option_strings: [name], dest, nargs: 0, const: true, default: false, help,
        call: (parser, ns) => { ns[dest] = true; } });
    }
    return this.addAction({ option_strings: [name], dest, nargs, choices, help, call: (parser, ns, values) => { ns[dest] = values; } });
  }

  /* add_subparsers(dest=); `required` set on what it returns. Its parsers are named "<this usage> <name>". */
  add_subparsers(dest) {
    const prefix = strip(finish([formatUsage(this.prog, this.positionals.slice(), '', terminalColumns() - 2)]));
    const map = new Map();
    const choicesActions = [];
    const action = this.addAction({
      dest, nargs: PARSER, choices: map, help: null, subactions: choicesActions,
      call: (parser, ns, values) => {
        const [name, ...rest] = values;
        ns[dest] = name;
        const sub = map.get(name);
        sub.io = parser.io;
        const [subns, extras] = sub.parse_known_args(rest);
        for (const k of Object.keys(subns)) ns[k] = subns[k];
        if (extras.length) {
          if (!hasOwn(ns, UNRECOGNIZED)) ns[UNRECOGNIZED] = [];
          ns[UNRECOGNIZED].push(...extras);
        }
      },
    });
    action.add_parser = (name, { help = null } = {}) => {
      const p = new ArgParser(`${prefix} ${name}`);
      if (help !== null) choicesActions.push(new ArgAction({ dest: name, metavar: name, help }));
      map.set(name, p);
      return p;
    };
    return action;
  }

  format_usage() {
    return finish([formatUsage(this.prog, this.actions, 'usage: ', terminalColumns() - 2)]);
  }

  format_help() {
    const width = terminalColumns() - 2;
    const maxHelpPosition = Math.min(24, Math.max(width - 20, 4));
    const groups = [['positional arguments', this.positionals], ['options', this.optionals]];
    let maxLength = 0;
    for (const [, acts] of groups) {
      for (const a of acts) {
        if (a.help === SUPPRESS) continue;
        maxLength = Math.max(maxLength, cpLength(invocation(a)) + 2, ...(a.subactions || []).map((s) => cpLength(invocation(s)) + 4));
      }
    }
    const formatAction = (a, indent) => {
      const helpPosition = Math.min(maxLength + 2, maxHelpPosition);
      const helpWidth = Math.max(width - helpPosition, 11);
      const actionWidth = helpPosition - indent - 2;
      let header = invocation(a);
      let indentFirst = 0;
      if (!truthy(a.help)) header = `${' '.repeat(indent)}${header}\n`;
      else if (cpLength(header) <= actionWidth) header = `${' '.repeat(indent)}${header}${' '.repeat(actionWidth - cpLength(header))}  `;
      else {
        header = `${' '.repeat(indent)}${header}\n`;
        indentFirst = helpPosition;
      }
      const parts = [header];
      if (truthy(a.help) && strip(a.help)) {
        const lines = wrap(tidy(a.help), helpWidth);
        parts.push(`${' '.repeat(indentFirst)}${lines[0]}\n`);
        for (const line of lines.slice(1)) parts.push(`${' '.repeat(helpPosition)}${line}\n`);
      } else if (!header.endsWith('\n')) parts.push('\n');
      for (const s of a.subactions || []) parts.push(formatAction(s, indent + 2));
      return parts.join('');
    };
    const parts = [formatUsage(this.prog, this.actions, 'usage: ', width)];
    if (this.description !== null) parts.push(`${wrap(tidy(this.description), Math.max(width, 11)).join('\n')}\n\n`);
    for (const [title, acts] of groups) {
      const body = acts.filter((a) => a.help !== SUPPRESS).map((a) => formatAction(a, 2)).join('');
      if (body) parts.push(`\n${title}:\n${body}\n`);
    }
    return finish(parts);
  }

  error(message) {
    this.io.err(this.format_usage());
    this.io.err(`${this.prog}: error: ${message}\n`);
    throw new SystemExit(2);
  }

  parse_args(args, io) {
    this.io = io;
    const [ns, extras] = this.parse_known_args(args);
    if (extras.length) this.error(`unrecognized arguments: ${extras.join(' ')}`);
    return ns;
  }

  parse_known_args(args) {
    const ns = {};
    for (const a of this.actions) if (a.dest !== SUPPRESS && !hasOwn(ns, a.dest) && a.default !== SUPPRESS) ns[a.dest] = a.default;
    let extras;
    try {
      extras = this.parseKnown([...args], ns);
    } catch (e) {
      if (e instanceof ArgumentError) this.error(e.message);
      throw e;
    }
    if (hasOwn(ns, UNRECOGNIZED)) {
      extras.push(...ns[UNRECOGNIZED]);
      delete ns[UNRECOGNIZED];
    }
    return [ns, extras];
  }

  /* _get_option_tuples(): every option `s` can be a prefix of, as [action, option string, separator, explicit value]. */
  optionTuples(s) {
    const out = [];
    if (s[0] === '-' && s[1] === '-') {
      let [prefix, sep, explicit] = partition(s, '=');
      if (!sep) sep = explicit = null;
      for (const [o, a] of this.optionMap) if (o.startsWith(prefix)) out.push([a, o, sep, explicit]);
    } else if (s[0] === '-') {
      let [prefix, sep, explicit] = partition(s, '=');
      if (!sep) sep = explicit = null;
      const short = s.slice(0, 2);
      const shortExplicit = s.slice(2);
      for (const [o, a] of this.optionMap) {
        if (o === short) out.push([a, o, '', shortExplicit]);
        else if (o.startsWith(prefix)) out.push([a, o, sep, explicit]);
      }
    } else throw new ArgumentError(null, `unexpected option string: ${s}`);
    return out;
  }

  /* _parse_optional(): null for an argument, else the options it can be ([null, s, null, null] for one not known). */
  parseOptional(s) {
    if (!s) return null;
    if (s[0] !== '-') return null;
    if (this.optionMap.has(s)) return [[this.optionMap.get(s), s, null, null]];
    if (s.length === 1) return null;
    const [o, sep, explicit] = partition(s, '=');
    if (sep && this.optionMap.has(o)) return [[this.optionMap.get(o), o, sep, explicit]];
    const tuples = this.optionTuples(s);
    if (tuples.length) return tuples;
    if (NEGATIVE_NUMBER.test(s)) return null;
    if (s.includes(' ')) return null;
    return [[null, s, null, null]];
  }

  matchArgument(a, pattern) {
    const m = new RegExp(`^${nargsPattern(a)}`).exec(pattern);
    if (!m) {
      const said = { null: 'expected one argument', [OPTIONAL]: 'expected at most one argument', [ONE_OR_MORE]: 'expected at least one argument' };
      const key = a.nargs === null ? 'null' : a.nargs;
      throw new ArgumentError(a, hasOwn(said, key) ? said[key] : `expected ${a.nargs} argument${a.nargs === 1 ? '' : 's'}`);
    }
    return m[1].length;
  }

  matchPartial(actions, pattern) {
    for (let i = actions.length; i > 0; i -= 1) {
      const m = new RegExp(`^${actions.slice(0, i).map(nargsPattern).join('')}`).exec(pattern);
      if (m) {
        const result = m.slice(1).map((g) => g.length);
        if (m[0].length < pattern.length && pattern[m[0].length] === 'O') while (result.length && !result[result.length - 1]) result.pop();
        return result;
      }
    }
    return [];
  }

  checkValue(a, value) {
    const choices = a.choiceList();
    if (choices !== null && !choices.includes(value)) {
      throw new ArgumentError(a, `invalid choice: ${reprStr(pyStr(value))} (choose from ${choices.join(', ')})`);
    }
  }

  getValues(a, strings) {
    if (!strings.length && a.nargs === ZERO_OR_MORE && !a.option_strings.length) {
      if (a.default !== null) {
        this.checkValue(a, a.default);
        return a.default;
      }
      return strings;
    }
    if (strings.length === 1 && (a.nargs === null || a.nargs === OPTIONAL)) {
      this.checkValue(a, strings[0]);
      return strings[0];
    }
    if (a.nargs === REMAINDER) return strings.slice();
    if (a.nargs === PARSER) {
      this.checkValue(a, strings[0]);
      return strings.slice();
    }
    if (a.nargs === SUPPRESS) return SUPPRESS;
    for (const v of strings) this.checkValue(a, v);
    return strings.slice();
  }

  /* _parse_known_args(): the arguments in `argStrings` taken into `ns`, those it did not know returned. */
  parseKnown(argStrings, ns) {
    const optionIndices = new Map();
    const patternParts = [];
    for (let i = 0; i < argStrings.length; i += 1) {
      if (argStrings[i] === '--') {
        patternParts.push('-');
        for (i += 1; i < argStrings.length; i += 1) patternParts.push('A');
        break;
      }
      const tuples = this.parseOptional(argStrings[i]);
      if (tuples === null) patternParts.push('A');
      else {
        optionIndices.set(i, tuples);
        patternParts.push('O');
      }
    }
    const pattern = patternParts.join('');
    const seen = new Set();
    const takeAction = (a, strings, optionString = null) => {
      seen.add(a);
      const values = this.getValues(a, strings);
      if (values !== SUPPRESS) a.call(this, ns, values, optionString);
    };
    const extras = [];

    const consumeOptional = (startIndex) => {
      const tuples = optionIndices.get(startIndex);
      if (tuples.length > 1) {
        throw new ArgumentError(null, `ambiguous option: ${argStrings[startIndex]} could match ${tuples.map((t) => t[1]).join(', ')}`);
      }
      let [action, optionString, sep, explicit] = tuples[0];
      const actionTuples = [];
      let stop;
      for (;;) {
        if (action === null) {
          extras.push(argStrings[startIndex]);
          return startIndex + 1;
        }
        if (explicit !== null) {
          const count = this.matchArgument(action, 'A');
          if (count === 0 && optionString[1] !== '-' && explicit !== '') {
            const first = [...explicit][0];
            if (sep || first === '-') throw new ArgumentError(action, `ignored explicit argument ${reprStr(explicit)}`);
            actionTuples.push([action, [], optionString]);
            const ch = optionString[0];
            optionString = ch + first;
            if (this.optionMap.has(optionString)) {
              action = this.optionMap.get(optionString);
              explicit = explicit.slice(first.length);
              if (!explicit) sep = explicit = null;
              else if (explicit[0] === '=') {
                sep = '=';
                explicit = explicit.slice(1);
              } else sep = '';
            } else {
              extras.push(ch + explicit);
              stop = startIndex + 1;
              break;
            }
          } else if (count === 1) {
            stop = startIndex + 1;
            actionTuples.push([action, [explicit], optionString]);
            break;
          } else throw new ArgumentError(action, `ignored explicit argument ${reprStr(explicit)}`);
        } else {
          const start = startIndex + 1;
          const count = this.matchArgument(action, pattern.slice(start));
          stop = start + count;
          actionTuples.push([action, argStrings.slice(start, stop), optionString]);
          break;
        }
      }
      for (const [a, strings, o] of actionTuples) takeAction(a, strings, o);
      return stop;
    };

    let positionals = this.positionals.slice();
    const consumePositionals = (startIndex) => {
      const counts = this.matchPartial(positionals, pattern.slice(startIndex));
      for (let k = 0; k < counts.length; k += 1) {
        const a = positionals[k];
        const n = counts[k];
        const strings = argStrings.slice(startIndex, startIndex + n);
        if (a.nargs === PARSER) {
          if (pattern[startIndex] === '-') strings.splice(strings.indexOf('--'), 1);
        } else if (a.nargs !== REMAINDER) {
          const at = pattern.indexOf('-', startIndex);
          if (at >= 0 && at < startIndex + n) strings.splice(strings.indexOf('--'), 1);
        }
        startIndex += n;
        takeAction(a, strings);
      }
      positionals = positionals.slice(counts.length);
      return startIndex;
    };

    const indices = [...optionIndices.keys()];
    const maxOptionIndex = indices.length ? Math.max(...indices) : -1;
    let startIndex = 0;
    while (startIndex <= maxOptionIndex) {
      const next = Math.min(...indices.filter((i) => i >= startIndex));
      if (startIndex !== next) {
        const end = consumePositionals(startIndex);
        if (end > startIndex) {
          startIndex = end;
          continue;
        }
        startIndex = end;
      }
      if (!optionIndices.has(startIndex)) {
        extras.push(...argStrings.slice(startIndex, next));
        startIndex = next;
      }
      startIndex = consumeOptional(startIndex);
    }
    const stopIndex = consumePositionals(startIndex);
    extras.push(...argStrings.slice(stopIndex));

    const required = this.actions.filter((a) => !seen.has(a) && a.required).map(actionName);
    if (required.length) throw new ArgumentError(null, `the following arguments are required: ${required.join(', ')}`);
    return extras;
  }
}

/* The command line's parser. */
function parser() {
  const p = new ArgParser('resources.js', 'Register files, folders and worktrees this conversation made on this machine, '
    + 'so that Agent Tower can offer to remove them with the conversation.');
  p.add_argument('plan', { help: 'this conversation\'s plan file, as given at the top of the injected block' });
  const actions = p.add_subparsers('action');
  actions.required = true;
  const a = actions.add_parser('add', { help: 'register a path that exists now' });
  a.add_argument('path');
  a.add_argument('--kind', { choices: KINDS, help: 'file or dir, guessed when left out; a worktree must say worktree' });
  a.add_argument('--note', { help: 'a few words on what it is' });
  const d = actions.add_parser('drop', { help: 'stop registering a path; it stays on disk' });
  d.add_argument('path');
  actions.add_parser('list', { help: 'the paths this conversation has registered' });
  const s = actions.add_parser('share', { help: 'register paths for another conversation too' });
  s.add_argument('key', { help: 'the other conversation\'s key, as in a plan\'s awaits' });
  s.add_argument('paths', { nargs: ZERO_OR_MORE, help: 'the registered paths to share; all of them when none is given' });
  s.add_argument('--move', { action: 'store_true', help: 'hand them over: they leave this conversation\'s registration' });
  return p;
}

/* What a script that is not given an io writes through: this process's own output. */
const PROCESS_IO = { out: (t) => { fs.writeSync(1, String(t)); }, err: (t) => { fs.writeSync(2, String(t)); } };

function main(argv = process.argv.slice(2), io = null) {
  const out = io || PROCESS_IO;
  const args = parser().parse_args(argv, out);
  try {
    out.out(`${run(args)}\n`);
  } catch (e) {
    if (e instanceof Refused) {
      out.err(`${e.message}\n`);
      return e.status;
    }
    if (isOSError(e)) {
      out.err(`Nothing was changed: ${oserrorText(e)}\n`);
      return 1;
    }
    throw e;
  }
  return 0;
}

module.exports = {
  A, CLAUDE_SOURCE, PLAN_NAME, canonical_source, conversation_key, key_parts, now_stamp, own_key, plan_lock, settings,
  write_atomic, FORMAT, KINDS, MAX_NOTE, GIT_SECONDS, Refused, path_refused, chat_home, registry_dir, file_for, own_file,
  normal, real, within, git, worktree_of, scratch_parts, refuse_place, check_kind, load, writable, EXACT_IN_JS, id_text,
  save, held, switched_off, OFF, find, add, drop, describe, list_them, share, run, main,
};

if (require.main === module) run_cli(main);
