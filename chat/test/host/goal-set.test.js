// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Set Goal for a Codex conversation (src/host/goal-set.js): which conversations get one, what the Codex engine is asked,
 * and the words each refusal gives; and how the extension offers it (index.js, package.json).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { goalEngine, objectiveOf, setGoalHere, GOAL_PROMPT } = require('../../src/host/goal-set');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const ID = '01a20000-0000-7000-8000-0000000b0001';

/* A backend whose conversation `id` is of `kind`, with a Codex engine `engine` (null for none). */
const backendOf = (kind, engine) => ({ engineOf: () => kind, engine: (name) => (name === 'codex' ? engine : null) });
const engineWith = (fail) => {
  const asked = [];
  return {
    asked,
    goalOf: async (id) => { asked.push(['goalOf', id]); return { status: 'paused', objective: 'Ship the release' }; },
    setGoal: async (id, wish) => { asked.push(['setGoal', id, wish]); if (fail) throw fail; return { status: 'active', objective: wish.objective }; },
  };
};

test('the objective goes to the Codex engine with the goal made active, without the words around it', async () => {
  const e = engineWith();
  assert.deepEqual(await setGoalHere(backendOf('codex', e), ID, '  Make every test pass \n'), { outcome: 'done', reason: '' });
  assert.deepEqual(e.asked, [['setGoal', ID, { objective: 'Make every test pass', status: 'active' }]]);
});

test('only a Codex conversation gets a goal, once Codex runs, and with words', async () => {
  const e = engineWith();
  assert.deepEqual(await setGoalHere(backendOf('codex', e), '', 'x'), { outcome: 'refused', reason: 'There is no Codex conversation in front to set a goal for.' });
  assert.deepEqual(await setGoalHere(backendOf('claude', e), ID, 'x'), { outcome: 'refused', reason: 'Only Codex conversations have goals.' });
  assert.deepEqual(await setGoalHere(backendOf('', e), ID, 'x'), { outcome: 'refused', reason: 'Only Codex conversations have goals.' },
    'a conversation the backend does not know while Codex runs is not one of its');
  assert.deepEqual(await setGoalHere(backendOf('', null), ID, 'x'), { outcome: 'refused', reason: 'Codex has not started in this window yet.' });
  assert.deepEqual(await setGoalHere(backendOf('codex', { goalOf: async () => null }), ID, 'x'), { outcome: 'refused', reason: 'Codex has not started in this window yet.' });
  assert.deepEqual(await setGoalHere(backendOf('codex', e), ID, '   '), { outcome: 'refused', reason: 'Not set: a goal needs words saying what Codex should work toward.' });
  assert.deepEqual(e.asked, [], 'nothing is asked of Codex for any of these');
});

test("Codex's refusals are told in its words, and other errors fail; nothing rejects", async () => {
  const elsewhere = Object.assign(new Error('Not changed: another Codex process has this conversation open. Change its goal there.'), { code: 'elsewhere' });
  assert.deepEqual(await setGoalHere(backendOf('codex', engineWith(elsewhere)), ID, 'x'), { outcome: 'refused', reason: elsewhere.message });
  const none = Object.assign(new Error('This Codex has no conversation goals; a newer Codex has them'), { code: 'unsupported' });
  assert.equal((await setGoalHere(backendOf('codex', engineWith(none)), ID, 'x')).outcome, 'refused');
  assert.deepEqual(await setGoalHere(backendOf('codex', engineWith(new Error('app-server went away'))), ID, 'x'), { outcome: 'failed', reason: 'app-server went away' });
});

test('the box that asks for the goal starts from the objective Codex has now', async () => {
  const e = engineWith();
  assert.equal(goalEngine(backendOf('codex', e), ID).engine, e);
  assert.equal(await objectiveOf(e, ID), 'Ship the release');
  assert.equal(await objectiveOf({ goalOf: async () => null }, ID), '');
  assert.equal(await objectiveOf({ goalOf: async () => { throw new Error('gone'); } }, ID), '');
  assert.match(GOAL_PROMPT, /keeps working toward on its own/);
});

test('the extension offers Set Goal... in the Command Palette and /goal on a Codex page, the words after it as the objective', () => {
  const cmd = PKG.contributes.commands.find((c) => c.command === 'agentTower.chat.setGoal');
  assert.deepEqual(cmd, { command: 'agentTower.chat.setGoal', title: 'Set Goal...', category: 'Agent Tower' });
  const where = Object.entries(PKG.contributes.menus).flatMap(([at, list]) => list.filter((m) => m.command === cmd.command).map((m) => [at, m.when]));
  assert.deepEqual(where, [['commandPalette', 'activeCustomEditorId == agentTower.chat.chat && isWorkspaceTrusted']], 'where Pause, Resume and Clear Goal are');
  assert.match(INDEX, /if \(engine === 'codex'\) list\.push\(\{ name: 'goal', description: 'Set a goal Codex keeps working toward on its own', icon: 'target', args: true \}\);/);
  assert.match(INDEX, /runPageCommand: \(name, text\) => \{/);
  assert.match(INDEX, /if \(name === 'goal'\) return vscode\.commands\.executeCommand\(`\$\{brand\.prefix\}\.setGoal`, entry\.id, typeof text === 'string' \? text : ''\);/);
  const at = INDEX.indexOf('registerCommand(`${brand.prefix}.setGoal`');
  const body = INDEX.slice(at, INDEX.indexOf('\n    }),', at));
  assert.ok(body.indexOf('goals.goalEngine(backend, id)') < body.indexOf('showInputBox'), 'a conversation that cannot have a goal is refused before the box is shown');
  assert.match(body, /value: await goals\.objectiveOf\(ready\.engine, id\)/);
  assert.match(body, /goals\.setGoalHere\(backend, id, text\)/);
});
