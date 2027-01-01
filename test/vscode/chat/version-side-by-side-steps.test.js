// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The side-by-side window steps, outside a window: lib/version-side-by-side.js and lib/version-builds-side-by-side.js
 * each run two steps (their STEPS), each step a file of its own that passes its name, on a VS Code of its own, named in
 * the table of steps that name the package's build and in the feature of its file, one of them taking the pictures.
 * version-side-by-side-close closes window A only after the released build's pass has made the Python record again and
 * B's log says the copy keeps it, the line it waits for being one the build logs, and its wait ends PASS_WAIT_MS after
 * B opened. A step that has closed window A closes none of A's conversations as it ends.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vsbs = require('./lib/version-side-by-side');
const builds = require('./lib/version-builds-side-by-side');
const chatSteps = require('./lib/steps');
const full = require('../lib/full-plan');

const ROOT = path.join(__dirname, '..', '..', '..');
const LIBS = [['version-side-by-side', vsbs.STEPS, 'version-side-by-side'], ['version-builds-side-by-side', builds.STEPS, 'version-side-by-side-builds']];

test('each step of the two files is a step of its own file that passes its name, on a VS Code of its own', () => {
  const names = [];
  for (const [lib, steps, feature] of LIBS) {
    for (const [step, at] of Object.entries(steps)) {
      const s = chatSteps.STEPS[step];
      assert.ok(s && !s.inline && s.onlyPicked && s.runs.includes('fake'), `${step} is a step of its own file, on the fake backend, run only where it is named`);
      const text = fs.readFileSync(path.join(chatSteps.DIR, `${step}.js`), 'utf8');
      assert.ok(text.includes(`require('../lib/${lib}').run(`) && text.includes(`'${step}'),`), `${step}'s file runs lib/${lib}.js for itself`);
      assert.ok(full.BUILD_ID.includes(step), `${step} is among the steps that name the package's build`);
      names.push(...(lib === 'version-side-by-side' ? [at.own, `${at.own}-new`] : [`${at.own}-a`, `${at.own}-b`]));
    }
    const f = JSON.parse(fs.readFileSync(path.join(__dirname, 'features', `${feature}.json`), 'utf8'));
    assert.deepEqual(f.steps, Object.keys(steps), `the feature ${feature} lists the steps of lib/${lib}.js`);
  }
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], 'no two of them share a VS Code or a window name');
  assert.deepEqual(Object.values(vsbs.STEPS).map((x) => [x.part, x.shot]), [['watch', true], ['close', false]], 'one step of lib/version-side-by-side.js watches both windows and takes its picture, the other closes A');
  assert.deepEqual(Object.values(builds.STEPS).map((x) => x.part), ['watch', 'reload']);
  const seconds = Object.values(builds.STEPS).map((x) => x.second);
  assert.equal(new Set(seconds).size, seconds.length, 'each step of lib/version-builds-side-by-side.js makes its second package in a folder of its own');
});

test('the line version-side-by-side-close waits for is one the build under test logs', () => {
  const text = fs.readFileSync(path.join(ROOT, 'chat', 'src', 'host', 'claude-work-plan.js'), 'utf8');
  const line = /rewritten: `([^`]*)`/.exec(text);
  assert.ok(line && vsbs.KEEPS.test(line[1]), `chat/src/host/claude-work-plan.js saidPython says ${line ? line[1] : 'nothing for rewritten'}`);
});

/* A home and user data folder with window B's chat log, and what closeOlder() is given: `record` makes this machine's
   Python record in Claude Code's copy, `keeps` puts KEEPS's line in B's log. */
function closing({ record, keeps, bOpenedAt = Date.now() }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsbs-close-'));
  const home = path.join(dir, 'home');
  const user = path.join(dir, 'user');
  const logs = path.join(user, 'logs', '20270101T000000', 'window2', 'exthost', 'xnervwang.agent-tower');
  fs.mkdirSync(logs, { recursive: true });
  const bLog = path.join(logs, 'Agent Tower Chat.log');
  fs.writeFileSync(bLog, ['2027-01-01 00:00:00.000 [info] activated 9.9.9, build nocommit.1',
    ...(keeps ? ['2027-01-01 00:10:00.000 [info] Claude Code work plan: the copy keeps the machines\' Python records that a window of an earlier build still rewrites, until nothing has rewritten them for 2 hours'] : [])].join('\n'));
  const copy = path.join(home, '.agent-tower', 'marketplace', 'claude');
  const pythons = path.join(copy, 'agent-work-plan', 'hooks', 'pythons');
  fs.mkdirSync(pythons, { recursive: true });
  if (record) fs.writeFileSync(path.join(pythons, 'linux-0000'), '{}');
  const checks = [];
  const waits = [];
  let closed = false;
  const a = { call: async () => { closed = true; return true; }, page: { isClosed: () => closed } };
  /* Each wait tries its test once: what it waits for is already there, or it never comes. */
  const until = async (fn, ms) => { waits.push(ms); return (await fn()) || null; };
  const t = { check: (ok, name) => { checks.push([!!ok, name]); return !!ok; }, until, sleep: async () => {}, msg: (w) => `version-side-by-side-close: ${w}`,
    a, homes: { home }, user, bLog, bOpenedAt, roots: [dir], rel: (p) => p, copies: [copy], users: [], report: {} };
  return { t, checks, waits, closed: () => closed, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const PASSES = 'version-side-by-side-close: before A closes, the released build\'s pass has made this machine\'s Python record in Claude Code\'s copy again, and B\'s log says the copy keeps it';

test('version-side-by-side-close closes A once the Python record is made again and B\'s log says the copy keeps it', async () => {
  const c = closing({ record: true, keeps: true });
  try {
    await vsbs.closeOlder(c.t);
    assert.deepEqual(c.checks, [[true, PASSES], [true, 'version-side-by-side-close: window A closes, and B goes on'],
      [true, 'version-side-by-side-close: once A is gone, in the first minute B puts each copy of the plugin in place at most once'],
      [true, 'version-side-by-side-close: and after it neither the plugin\'s copies nor the user\'s configuration files are written']]);
    assert.ok(c.closed(), 'A is asked to close');
    assert.ok(c.waits[0] <= vsbs.PASS_WAIT_MS && c.waits[0] > vsbs.PASS_WAIT_MS - 60000, `the wait for both passes ends PASS_WAIT_MS after B opened (${c.waits[0]} ms)`);
  } finally { c.done(); }
});

test('the wait for both passes fails without the record, or without B\'s line, and ends when B opened PASS_WAIT_MS ago', async () => {
  for (const [what, o] of [['no record', { record: false, keeps: true }], ['no line in B\'s log', { record: true, keeps: false }]]) {
    const c = closing(o);
    try {
      await vsbs.closeOlder(c.t);
      assert.deepEqual(c.checks[0], [false, PASSES], what);
    } finally { c.done(); }
  }
  const late = closing({ record: true, keeps: true, bOpenedAt: Date.now() - vsbs.PASS_WAIT_MS - 1000 });
  try {
    await vsbs.closeOlder(late.t);
    assert.equal(late.waits[0], 0, 'a wait begun after its end takes no more time');
  } finally { late.done(); }
});

test('a step that has closed window A closes none of A\'s conversations as it ends', () => {
  const opened = [{ id: 'one' }];
  assert.deepEqual(vsbs.leftOpen(opened, { page: { isClosed: () => true } }), []);
  assert.equal(vsbs.leftOpen(opened, { page: { isClosed: () => false } }), opened);
  assert.equal(vsbs.leftOpen(opened, null), opened);
  assert.match(String(vsbs.run), /for \(const c of leftOpen\(opened, a\)\)/, 'run() ends through leftOpen()');
});
