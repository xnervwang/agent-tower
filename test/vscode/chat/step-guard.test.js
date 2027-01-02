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
const { guarded, guardSteps } = require('./lib/step-guard');

const RUN = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');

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
  const at = RUN.indexOf("stepGuard.guardSteps(path.join(__dirname, 'lib'), {");
  assert.ok(at > 0, 'run.js calls guardSteps on lib/');
  assert.ok(at < RUN.indexOf("if (await step('basics'))"), 'before the first step');
  const body = RUN.slice(at, RUN.indexOf('\n  });\n', at));
  assert.match(body, /gone: \(\) => page\.isClosed\(\) \|\| \(!!w\.proc && w\.proc\.exitCode !== null\),/);
  assert.match(body, /check\(false, `\$\{at\}: the step ran to its end`, \(e && e\.stack\) \|\| String\(e\)\);/);
  assert.match(body, /await shot\(`99-failure-\$\{at\}`/);
});
