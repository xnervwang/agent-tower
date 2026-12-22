// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/schedule-task.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Agent Tower's scheduled tasks for this conversation: a prompt Agent Tower sends to it at the times the task names.
 *
 * run-node is Agent Tower's Node launcher, <home>/.agent-tower/bin/run-node (run-node.cmd on Windows;
 * src/node-launcher.js), which runs this file with the Node.js VS Code ships:
 *
 *     run-node schedule-task.js create [<plugin data directory>] <<'EOF'
 *     {"name": "...", "prompt": "...", "every_minutes": 30}
 *     EOF
 *     run-node schedule-task.js list [<plugin data directory>]
 *     run-node schedule-task.js update [<plugin data directory>] <<'EOF'
 *     {"id": "<task id>", "prompt": "..."}
 *     EOF
 *     run-node schedule-task.js delete [<plugin data directory>] <<'EOF'
 *     {"id": "<task id>"}
 *     EOF
 *
 * The parameters are one JSON object on standard input, the same as the schedule_* tools of the other agents take:
 * create takes name, prompt, one of every_minutes, cron (five fields) and at (YYYY-MM-DDTHH:MM), and may take tz (an IANA
 * zone; the user's when left out), catch_up, expires_in_days (seven when left out, at most 30) and max_run_minutes;
 * update takes id, may take revision, and changes the ones it gives; delete takes id. Give them in a here-document on the
 * script's own line, as above: Agent Tower's background host reads the command back from this conversation to confirm
 * that it made the request, and does nothing for one it cannot find there.
 *
 * Run from a Claude Code conversation: its session id comes from the variable plan_agent.SELF_ENV names. The plugin data
 * directory, when given, is where the script reads the extension's settings (config.json); the tools are off while it
 * says scheduleTools is not true. Prints scheduling.describe() of the answer, and exits 0 when it was done, 1 when it was
 * not, 2 when the command was wrongly used.
 *
 * The parameters are read as Python's json reads them (plan_common's read_payload()): NaN and Infinity are numbers, and a
 * number written with a fraction or an exponent stays a float, so the request carries them as they were given.
 */
const fs = require('fs');
const path = require('path');
const tty = require('tty');

const { run_cli } = require('./pycompat');
const A = require('./plan_agent');
const { data_dir, read_payload, settings, utf8_output } = require('./plan_common');
const scheduling = require('./scheduling');

const WINDOWS = process.platform === 'win32';

/* The commands of the help above, printed when the command is wrongly used. */
const USAGE = [
  "    run-node schedule-task.js create [<plugin data directory>] <<'EOF'",
  '    {"name": "...", "prompt": "...", "every_minutes": 30}',
  '    EOF',
  '    run-node schedule-task.js list [<plugin data directory>]',
  "    run-node schedule-task.js update [<plugin data directory>] <<'EOF'",
  '    {"id": "<task id>", "prompt": "..."}',
  '    EOF',
  "    run-node schedule-task.js delete [<plugin data directory>] <<'EOF'",
  '    {"id": "<task id>"}',
  '    EOF',
].join('\n');

/* An error Python's UTF-8 codec raises, which JavaScript has no class for. */
class UnicodeEncodeError extends Error {
  constructor(message) { super(message); this.name = 'UnicodeEncodeError'; }
}

/* The characters str.strip() takes off, those str.isspace() is true for: wider than String.prototype.trim()'s. */
const ONLY_SPACE = /^[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]*$/u;

/* Whether `v` is what json.loads gives as a dict: a plain object (a float it read is a PyFloat, an object too). */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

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

/* os.path.isabs(p): a leading slash on POSIX; on Windows (ntpath) a separator after the drive, or a \\?\ path. */
function isabs(p) {
  if (!WINDOWS) return p.startsWith('/');
  if (p.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(p)[1];
  return rest.length > 0 && '\\/'.includes(rest[0]);
}

/* `text` as print() writes it in UTF-8: a lone surrogate raises UnicodeEncodeError before anything is written. */
function encodable(text) {
  const chars = [...text];
  const lone = (ch) => ch.length === 1 && ch.charCodeAt(0) >= 0xd800 && ch.charCodeAt(0) <= 0xdfff;
  const at = chars.findIndex(lone);
  if (at < 0) return text;
  let end = at + 1;
  while (end < chars.length && lone(chars[end])) end += 1;
  const hex = chars[at].charCodeAt(0).toString(16).padStart(4, '0');
  throw new UnicodeEncodeError(end - at === 1
    ? `'utf-8' codec can't encode character '\\u${hex}' in position ${at}: surrogates not allowed`
    : `'utf-8' codec can't encode characters in position ${at}-${end - 1}: surrogates not allowed`);
}

/* The reader's zone the extension wrote for tell-time-zone.js, or "". */
function reader_zone(directory) {
  try {
    return require(path.join(__dirname, 'tell-time-zone.js')).reported_zone(directory);
  } catch (_) {
    return '';
  }
}

/* The io run_cli gives, for a caller that gives none. */
const DEFAULT_IO = {
  env: process.env,
  stdin: () => { try { return fs.readFileSync(0, 'utf8'); } catch (_) { return ''; } },
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* Runs the command line `argv` (its words after the script) with `io`; the exit status returned. */
function main(argv = process.argv.slice(2), io = DEFAULT_IO) {
  const env = (io && io.env) || process.env;
  const print = (text) => io.out(`${encodable(String(text))}\n`);
  utf8_output();
  const args = argv;
  if (!args.length || !scheduling.OPS.includes(args[0]) || args.length > 2 || (args.length === 2 && !isabs(args[1]))) {
    print(USAGE);
    return 2;
  }
  const op = args[0];
  const directory = args.length === 2 ? args[1] : data_dir();
  if (!scheduling.on(settings(directory))) {
    print(scheduling.OFF);
    return 1;
  }
  const text = tty.isatty(0) ? '' : String(io.stdin());
  let call;
  if (ONLY_SPACE.test(text)) call = {};
  else {
    try {
      /* read_payload() is json.loads of the text its io gives. */
      call = read_payload({ stdin: () => text });
    } catch (e) {
      if (!(e && e.name === 'JSONDecodeError')) throw e;
      print('Not done: the parameters are not JSON. Give them as one JSON object in a here-document.');
      return 2;
    }
  }
  if (!isDict(call) || (op !== 'list' && !Object.keys(call).length)) {
    print('Not done: give the parameters as one JSON object in a here-document.');
    return 2;
  }
  const session = env[A.SELF_ENV];
  const caller = scheduling.caller_key(A.SOURCE_ID, session === undefined ? '' : session);
  if (!caller) {
    print(`Not done: ${A.SELF_ENV} is not set, so this was not run from a ${A.AGENT} conversation.`);
    return 1;
  }
  const got = scheduling.request(op, caller, call, { via: 'command', zone: op === 'create' ? reader_zone(directory) : '', env });
  print(scheduling.describe(got, op));
  return scheduling.succeeded(got) ? 0 : 1;
}

module.exports = { USAGE, reader_zone, main };

if (require.main === module) run_cli(main);
