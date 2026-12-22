// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/retitle.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Rename the conversation that runs this command, or note a new title to suggest to the user.
 *
 *   <launcher> retitle.js [--asked] [DATA_DIR] <<'EOF'
 *   New title
 *   EOF
 *   <launcher> retitle.js --suggest [DATA_DIR] <<'EOF'
 *   New title
 *   Why the title should change, on one or more lines
 *   EOF
 *
 * <launcher> is the Node launcher plan_common.launcher() names.
 *
 * The conversation is the one the agent names in plan_agent.SELF_ENV, so a conversation can rename only itself.
 *
 * Without --suggest the new title is standard input, and plan_common.check_title refuses it while the user's title
 * stands, within a day of the last rename by the conversation or a supervisor, for a width over
 * plan_common.TITLE_WIDTH, and for a date, a percentage or a word about progress. With --asked, for a rename the user
 * asked for in this turn, only the width counts, and the window renames only when the user's latest message in the
 * conversation came shortly before. Then plan_common.request_retitle asks the window. Prints what came of it, and exits
 * 0 when the title was changed and 1 when it was not.
 *
 * --suggest renames nothing. It records the title and the reason in this conversation's titling record
 * (plan_common.note_suggestion), and says to put the suggestion to the user once. The title is checked by its words
 * alone, and is refused when it is the current title or was suggested already. Exits 0 when it was recorded and 1 when
 * it was not.
 */
const fs = require('fs');
const os = require('os');

const { PyFloat, run_cli } = require('./pycompat');

const planPath = require('./plan_path');

const IMPORTED = ['AGENT', 'SELF_ENV', 'data_dir', 'note_suggestion', 'read_title', 'request_retitle', 'title_fault',
  'title_plan', 'title_rule', 'utc_minute', 'utf8_output'];
/* A name the module does not have fails the require, as a missing name fails a Python import. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  AGENT, SELF_ENV, data_dir, note_suggestion, read_title, request_retitle, title_fault, title_plan, title_rule,
  utc_minute, utf8_output,
} = planPath;

const SAID = {
  done: 'Renamed: the conversation is now titled %(title)r.',
  refused: 'Not renamed: %(reason)s.',
  failed: 'Not renamed: %(reason)s.',
  untaken: 'Not renamed: %(reason)s. The title changes only through a VS Code window that shows %(agent)s '
    + 'conversations.',
  unclear: 'Unclear whether it was renamed: %(reason)s.',
};
// Added to a refusal while the user's title stands.
const SUGGEST = ' Record the suggestion first with retitle.js --suggest, the title on the first line and the reason '
  + 'after it.';
const NOTED = 'Not renamed: "%s" is kept as a suggestion. Put it to the user in your reply with the reason. If they '
  + 'agree, run retitle.js --asked with it.';
const NOTED_AGAIN = 'Not noted: "%s" was already suggested at %s; do not bring it up again.';
const BOTH = 'Not renamed: --asked and --suggest cannot be used together.';
const FLAGS = Object.freeze(['--asked', '--suggest']);
const USAGE = 'usage: retitle.js [--asked | --suggest] [DATA_DIR] < title (with --suggest, the reason on the lines '
  + 'after it)';

/* Where the script writes and what it reads when main() is not given an io (pycompat run_cli gives one). */
const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* ── Python's str methods ── */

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

/* " ".join(s.split()). */
function collapse(s) {
  const out = [];
  let word = '';
  for (const c of s) {
    if (isSpace(c)) {
      if (word) out.push(word);
      word = '';
    } else word += c;
  }
  if (word) out.push(word);
  return out.join(' ');
}

/* s.splitlines(): split at every line boundary Python knows, with no empty last line after a final one. */
const LINE_BREAK = /\r\n|[\n\r\u000b\u000c\u001c\u001d\u001e\u0085\u2028\u2029]/;
function splitlines(s) {
  const out = s.split(LINE_BREAK);
  if (out[out.length - 1] === '') out.pop();
  return out;
}

/* repr() of a str: in single quotes, or double ones when it holds a single quote and no double one; what
   str.isprintable() refuses written as an escape. */
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
const hex = (n, width) => n.toString(16).padStart(width, '0');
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

/* `template` % (args...): each %s in turn replaced by the next of `args`. */
function percent(template, ...args) {
  let i = -1;
  return template.replace(/%s/g, () => {
    i += 1;
    return String(args[i]);
  });
}

/* `template` % mapping: %(name)s replaced by str() of mapping[name], %(name)r by its repr(). */
function percentNamed(template, mapping) {
  return template.replace(/%\((\w+)\)([sr])/g, (all, name, conversion) => {
    const value = String(mapping[name]);
    return conversion === 'r' ? reprStr(value) : value;
  });
}

/* ── OSError as Python words it ── */

/* The C library's words for an error code, which str() of an OSError gives. */
const STRERROR = {
  EPERM: 'Operation not permitted', ENOENT: 'No such file or directory', EINTR: 'Interrupted system call',
  EIO: 'Input/output error', ENXIO: 'No such device or address', EBADF: 'Bad file descriptor',
  EAGAIN: 'Resource temporarily unavailable', ENOMEM: 'Cannot allocate memory', EACCES: 'Permission denied',
  EBUSY: 'Device or resource busy', EEXIST: 'File exists', EXDEV: 'Invalid cross-device link', ENODEV: 'No such device',
  ENOTDIR: 'Not a directory', EISDIR: 'Is a directory', EINVAL: 'Invalid argument',
  ENFILE: 'Too many open files in system', EMFILE: 'Too many open files', ETXTBSY: 'Text file busy',
  EFBIG: 'File too large', ENOSPC: 'No space left on device', EROFS: 'Read-only file system', EMLINK: 'Too many links',
  ENAMETOOLONG: 'File name too long', ENOTEMPTY: 'Directory not empty', ELOOP: 'Too many levels of symbolic links',
  ESTALE: 'Stale file handle', EDQUOT: 'Disk quota exceeded', ENOTSUP: 'Operation not supported',
  EOPNOTSUPP: 'Operation not supported',
};
/* Where macOS's C library words them differently. */
const STRERROR_DARWIN = {
  ENXIO: 'Device not configured', EBUSY: 'Resource busy', EXDEV: 'Cross-device link', ESTALE: 'Stale NFS file handle',
  EDQUOT: 'Disc quota exceeded', EOPNOTSUPP: 'Operation not supported on socket',
};
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* str() of `e` when it is what Python raises as an OSError: an error of Node's file system calls, or one plan_common
   has already worded as Python's ("[Errno 17] File exists: 'path'"); null for any other error. */
function os_error_str(e) {
  if (!e || typeof e.code !== 'string' || typeof e.errno !== 'number' || !own(os.constants.errno, e.code)) return null;
  const message = String(e.message);
  if (message.startsWith('[Errno ')) return message;
  const words = (process.platform === 'darwin' && own(STRERROR_DARWIN, e.code) && STRERROR_DARWIN[e.code])
    || (own(STRERROR, e.code) && STRERROR[e.code]) || e.code;
  let out = `[Errno ${os.constants.errno[e.code]}] ${words}`;
  if (typeof e.path === 'string') out += `: ${reprStr(e.path)}`;
  if (typeof e.path === 'string' && typeof e.dest === 'string') out += ` -> ${reprStr(e.dest)}`;
  return out;
}

/* ── The command ── */

/* data_dir() for the script's arguments `args`: plan_common reads them from the command line as Python's reads
   sys.argv, so the command line holds `args` while it looks. */
function data_dir_of(args) {
  const saved = process.argv;
  process.argv = [...saved.slice(0, require.main ? 2 : 1), ...args];
  try {
    return data_dir();
  } finally {
    process.argv = saved;
  }
}

/* Records the first of `lines` as a title to suggest for conversation `session`, the rest as the reason, and says what
   came of it on `io`. Returns the exit status. */
function suggest(session, directory, lines, io = DEFAULT_IO) {
  const print = (text) => io.out(`${text}\n`);
  const title = lines.length ? collapse(lines[0]) : '';
  const why = strip(lines.slice(1).join('\n'));
  if (!title) {
    print('Not noted: nothing on standard input.');
    return 1;
  }
  if (!why) {
    print('Not noted: give the reason on the lines after the title.');
    return 1;
  }
  const fault = title_fault(title);
  if (fault) {
    print(`Not noted: ${fault}.`);
    return 1;
  }
  const plan = title_plan(session, directory);
  const record = read_title(plan);
  const was = record ? record.title : '';
  if (collapse(was) === title) {
    print(`Not noted: "${title}" is the title already.`);
    return 1;
  }
  let earlier;
  try {
    earlier = note_suggestion(plan, session, was, title, why, { latest: false });
  } catch (e) {
    const said = os_error_str(e);
    if (said === null) throw e;
    print(`Not noted: the titling record could not be written (${said}).`);
    return 1;
  }
  if (earlier) {
    const at = earlier.at instanceof PyFloat ? earlier.at.value : earlier.at;
    print(percent(NOTED_AGAIN, title, at ? utc_minute(earlier.at) : 'an unrecorded time'));
    return 1;
  }
  print(percent(NOTED, title));
  return 0;
}

function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  const print = (text) => io.out(`${text}\n`);
  const env = (io && io.env) || process.env;
  utf8_output();
  const flags = argv.filter((a) => a.startsWith('--'));
  if (flags.some((f) => !FLAGS.includes(f))) {
    print(USAGE);
    return 2;
  }
  if (new Set(flags).size > 1) {
    print(BOTH);
    return 2;
  }
  const args = argv.filter((a) => !a.startsWith('--'));
  const asked = flags.includes('--asked');
  const suggesting = flags.includes('--suggest');
  const done = suggesting ? 'noted' : 'renamed';
  if (!SELF_ENV) {
    print(`Not ${done}: ${AGENT} does not say which conversation runs a command; use the set_title tool instead.`);
    return 1;
  }
  const session = typeof env[SELF_ENV] === 'string' ? env[SELF_ENV] : '';
  if (!session) {
    print(`Not ${done}: ${AGENT} does not say which conversation runs this command (${SELF_ENV} is not set).`);
    return 1;
  }
  const directory = data_dir_of(args);
  const text = strip(io.stdin());
  if (suggesting) return suggest(session, directory, splitlines(text), io);
  const got = request_retitle(session, text, { directory, via: 'command', asked });
  const said = percentNamed(own(SAID, got.outcome) ? SAID[got.outcome] : SAID.failed, { ...got, agent: AGENT });
  const rule = asked ? null : title_rule(read_title(title_plan(session, directory)));
  print(said + (got.outcome === 'refused' && rule && rule[0] === 'user' ? SUGGEST : ''));
  return got.outcome === 'done' ? 0 : 1;
}

module.exports = { SAID, SUGGEST, NOTED, NOTED_AGAIN, BOTH, FLAGS, USAGE, suggest, main };

if (require.main === module) run_cli(main);
