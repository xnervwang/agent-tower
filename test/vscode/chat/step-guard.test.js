// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A step of the chat window test that throws (lib/step-guard.js): it fails as a check of its own and the run goes on
   to the steps after it, unless the window is gone. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { caught, guarded, guardSteps } = require('./lib/step-guard');
const stepFilter = require('./lib/steps');

const RUN = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');

test('caught() hands a step\'s error to onThrow, and throws it on with the window gone', async () => {
  const told = [];
  const opts = (gone) => ({ gone: () => gone, onThrow: async (e) => { told.push(e.message); } });
  await caught(new Error('frame.click: Timeout 30000ms exceeded'), opts(false));
  assert.deepStrictEqual(told, ['frame.click: Timeout 30000ms exceeded']);
  await assert.rejects(caught(new Error('Target page, context or browser has been closed'), opts(true)), /has been closed/);
  assert.deepStrictEqual(told, ['frame.click: Timeout 30000ms exceeded']);
});

test('each step written out in run.js but the base step has its code in a try that hands what it throws to stopped()', () => {
  const lines = RUN.split('\n');
  const inline = Object.values(stepFilter.STEPS).filter((s) => s.inline && !stepFilter.BASE.includes(s.name)).map((s) => s.name);
  assert.ok(inline.length > 20, `run.js writes out its steps: ${inline.length}`);
  const bare = [];
  for (const name of inline) {
    const at = lines.findIndex((l) => l.includes(`step('${name}'))`));
    const l = at < 0 ? '' : lines[at];
    if (/\) try \{ .* \} catch \(e\) \{ await stopped\(e\); \}$/.test(l)) continue;
    const indent = (/^\s*/.exec(l) || [''])[0];
    const end = l.endsWith(') try {') ? lines.findIndex((x, i) => i > at && (x === `${indent}}` || x.startsWith(`${indent}} `))) : -1;
    if (end < 0 || lines[end] !== `${indent}} catch (e) { await stopped(e); }`) bare.push(`${name}: ${l.trim() || 'no step line'}`);
  }
  assert.deepStrictEqual(bare, []);
  for (const name of stepFilter.BASE) assert.ok(!new RegExp(`step\\('${name}'\\)\\)? try`).test(RUN), `${name} makes the conversation the others need, and ends the run when it throws`);
});

test('a step that throws is handed to onThrow and the steps after it run', async () => {
  const thrown = [];
  const opts = { gone: () => false, onThrow: async (e) => { thrown.push(e.message); } };
  const ran = [];
  const first = guarded(async () => { ran.push('first'); throw new Error('frame.click: Timeout 30000ms exceeded'); }, opts);
  const second = guarded(async (x) => { ran.push(`second ${x}`); return 'done'; }, opts);
  assert.strictEqual(await first(), undefined);
  assert.strictEqual(await second(2), 'done');
  assert.deepStrictEqual(ran, ['first', 'second 2']);
  assert.deepStrictEqual(thrown, ['frame.click: Timeout 30000ms exceeded']);
});

test('with the window gone the error ends the run as before', async () => {
  let told = 0;
  const fn = guarded(async () => { throw new Error('Target page, context or browser has been closed'); }, { gone: () => true, onThrow: async () => { told++; } });
  await assert.rejects(fn(), /has been closed/);
  assert.strictEqual(told, 0);
});

test('guardSteps wraps the run() of each module in the folder once, and leaves the others', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'step-guard-'));
  fs.writeFileSync(path.join(dir, 'a-step.js'), "module.exports = { run: async () => { throw new Error('a'); }, other: () => 'x' };\n");
  fs.writeFileSync(path.join(dir, 'b-helper.js'), "module.exports = { kit: () => 'kit' };\n");
  fs.writeFileSync(path.join(dir, 'c-broken.js'), "throw new Error('does not load');\n");
  fs.writeFileSync(path.join(dir, 'd-step.js'), "module.exports = { run: async (t) => t.n + 1 };\n");
  const thrown = [];
  const opts = { gone: () => false, onThrow: async (e) => { thrown.push(e.message); } };
  assert.deepStrictEqual(guardSteps(dir, opts), ['a-step', 'd-step']);
  const a = require(path.join(dir, 'a-step.js'));
  const wrapped = a.run;
  assert.deepStrictEqual(guardSteps(dir, opts), ['a-step', 'd-step']);
  assert.strictEqual(a.run, wrapped, 'wrapped once');
  assert.strictEqual(await a.run(), undefined);
  assert.strictEqual(a.other(), 'x', 'its other functions as they were');
  assert.strictEqual(await require(path.join(dir, 'd-step.js')).run({ n: 1 }), 2);
  assert.strictEqual(require(path.join(dir, 'b-helper.js')).kit(), 'kit');
  assert.deepStrictEqual(thrown, ['a']);
});

test('run.js guards the steps of lib/ before any of them runs, counting a throw as a failed check of the step', () => {
  const at = RUN.indexOf('\n  const guard = {\n');
  assert.ok(at > 0, 'run.js has the guard of its steps');
  const body = RUN.slice(at, RUN.indexOf('\n  };\n', at));
  assert.match(body, /gone: \(\) => page\.isClosed\(\) \|\| \(!!w\.proc && w\.proc\.exitCode !== null\),/);
  assert.match(body, /check\(false, `\$\{at\}: the step ran to its end`, \(e && e\.stack\) \|\| String\(e\)\);/);
  assert.match(body, /await shot\(`99-failure-\$\{at\}`/);
  const lib = RUN.indexOf("stepGuard.guardSteps(path.join(__dirname, 'lib'), guard);");
  assert.ok(lib > at, 'run.js calls guardSteps on lib/ with it');
  assert.ok(lib < RUN.indexOf("if (await step('basics'))"), 'before the first step');
  const own = RUN.indexOf('const stopped = (e) => stepGuard.caught(e, guard);');
  assert.ok(own > at && own < RUN.indexOf("if (await step('basics'))"), 'and gives the steps written out in it the same guard, before the first of them');
});
