// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Runs several of the shared hook scripts on one event in one Node process.
 *
 *   run-hooks.js <plans folder> [--key <key>] <script>... < event.json
 *
 * The Agent Tower plugin calls this on a user message and after a compaction, for the work plan, the time-zone note,
 * the reply-image note, the note on a message from another conversation and the skill search note together, instead
 * of starting a process once for each. A script is named as the plugin has always named it (inject-work-plan.py) or by
 * its Node file (inject-work-plan.js); both run <name>.js beside this file. Each script's main(argv, io) runs as if the
 * script had been started on its own: it gets the plans folder as its first argument and the event on standard input,
 * and what it writes is taken as its answer. steward is the exception: for a conversation the user picked as a
 * supervisor it runs as `steward.js --key <key> <plans folder>` and writes plain text, not a hook answer.
 * Writes {"texts": {"<script>": "<its additionalContext, or empty>"}}, keyed by the names as the caller gave them; a
 * script that is missing, fails or says nothing gives "". This file is the plugin's own, not one of the scripts copied
 * from Agent Tower.
 *
 * A script runs from a fresh load of its own file each time, as Python's run-hooks.py loaded it; the modules it
 * requires are loaded once for the process.
 */
const fs = require('fs');
const path = require('path');

const { SystemExit, json_dumps, json_loads, run_cli } = require('./pycompat');

const HERE = __dirname;

/* Only these may be named: each reads one event and writes one hook answer. */
const ALLOWED = ['inject-work-plan.py', 'resume-work-plan.py', 'tell-time-zone.py', 'tell-reply-images.py', 'tell-message-from.py',
  'tell-skill-search.py'];
const STEWARD = 'steward.py';

/* The name a script has on the list above: its .py name, for one given by its .js name. */
const listed = (name) => (name.endsWith('.js') ? `${name.slice(0, -3)}.py` : name);

/* What str.strip() takes off: the characters str.isspace() accepts, which include \x1c-\x1f and \x85 and leave out
   \ufeff. */
function isSpace(c) {
  return (c >= 0x09 && c <= 0x0d) || (c >= 0x1c && c <= 0x20) || c === 0x85 || c === 0xa0 || c === 0x1680
    || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000;
}

/* s.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && isSpace(s.charCodeAt(i))) i += 1;
  while (j > i && isSpace(s.charCodeAt(j - 1))) j -= 1;
  return s.slice(i, j);
}

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* os.path.isfile(file). */
function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch (_) { return false; }
}

/* The answer of script `name` to event `payload` (its text), run with `plans` as its first argument; `io` is this
   process's, whose environment the script gets and to whose standard error it writes. */
function run_one(name, payload, plans, key = '', io = null) {
  const own = listed(name);
  const file = path.join(HERE, `${own.slice(0, -3)}.js`);
  const plain = own === STEWARD;
  if ((!ALLOWED.includes(own) && !(plain && key)) || !isFile(file)) return '';
  const out = [];
  const argv = plain ? ['--key', key, plans] : [plans];
  const sub = {
    argv,
    env: io ? io.env : process.env,
    stdin: () => payload,
    out: (t) => { out.push(String(t)); },
    err: (t) => { if (io) io.err(t); else process.stderr.write(String(t)); },
  };
  try {
    const resolved = require.resolve(file);
    delete require.cache[resolved];
    require(resolved).main(argv, sub);
  } catch (e) {
    if (!(e instanceof SystemExit)) {
      sub.err(`${name} failed: ${e && e.message !== undefined ? e.message : e}\n`);
      return '';
    }
  }
  const text = strip(out.join(''));
  if (!text || plain) return text;
  let said;
  try {
    const answer = json_loads(text);
    if (!isDict(answer)) return '';
    const hook = Object.prototype.hasOwnProperty.call(answer, 'hookSpecificOutput') ? answer.hookSpecificOutput : {};
    if (!isDict(hook)) return '';
    said = hook.additionalContext;
  } catch (_) {
    return '';
  }
  return typeof said === 'string' ? said : '';
}

function main(argv, io) {
  if (argv.length < 1) return 2;
  const plans = argv[0];
  let names = argv.slice(1);
  let key = '';
  if (names[0] === '--key') {
    key = names.length > 1 ? names[1] : '';
    names = names.slice(2);
  }
  const payload = io.stdin();
  const texts = {};
  for (const name of names) texts[name] = run_one(name, payload, plans, key, io);
  io.out(`${json_dumps({ texts })}\n`);
  return 0;
}

module.exports = { ALLOWED, STEWARD, run_one, main };

if (require.main === module) run_cli(main);
