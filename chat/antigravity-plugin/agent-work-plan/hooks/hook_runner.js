// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/hook_runner.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Runs several hook scripts on one event in one Node process, and prints one answer for them all.
 *
 * An extension registers its own entry script as the command for each event. The entry script calls main() with a table
 * from event name to the scripts to run, in order, each with the seconds it may take:
 *
 *     hook_runner.main({ Stop: [['nudge-work-plan.js', 30], ...], ... }, 'claude', { io })
 *
 * Each script runs as if it had been started on its own, as `<script> <data directory>` with the event on standard input:
 * it is loaded as a new module object, its main(argv, io) is called (pycompat.js) and the one JSON object it writes with
 * io.out() is its answer; what main returns is the status it would exit with on its own, and is not read. The modules it
 * requires, such as plan_common, are loaded once and kept for the scripts after it. Afterwards process.argv, the
 * environment and the current directory are put back as they were. A script that is missing, fails to load, throws or
 * throws SystemExit is reported in one line on standard error and counts as silent, and the scripts after it still run.
 *
 * The budget is the time the host allows the command, by default the sum of the scripts' seconds. Before a script starts,
 * if what is left of the budget falls short of the seconds it may take by more than GRACE, it and the scripts after it
 * are skipped and named on standard error: the host would kill the process part way, and every answer would be lost
 * with it.
 *
 * The answers are merged by the rules of the host the entry names (HOSTS):
 *   - each additionalContext, joined by a blank line in the scripts' order, under one hookSpecificOutput named for the
 *     event;
 *   - any decision "block" makes the answer a block, its reasons joined by a blank line. Where the host reads no
 *     additionalContext beside a block (Codex's Stop), the contexts are added to the reason after them;
 *   - each systemMessage, joined by a line break.
 * Anything else in an answer, such as a permissionDecision or a decision other than "block", is left out and named on
 * standard error: a hook that decides whether a call may run stays a command of its own.
 *
 * Every function that reads or writes the standard streams takes `io` in its options: { argv, env, stdin, out, err } as
 * run_cli gives a script, this process's own when it is left out. A script's io shares the runner's env and err; its
 * stdin is the event and its out is the answer collected. A script's code outside main() has no io, and what it writes
 * there is not part of its answer.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SystemExit, json_dumps, json_loads, py_float, run_cli } = require('./pycompat');

// Per host, the events where a block carries no additionalContext beside it, so the contexts go into the reason.
// Claude Code reads both on every event; Codex and Antigravity read only decision and reason on Stop.
const HOSTS = { claude: { context_in_reason: [] }, codex: { context_in_reason: ['Stop'] }, antigravity: { context_in_reason: ['Stop'] } };
const HOOKS = __dirname;
const KNOWN = ['hookSpecificOutput', 'decision', 'reason', 'systemMessage'];
// A script's seconds are only an allowance. With the budget at their sum, an event that runs one script would otherwise
// always start it with a little less than that.
const GRACE = 0.5;

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const get = (o, k) => (has(o, k) ? o[k] : undefined);
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* An exception of one of Python's own classes: `name` is the class name a caller and a message show. */
function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

// The characters str.strip() removes: those str.isspace() accepts, which include \x1c-\x1f and \x85 and not \ufeff.
const EDGES = /^[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;
const strip = (s) => s.replace(EDGES, '');

// The characters repr() writes escaped: those str.isprintable() refuses, every one of these categories but the space.
const UNPRINTABLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;
const hex = (n, width) => n.toString(16).padStart(width, '0');

/* repr() of a string, with Python's choice of quote and its escapes. */
function reprStr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === q || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += `\\x${hex(c, 2)}`;
    else if (c < 0x7f || !UNPRINTABLE.test(ch)) out += ch;
    else if (c <= 0xff) out += `\\x${hex(c, 2)}`;
    else if (c <= 0xffff) out += `\\u${hex(c, 4)}`;
    else out += `\\U${hex(c, 8)}`;
  }
  return out + q;
}

/* repr() of a value read from JSON. A number that is a safe integer is taken for an int and any other for a float:
   once read, JSON's 2 and 2.0 are one number. */
function repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return Number.isSafeInteger(v) ? String(v) : json_dumps(py_float(v));
  if (typeof v === 'string') return reprStr(v);
  if (Array.isArray(v)) return `[${v.map(repr).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${repr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str() of a value: a string as it is, anything else as repr() writes it. */
const pyStr = (v) => (typeof v === 'string' ? v : repr(v));

/* The class name of what a script threw, as a caller of it would name it. */
function classOf(e) {
  if (e === null || typeof e !== 'object') return typeof e;
  if (e.name && e.name !== 'Error') return String(e.name);
  return (e.constructor && e.constructor.name) || 'Error';
}

/* The message of what a script threw, on one line: a require() that found no module adds the modules that required it
   on lines of their own. */
function messageOf(e) {
  if (e === null || typeof e !== 'object' || !('message' in e)) return String(e);
  const text = String(e.message);
  return e.code === 'MODULE_NOT_FOUND' ? text.split('\n')[0] : text;
}

/* time.monotonic(): seconds from a clock that only goes forward. */
function monotonic() {
  const [s, ns] = process.hrtime();
  return s + ns / 1e9;
}

/* This process's own standard streams and environment, for a caller that gives no io. Its stdin is the bytes, so that
   main() decodes them as strictly as Python does. */
function processIo() {
  return {
    env: process.env,
    stdin: () => fs.readFileSync(0),
    out: (t) => { fs.writeSync(1, String(t)); },
    err: (t) => { fs.writeSync(2, String(t)); },
  };
}

/* `b` joined to folder `a` as os.path.join does: an absolute `b` stands for itself, and nothing is normalized. */
function join(a, b) {
  if (process.platform === 'win32') return path.win32.isAbsolute(b) ? b : path.win32.join(a, b);
  if (b.startsWith('/')) return b;
  return !a || a.endsWith('/') ? a + b : `${a}/${b}`;
}

/* Whether `file` is a regular file, following links, as os.path.isfile. */
function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch (_) { return false; }
}

/* Whether environment `env` still holds exactly what `saved` does. */
function sameEnv(env, saved) {
  const keys = Object.keys(env);
  if (keys.length !== Object.keys(saved).length) return false;
  return keys.every((k) => has(saved, k) && saved[k] === env[k]);
}

function say(line, { io = null } = {}) {
  try {
    (io || processIo()).err(`hook_runner: ${line}\n`);
  } catch (_) {
    /* nowhere to say it */
  }
}

/**
 * Runs the script at `file` as `<file> <args>`, with `payload` (bytes or text) on standard input. What it wrote with
 * io.out(), or null when it failed.
 */
function run_script(file, payload, args, { io = null } = {}) {
  const own = io || processIo();
  const env = own.env || process.env;
  const savedArgv = process.argv;
  const savedEnv = { ...env };
  let cwd;
  try {
    cwd = process.cwd();
  } catch (_) {
    cwd = null;
  }
  const out = [];
  const name = path.basename(file);
  const resolved = path.resolve(file);
  const kept = require.cache[resolved];
  try {
    const text = Buffer.isBuffer(payload) || payload instanceof Uint8Array ? Buffer.from(payload).toString('utf8') : String(payload);
    const argv = [...args];
    process.argv = [process.argv[0], file, ...args];
    const scriptIo = { argv, env, stdin: () => text, out: (t) => { out.push(String(t)); }, err: (t) => own.err(t) };
    // A new module object for each run, as if the script were started on its own; whatever held this file before keeps
    // its own.
    delete require.cache[resolved];
    let mod;
    try {
      mod = require(resolved);
    } finally {
      if (kept) require.cache[resolved] = kept;
      else delete require.cache[resolved];
    }
    if (mod === null || mod === undefined || mod.main === undefined) {
      const stem = path.basename(name, path.extname(name)).replace(/[^\p{L}\p{N}_]/gu, '_');
      throw pyError('AttributeError', `module 'hook_${stem}' has no attribute 'main'`);
    }
    mod.main(argv, scriptIo);
    return out.join('');
  } catch (e) {
    if (e instanceof SystemExit || (e && e.name === 'SystemExit')) say(`${name} exited (${pyStr(e.code)}); its answer is left out`, { io: own });
    else say(`${name} failed: ${classOf(e)}: ${messageOf(e)}`, { io: own });
  } finally {
    process.argv = savedArgv;
    if (!sameEnv(env, savedEnv)) {
      for (const k of Object.keys(env)) delete env[k];
      Object.assign(env, savedEnv);
    }
    if (cwd !== null) {
      try {
        process.chdir(cwd);
      } catch (_) {
        /* the folder is gone */
      }
    }
  }
  return null;
}

/* The JSON object a script printed, or null. */
function answer_of(text) {
  const t = strip(text || '');
  if (!t) return null;
  let value;
  try {
    value = json_loads(t);
  } catch (e) {
    if (e instanceof SyntaxError) return null;
    throw e;
  }
  return isDict(value) ? value : null;
}

/* Merges `answers`, [[script name, answer]], into one by the rules of `host`; {} when there is nothing to say. */
function merge(answers, event, host, { io = null } = {}) {
  const contexts = [];
  let reasons = [];
  const messages = [];
  let block = false;
  for (const [name, answer] of answers) {
    for (const key of Object.keys(answer)) {
      if (!KNOWN.includes(key)) say(`${name}: ${key} is left out`, { io });
    }
    const specific = get(answer, 'hookSpecificOutput');
    if (isDict(specific)) {
      for (const key of Object.keys(specific)) {
        if (key !== 'hookEventName' && key !== 'additionalContext') say(`${name}: hookSpecificOutput.${key} is left out`, { io });
      }
      const context = get(specific, 'additionalContext');
      if (typeof context === 'string' && strip(context)) contexts.push(strip(context));
    }
    if (get(answer, 'decision') === 'block') {
      block = true;
      const reason = get(answer, 'reason');
      if (typeof reason === 'string' && strip(reason)) reasons.push(strip(reason));
    } else if (has(answer, 'decision')) {
      say(`${name}: decision ${repr(answer.decision)} is left out`, { io });
    }
    const message = get(answer, 'systemMessage');
    if (typeof message === 'string' && strip(message)) messages.push(strip(message));
  }
  const out = {};
  if (block) {
    out.decision = 'block';
    if (!has(HOSTS, host)) throw pyError('KeyError', repr(host));
    if (HOSTS[host].context_in_reason.includes(event)) {
      reasons = reasons.concat(contexts);
      contexts.length = 0;
    }
    if (reasons.length) out.reason = reasons.join('\n\n');
  }
  if (contexts.length) out.hookSpecificOutput = { hookEventName: event, additionalContext: contexts.join('\n\n') };
  if (messages.length) out.systemMessage = messages.join('\n');
  return out;
}

/**
 * Runs `scripts` in order on `payload` (bytes or text) for `event` and returns their merged answer. Each script is
 * [file name in `folder`, seconds]; `budget` is the seconds the host allows, by default the sum of the scripts' seconds.
 */
function run(payload, event, scripts, host, { args = [], budget = null, folder = HOOKS, clock = monotonic, io = null } = {}) {
  if (!has(HOSTS, host)) throw pyError('ValueError', `unknown host ${repr(host)}`);
  const list = [...scripts];
  let allowed = budget;
  if (allowed === null || allowed === undefined) allowed = list.reduce((sum, [, seconds]) => sum + seconds, 0);
  const start = clock();
  const answers = [];
  for (let i = 0; i < list.length; i += 1) {
    const [name, seconds] = list[i];
    if (allowed - (clock() - start) + GRACE < seconds) {
      say(`out of time; skipped ${list.slice(i).map(([n]) => n).join(', ')}`, { io });
      break;
    }
    const file = join(folder, name);
    if (!isFile(file)) {
      say(`${name} is not in ${folder}`, { io });
      continue;
    }
    const answer = answer_of(run_script(file, payload, args, { io }));
    if (answer && Object.keys(answer).length) answers.push([name, answer]);
  }
  return merge(answers, event, host, { io });
}

/**
 * Called by an extension's own entry script, which runs as `<entry> [<data directory>]` with the event on standard
 * input. `table` maps an event name (hook_event_name) to [[script file name, seconds]]; `host` is "claude", "codex" or
 * "antigravity". `argv` is the command line with the entry first, as sys.argv; left out, the arguments are io.argv
 * (the entry's arguments as run_cli gives them), or with no io this process's.
 */
function main(table, host, { argv = null, budget = null, folder = HOOKS, io = null } = {}) {
  const own = io || processIo();
  let args;
  if (argv !== null && argv !== undefined) args = [...argv].slice(1);
  else if (io && Array.isArray(io.argv)) args = [...io.argv];
  else args = process.argv.slice(2);
  let payload;
  let event;
  try {
    payload = own.stdin();
    const text = typeof payload === 'string' ? payload : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(payload);
    const value = json_loads(text);
    if (!isDict(value)) return 0;
    event = get(value, 'hook_event_name');
  } catch (_) {
    return 0;
  }
  const scripts = typeof event === 'string' ? get(table, event) : null;
  if (!scripts || !scripts.length) return 0;
  const out = run(payload, event, scripts, host, { args, budget, folder, io: own });
  if (Object.keys(out).length) own.out(`${json_dumps(out)}\n`);
  return 0;
}

function selftest({ io = null } = {}) {
  const own = io || processIo();
  const failures = [];
  const check = (label, cond) => {
    own.out(`${cond ? 'PASS ' : 'FAIL '}${label}\n`);
    if (!cond) failures.push(label);
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp'));
  const pycompat = JSON.stringify(path.join(HOOKS, 'pycompat.js'));
  const scripts = {
    'context.js': "const shared = require('./hr_shared');\n"
      + 'shared.seen.push(process.argv.slice(2));\n'
      + 'exports.main = (argv, io) => {\n'
      + '  const event = JSON.parse(io.stdin());\n'
      + "  io.out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'X', additionalContext: 'A ' + event.say } }) + '\\n');\n"
      + '  return 0;\n'
      + '};\n',
    'meddles.js': "require('./hr_shared');\n"
      + 'exports.main = (argv, io) => {\n'
      + "  argv.push('extra');\n"
      + "  process.argv.push('extra');\n"
      + "  io.env.HOOK_RUNNER_SELFTEST = 'set';\n"
      + '  process.chdir(__dirname);\n'
      + '  io.stdin = null;\n'
      + "  io.out('not JSON\\n');\n"
      + '};\n',
    'raises.js': "class ValueError extends Error {}\nexports.main = () => { throw new ValueError('broken'); };\n",
    'exits.js': `const { SystemExit } = require(${pycompat});\n`
      + "exports.main = (argv, io) => { io.out('{\"systemMessage\": \"lost\"}\\n'); throw new SystemExit(3); };\n",
    'broken.js': "require('no_such_module_here');\n",
    'blocks.js': "exports.main = (argv, io) => { io.out(JSON.stringify({ decision: 'block', reason: 'R1' }) + '\\n'); };\n",
    'both.js': 'exports.main = (argv, io) => {\n'
      + "  io.out(JSON.stringify({ decision: 'block', reason: 'R2', systemMessage: 'M',\n"
      + "    hookSpecificOutput: { hookEventName: 'Stop', additionalContext: 'C' } }) + '\\n');\n"
      + '};\n',
    'guard.js': 'exports.main = (argv, io) => {\n'
      + "  io.out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny' } }) + '\\n');\n"
      + '};\n',
    'hr_shared.js': 'exports.seen = [];\n',
  };
  const shared = path.join(tmp, 'hr_shared.js');
  try {
    for (const [name, body] of Object.entries(scripts)) fs.writeFileSync(path.join(tmp, name), body, 'utf8');
    const data = path.join(tmp, 'data');
    const payload = Buffer.from(json_dumps({ hook_event_name: 'Stop', say: 'hello' }), 'utf8');
    let said = [];
    const quiet = { env: own.env || process.env, err: (t) => { said.push(String(t)); } };
    const before = [[...process.argv], { ...process.env }, process.cwd()];
    const got = run(payload, 'Stop', ['context.js', 'meddles.js', 'raises.js', 'exits.js', 'broken.js', 'missing.js', 'context.js', 'guard.js',
      'blocks.js', 'both.js'].map((n) => [n, 5]), 'claude', { args: [data], folder: tmp, io: quiet });
    const lines = said.join('').split('\n').filter((l) => l);
    check('a script that throws, exits, fails to load or is missing does not stop the ones after it', got.reason === 'R1\n\nR2');
    check("the contexts are joined in the scripts' order, under one hookSpecificOutput named for the event",
      same(got.hookSpecificOutput, { hookEventName: 'Stop', additionalContext: 'A hello\n\nA hello\n\nC' }));
    check('each script gets the data directory as its argument, and a module two scripts require is loaded once',
      same(require(shared).seen, [[data], [data]]));
    check('output that is not JSON, and the output of a script that exits, are left out', got.systemMessage === 'M');
    check('each failure is one line on standard error, naming the script',
      ['raises.js failed: ValueError: broken', 'exits.js exited (3)', 'broken.js failed:', 'missing.js is not in',
        'guard.js: hookSpecificOutput.permissionDecision is left out'].every((s) => lines.some((l) => l.includes(s)))
      && lines.every((l) => l.startsWith('hook_runner: ')));
    check('process.argv, the environment and the current directory are put back',
      same([[...process.argv], { ...process.env }, process.cwd()], before));
    const codex = run(payload, 'Stop', [['context.js', 5], ['blocks.js', 5], ['both.js', 5]], 'codex', { args: [data], folder: tmp, io: quiet });
    check("Codex's Stop carries the contexts at the end of the reason",
      same(codex, { decision: 'block', reason: 'R1\n\nR2\n\nA hello\n\nC', systemMessage: 'M' }));
    const claude = run(payload, 'Stop', [['context.js', 5], ['blocks.js', 5]], 'claude', { args: [data], folder: tmp, io: quiet });
    check("Claude Code's keeps them beside the block",
      same(claude, { decision: 'block', reason: 'R1', hookSpecificOutput: { hookEventName: 'Stop', additionalContext: 'A hello' } }));
    said = [];
    check('when no script answers, the answer is {}', same(run(payload, 'Stop', [['raises.js', 5]], 'codex', { args: [data], folder: tmp, io: quiet }), {}));
    check("and with the budget equal to the sum of the scripts' seconds, the first one runs", !said.join('').includes('out of time'));

    const times = [0, 0, 7, 12];
    said = [];
    const late = run(payload, 'Stop', [['blocks.js', 5], ['context.js', 5], ['both.js', 5]], 'claude',
      { args: [data], folder: tmp, clock: () => times.shift(), io: quiet });
    check('a script that needs more of the budget than is left is skipped, and so are those after it',
      late.reason === 'R1' && (late.hookSpecificOutput || {}).additionalContext === 'A hello'
      && said.join('').includes('out of time; skipped both.js'));
  } finally {
    delete require.cache[shared];
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (failures.length) {
    own.out(`${failures.length} checks failed\n`);
    return 1;
  }
  own.out('all checks pass\n');
  return 0;
}

module.exports = { HOSTS, HOOKS, KNOWN, GRACE, say, run_script, answer_of, merge, run, main, selftest };

if (require.main === module) run_cli((argv, io) => (argv[0] === '--selftest' ? selftest({ io }) : 0));
