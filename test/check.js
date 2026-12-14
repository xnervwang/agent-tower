// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The whole suite, with no dependencies. Run it after every change:
 *
 *   node test/check.js            every part
 *   node test/check.js answers    only the parts whose file name contains "answers"
 *
 * Each file in test/parts/ is one subject and runs in file-name order. A part exports a function taking the shared
 * harness (ok, bad, note, eq, tmp, root, wait, claudeData); a part that cannot run here says so with note() rather than passing
 * silently, and the count of those is printed with the total.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
let passed = 0, failures = 0, skipped = 0;
const pass = (msg) => { passed++; console.log('  ok    ' + msg); };
const bad = (msg) => { failures++; console.log('  FAIL  ' + msg); };
const note = (msg) => { skipped++; console.log('  note  ' + msg); };
/* Where the function calling this one was itself called, as a path under the repository and a line. */
const callSite = () => {
  const frame = (new Error().stack || '').split('\n')[3] || '';
  const m = frame.match(/\(?([^()\s]+):(\d+):\d+\)?$/);
  return m ? `${path.relative(root, m[1]).split(path.sep).join('/')}:${m[2]}` : frame.trim();
};
/* ok() records a check the part has already decided, so it takes the message alone. A condition given to it, in place
   of the message or before it, would pass whatever it holds, so such a call fails and names where it was made. */
const ok = (...args) => {
  if (args.length === 1 && typeof args[0] === 'string') { pass(args[0]); return; }
  const given = args.map((a) => (typeof a === 'string' ? JSON.stringify(a.slice(0, 120)) : typeof a)).join(', ');
  bad(`ok() takes one message string but was given (${given}) at ${callSite()}`);
};
const eq = (got, want, msg) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) pass(msg); else bad(`${msg}: got ${g}, want ${w}`);
};
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-work-plan-check-')));
/* Nothing a check runs may reach the real home folder: the shared folder (src/files.js) and every other path derived
   from the home folder point into the scratch folder. */
process.env.AGENT_WORK_PLAN_HOME = path.join(scratch, 'shared-home');
/* OpenCode's id in use is read from that folder, unless the chat pages set it for the process. */
delete process.env.AGENT_TOWER_OPENCODE_ID;
process.env.HOME = process.env.USERPROFILE = path.join(scratch, 'home');
fs.mkdirSync(process.env.HOME, { recursive: true });
/* Folders derived from the home folder follow it, and what the real home folder holds of Agent Tower's is compared at
   the end. */
const realHome = require('./lib/real-home');
realHome.isolate();
const realBefore = realHome.snapshot();
let n = 0;
/** A fresh empty directory for one check, removed with the rest when the suite ends. */
const tmp = (name = 'd') => { const d = path.join(scratch, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/* Makes the work plan plugin's data folder in Claude Code's configuration folder `config`, where Claude Code's plans
   are. Its name is read from shared/plugin/hooks/claude_data.py. */
const claudeRule = fs.readFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.py'), 'utf8');
const claudeName = (constant) => claudeRule.match(new RegExp(`^${constant} = "([^"]+)"$`, 'm'))[1];
const claudeData = (config) => {
  const d = path.join(config, 'plugins', 'data', claudeName('NAME'));
  fs.mkdirSync(d, { recursive: true });
  return d;
};
claudeData.names = { name: claudeName('NAME') };

const only = process.argv[2] || '';
(async () => {
  const dir = path.join(__dirname, 'parts');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort()) {
    if (only && !f.includes(only)) continue;
    console.log(`\n── ${f.replace(/\.js$/, '')}`);
    try {
      await require(path.join(dir, f))({ ok, bad, note, eq, tmp, root, wait, claudeData });
    } catch (e) {
      bad(`${f} threw: ${e && e.stack || e}`);
    }
  }
  if (!only) {
    console.log('\n── the real home folder');
    const touched = realHome.changed(realBefore);
    if (touched) bad(`the run changed the real home folder: ${touched}`);
    else ok('the run left ~/.agent-tower and Claude Code\'s plugin entries in the real home folder as they were');
  }
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (_) { /* left for the OS */ }
  console.log(`\n${passed} passed, ${failures} failed, ${skipped} could not run here`);
  process.exit(failures ? 1 : 0);
})();
