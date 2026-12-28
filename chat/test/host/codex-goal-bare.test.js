// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of /goal with no words on a Codex conversation's page (src/host/codex-composer.js goalCommand and
 * chat/index.js pageCommands), as Codex's composer has it: while it offers Persistent mode, its Goal row stands for that
 * mode, worded "Now uses Persistent mode for long-running tasks", unless the conversation is on a Cyber or Daybreak model
 * that does not take the persistent effort; without Persistent mode the row stays "Set a goal to keep pursuing". The page
 * is told its commands again when the row changes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../src/host/codex-composer');

const ID = '01a20000-0000-7000-8000-0000000c0071';
const settle = () => new Promise((r) => setTimeout(r, 20));
const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const LIST = INDEX.slice(INDEX.indexOf('pageCommands: () => {'), INDEX.indexOf('runPageCommand: (name, text) => {'));
const LONG = { id: 'gpt-long', model: 'gpt-long', displayName: 'GPT Long', current: false };

/* The part for a conversation on `model`, whose engine lists `models` as taking the persistent effort. */
function make({ model = 'gpt-test', models = [LONG], usePersistent = true } = {}) {
  const listeners = [];
  let changed = 0;
  const conv = { id: ID, cwd: '/w', model, getModel() { return this.model; }, on: (fn) => { listeners.push(fn); return () => {}; },
    ...(usePersistent ? { usePersistent: async () => 'gpt-long' } : {}) };
  const part = X.createCodexComposer({ conversation: conv, engine: () => ({ persistentModels: async () => ({ models }) }), post: () => {},
    vscode: { env: {}, Uri: { parse: (u) => u }, window: {} }, onCommands: () => { changed++; } });
  return { part, conv, changes: () => changed, emit: (ev) => listeners.forEach((fn) => fn(ev)) };
}

test('while Persistent mode is offered, the Goal row stands for it in Codex\'s words; without it the row is left as it is', async () => {
  assert.equal(X.PERSISTENT_GOAL, 'Now uses Persistent mode for long-running tasks');
  const other = make();
  other.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.deepEqual(other.part.goalCommand(), { description: 'Now uses Persistent mode for long-running tasks', persistent: true },
    'a model the conversation is not on takes the persistent effort');
  const own = make({ model: 'gpt-long', models: [{ ...LONG, current: true }] });
  own.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.deepEqual(own.part.goalCommand(), { description: X.PERSISTENT_GOAL, persistent: true }, 'the conversation\'s own model takes it');
  const none = make({ models: [] });
  none.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.deepEqual(none.part.goalCommand(), {}, 'no model takes the persistent effort: /goal is the goal');
  const cannot = make({ usePersistent: false });
  cannot.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.deepEqual(cannot.part.goalCommand(), {}, 'a conversation that cannot be put on Persistent mode keeps the goal');
  assert.deepEqual(make().part.goalCommand(), {}, 'nothing is known before the page has loaded');
});

test('on a Cyber or Daybreak model that does not take the persistent effort, Goal stays Goal, as in Codex\'s composer', async () => {
  for (const model of ['gpt-5.5-cyber', 'codex-daybreak-1']) {
    const h = make({ model });
    h.part.onMessage({ type: 'codexReady' });
    await settle();
    assert.deepEqual(h.part.goalCommand(), {}, model);
  }
  const takes = make({ model: 'gpt-cyber-long', models: [{ ...LONG, id: 'gpt-cyber-long', model: 'gpt-cyber-long' }] });
  takes.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.deepEqual(takes.part.goalCommand(), { description: X.PERSISTENT_GOAL, persistent: true }, 'a Cyber model that takes the effort itself');
});

test('the Goal row follows the engine\'s rule for a new thread\'s goal tools (standsForGoal), with no copy of its own', async () => {
  const { standsForGoal } = require('../../../src/engines/codex/model-offers');
  const CYBER = { ...LONG, id: 'gpt-cyber-long', model: 'gpt-cyber-long' };
  for (const [model, models] of [['gpt-test', [LONG]], ['gpt-5.5-cyber', [LONG]], ['codex-daybreak-1', [LONG]], ['gpt-cyber-long', [CYBER]], ['gpt-long', [LONG]]]) {
    const h = make({ model, models });
    h.part.onMessage({ type: 'codexReady' });
    await settle();
    assert.equal(h.part.goalCommand().persistent === true, standsForGoal(models, model), model);
  }
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'host', 'codex-composer.js'), 'utf8');
  assert.ok(!/cyber\|daybreak/i.test(source), 'the host names no Cyber or Daybreak models of its own');
  assert.match(source, /standsForGoal\(/);
});

test('the page hears its commands again when the Goal row changes with the conversation\'s model', async () => {
  const h = make();
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  const before = h.changes();
  h.conv.model = 'gpt-5.5-cyber';
  h.emit({ type: 'ui.model' });
  await settle();
  assert.deepEqual(h.part.goalCommand(), {});
  assert.ok(h.changes() > before, 'told once the row is the goal\'s again');
});

test('a Codex page\'s Goal row takes the composer\'s words and mark, and still runs /goal <objective> as the goal', () => {
  assert.match(LIST, /if \(codex\) list\.push\(\{ name: 'goal', description: 'Set a goal to keep pursuing', icon: 'target', args: true \}\);/);
  assert.match(LIST, /const goal = list\.find\(\(c\) => c\.name === 'goal'\);\n\s*if \(goal\) Object\.assign\(goal, cxComposer\.goalCommand\(\)\);/);
  assert.match(INDEX, /if \(name === 'goal'\) return vscode\.commands\.executeCommand\(`\$\{brand\.prefix\}\.setGoal`, entry\.id, typeof text === 'string' \? text : ''\);/);
});
