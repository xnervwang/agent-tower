// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks the chat window test's steps (steps/, read by lib/steps.js) against run.js, features/ and the vscode
 * workflow: each step has a file, no two share an order, a step needs only earlier ones, run.js starts the steps it
 * keeps in their order and runs the others' files where they belong, a step's run() takes only names run.js gives it,
 * every step serves a feature, and nothing is left of the older way of a table of steps in lib/steps.js, step lines in
 * run.js and ui-features.json, which convert-steps.js moves into files.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { NEEDS, BASE, RUNS, STEPS, chosen, outOfStep, problems } = require('./lib/steps');
const { sites, contextKeys } = require('./lib/step-source');
const { olderWay } = require('./convert-steps');
const { plan } = require('./list-steps');
const features = require('./lib/features').load();

const RUN_JS = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');
const WORKFLOW = fs.readFileSync(path.join(__dirname, '..', '..', '..', '.github', 'workflows', 'vscode.yml'), 'utf8');
const SITES = sites(RUN_JS);
const CONVERT = 'node test/vscode/chat/convert-steps.js';

test('nothing is kept the older way: no step line of run.js without a file, no table of steps in lib/steps.js, no ui-features.json', () => {
  const left = olderWay(__dirname);
  assert.deepStrictEqual(left, [], `run \`${CONVERT}\` to move them into steps/ and features/:\n  ${left.join('\n  ')}`);
});

test('the steps\' files give each step an order of its own and needs only of steps before it', () => {
  assert.deepStrictEqual(problems(), []);
  assert.deepStrictEqual(outOfStep(), []);
  for (const x of BASE) assert.ok(x in NEEDS, x);
  assert.deepStrictEqual(Object.keys(NEEDS), Object.values(STEPS).sort((a, b) => a.order - b.order).map((s) => s.name));
});

test('run.js starts each step it keeps once, in their order, and no step that has a run() of its own', () => {
  const started = SITES.filter((s) => s.kind === 'step').map((s) => s.name);
  const kept = Object.values(STEPS).filter((s) => s.inline).map((s) => s.name);
  assert.deepStrictEqual(started, kept, 'the steps run.js starts are those whose files say inline, in their order');
  for (const run of RUNS) assert.match(RUN_JS, new RegExp(`RUN = [^\\n]*'${run}'`));
});

test('each stepFiles.before() comes right before the step it names, and stepFiles.rest() once after the last step', () => {
  const marks = SITES.map((s, i) => ({ s, next: SITES[i + 1] }));
  for (const { s, next } of marks.filter((m) => m.s.kind === 'before')) {
    assert.ok(next && next.kind === 'step' && next.name === s.name, `run.js:${s.line}: stepFiles.before('${s.name}') is followed by step('${next ? next.name : ''}')`);
  }
  const rest = SITES.filter((s) => s.kind === 'rest');
  assert.strictEqual(rest.length, 1, 'run.js calls stepFiles.rest() once');
  assert.strictEqual(SITES[SITES.length - 1], rest[0], 'and after its last step');
  for (const s of SITES.filter((x) => x.kind !== 'step')) {
    const top = SITES.find((x) => x.kind === 'step').blocks.length;
    assert.ok(s.blocks.slice(top).every((b) => ['try', 'finally', 'block'].includes(b.kind)), `run.js:${s.line}: stepFiles.${s.kind}() is inside a block that does not always run`);
  }
});

test('every step runs in its order: with every step picked, on either backend, the steps start in the order of their files', async () => {
  for (const opts of [{}, { real: true, line: 2 }, { real: true, line: 1 }]) {
    const got = (await plan(__dirname, { ...opts, pattern: '.' })).map((x) => x.name);
    const orders = got.map((n) => STEPS[n].order);
    const late = got.filter((n, i) => i && orders[i] <= orders[i - 1]);
    assert.deepStrictEqual(late, [], `${opts.real ? `real backend, OpenCode ${opts.line}` : 'fake backend'}: these start after a step with a later order`);
  }
  assert.ok((await plan(__dirname, { pattern: '' })).length > Object.keys(STEPS).length / 2);
});

test('a step\'s run() takes only names that the step context of run.js gives', () => {
  const given = contextKeys(RUN_JS);
  assert.ok(given && given.size, 'run.js has its step context');
  const wrong = [];
  for (const s of Object.values(STEPS).filter((x) => !x.inline)) {
    const text = fs.readFileSync(path.join(__dirname, 'steps', `${s.name}.js`), 'utf8');
    const m = /\brun:\s*(?:async\s*)?\((?:\{([^}]*)\}|\s*_?\s*)\)\s*=>/.exec(text);
    if (!m) { wrong.push(`${s.name}: its run is not (context) => ...`); continue; }
    for (const p of (m[1] || '').split(',').map((x) => x.trim()).filter(Boolean)) {
      const name = p.split(/[:=]/)[0].trim();
      if (!given.has(name)) wrong.push(`${s.name}: ${name}`);
    }
  }
  assert.deepStrictEqual(wrong, [], 'names a step takes that are not keys of stepContext in run.js');
});

test('every step serves a feature, and every feature has a step or says why the window cannot show it', () => {
  const named = new Set(features.flatMap((f) => f.steps));
  assert.deepStrictEqual(Object.keys(STEPS).filter((n) => !named.has(n)), [], 'steps no feature names');
  assert.deepStrictEqual(features.filter((f) => !f.steps.length && !(typeof f.notInWindow === 'string' && f.notInWindow)).map((f) => f.id), [],
    'features with no step and no notInWindow');
  assert.deepStrictEqual(features.filter((f) => f.file !== `${f.id}.json`).map((f) => f.file), [], 'feature files not named after their id');
  const steps = new Set([...Object.keys(STEPS), ...RUNS]);
  assert.deepStrictEqual(features.flatMap((f) => f.steps.filter((s) => !steps.has(s)).map((s) => `${f.id}: ${s}`)), [], 'steps features name that have no file');
});

test('a pattern picks the steps it matches, those they rely on and the base, in their order', () => {
  assert.strictEqual(chosen(''), null);
  assert.deepStrictEqual([...chosen('^fork$')], ['new-conversation', 'fake-chat', 'opencode', 'replies', 'fork']);
  assert.deepStrictEqual([...chosen('tab-switch')], ['new-conversation', 'split', 'tab-switch']);
  assert.deepStrictEqual([...chosen('^gap-')], ['new-conversation', 'gap-page', 'gap-host']);
  assert.deepStrictEqual([...chosen('^reload$')], ['new-conversation', 'fake-chat', 'opencode', 'reload']);
});

test('a run with an option of its own is a single step, and a pattern naming another run\'s steps picks nothing in it', () => {
  assert.deepStrictEqual([...chosen('restricted', 'restricted')], ['restricted']);
  assert.deepStrictEqual([...chosen('restricted')], []);
  assert.deepStrictEqual([...chosen('input', 'restricted')], []);
  assert.strictEqual(chosen('', 'restricted'), null);
});

test('a pattern that matches no step picks none, and one that is not a regular expression throws', () => {
  assert.deepStrictEqual([...chosen('no-such-step')], []);
  assert.throws(() => chosen('('), /is not a regular expression/);
});

test('run by hand, the vscode workflow takes the system and the steps, and passes the steps to the chat window test too', () => {
  assert.match(WORKFLOW, /workflow_dispatch:\n\s+inputs:\n\s+os:[\s\S]*?options: \[all, ubuntu-latest, macos-latest, windows-latest\][\s\S]*?steps:\n[\s\S]*?type: string/);
  assert.match(WORKFLOW, /os: \$\{\{ fromJSON\(inputs\.os && inputs\.os != 'all' && format\('\["\{0\}"\]', inputs\.os\) \|\| '\["ubuntu-latest", "macos-latest", "windows-latest"\]'\) \}\}/);
  assert.match(WORKFLOW, /AGENT_TOWER_CHAT_UI_STEPS: \$\{\{ inputs\.steps \}\}/);
});
