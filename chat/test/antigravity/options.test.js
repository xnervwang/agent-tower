// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model, thinking level and mode of an Antigravity conversation (src/antigravity/index.js): agy's config options
 * `model`, `thought_level` and `mode`, set with session/set_config_option. Models are named antigravity/<agy's id>,
 * and the thinking level is the conversation's `effort` option, as the chat pages name it for every engine. The
 * stand-in agy (test/fake-agy.js) runs in this process; ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const { CWD, setup, nextEvent, record, until } = require('./helpers');

const configCalls = (agent) => agent.sent('session/set_config_option').map((m) => [m.params.configId, m.params.value]);

test("the conversation's options are agy's mode and thinking level, and its model is named with the engine's prefix", async (t) => {
  const { ag } = setup(t);
  const conv = await ag.createSession(CWD);
  assert.deepEqual(conv.options(), [
    { id: 'mode', name: 'Mode', value: 'default', values: [
      { value: 'default', name: 'Default', description: 'Ask before edits and commands, per your permission settings.' },
      { value: 'accept-edits', name: 'Accept edits', description: 'Approve file edits in the workspace without asking.' },
      { value: 'auto', name: 'Auto', description: 'Approve edits and safe commands; ask before irreversible actions.' },
      { value: 'plan', name: 'Plan', description: 'Plan carefully before executing a task.' }] },
    { id: 'effort', name: 'Thinking Level', value: 'high', values: [{ value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }, { value: 'high', name: 'High' },
      { value: 'xhigh', name: 'Extra' }] },
  ]);
  assert.equal(conv.getModel(), 'antigravity/gemini-pro');
  const models = await ag.listModels();
  assert.deepEqual(models.map((m) => [m.id, m.invokeId, m.name, m.providerId]),
    [['antigravity/gemini-pro', 'gemini-pro', 'Gemini Pro', 'antigravity'], ['antigravity/gemini-flash', 'gemini-flash', 'Gemini Flash', 'antigravity']]);
  assert.equal((await ag.defaultModel()).id, 'antigravity/gemini-pro');
});

test('setting the model, the thinking level and the mode sends each to agy as its config option', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  await conv.setModel('antigravity/gemini-flash');
  await conv.setOption('effort', 'low');
  await conv.setOption('mode', 'plan');
  assert.deepEqual(configCalls(agents[0]), [['model', 'gemini-flash'], ['thought_level', 'low'], ['mode', 'plan']]);
  assert.equal(conv.getModel(), 'antigravity/gemini-flash');
  assert.deepEqual(conv.options().map((o) => [o.id, o.value]), [['mode', 'plan'], ['effort', 'low']]);
  assert.ok(events.some((e) => e.type === 'options' && e.options.find((o) => o.id === 'effort').value === 'low'));
  await conv.setModel('gemini-pro');
  assert.deepEqual(configCalls(agents[0]).pop(), ['model', 'gemini-pro'], "a model without the engine's prefix is agy's own id");
  await assert.rejects(conv.setOption('effort', 'max'), (e) => e.code === 'badRequest');
  await assert.rejects(conv.setOption('speed', 'fast'), (e) => e.code === 'unsupported');
  const end = nextEvent(conv, (e) => e.type === 'turnStart');
  await conv.send('hello');
  const start = await end;
  assert.deepEqual([start.modelId, start.effort], ['antigravity/gemini-pro', 'low']);
});

test('the mode picked is the one the next turn runs in, picked between turns or while one runs', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const reply = async (text) => {
    const said = [];
    const off = conv.on((e) => { if (e.type === 'text' && typeof e.delta === 'string') said.push(e.delta); });
    await conv.send(text);
    off();
    return said.join('');
  };
  assert.equal(await reply('mode'), 'in mode default');
  await conv.setOption('mode', 'accept-edits');
  assert.equal(await reply('mode'), 'in mode accept-edits');
  const running = conv.send('steer this');
  await nextEvent(conv, (e) => e.type === 'text' && e.delta === 'working.');
  await conv.setOption('mode', 'plan');
  assert.equal(conv.options().find((o) => o.id === 'mode').value, 'plan', 'shown as picked at once');
  conv.abort();
  await running;
  assert.equal(await reply('mode'), 'in mode plan');
  assert.deepEqual(configCalls(agents[0]), [['mode', 'accept-edits'], ['mode', 'plan']]);
});

test('a choice made while a turn runs goes to agy before the next prompt, not into the running turn', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const first = conv.send('steer this');
  await nextEvent(conv, (e) => e.type === 'text' && e.delta === 'working.');
  await conv.setOption('effort', 'low');
  await conv.setModel('antigravity/gemini-flash');
  assert.deepEqual(configCalls(agents[0]), [], 'nothing sent while the turn runs');
  assert.deepEqual(conv.options().find((o) => o.id === 'effort').value, 'low', 'shown as chosen at once');
  conv.abort();
  await first;
  await conv.send('hello');
  const methods = agents[0].methods();
  assert.deepEqual(configCalls(agents[0]).sort(), [['model', 'gemini-flash'], ['thought_level', 'low']]);
  assert.ok(methods.lastIndexOf('session/set_config_option') < methods.lastIndexOf('session/prompt'));
});

test("a new conversation can start on a model named for it, and the models agy offered are kept for the next window", async (t) => {
  const { ag, agents, root } = setup(t);
  const conv = await ag.createSession(CWD, { model: 'antigravity/gemini-flash', effort: 'low' });
  assert.equal(conv.getModel(), 'antigravity/gemini-flash');
  assert.deepEqual(configCalls(agents[0]), [['model', 'gemini-flash'], ['thought_level', 'low']]);
  const kept = fs.readdirSync(root).filter((n) => n.endsWith('.json'));
  assert.deepEqual(kept, ['antigravity-models.json']);
  const { createAntigravity } = require('../../src/antigravity');
  const later = createAntigravity({ root, home: root, channels: () => [], findAgy: () => { throw new Error('not started'); }, log: () => {} });
  t.after(() => later.dispose());
  assert.deepEqual((await later.listModels()).map((m) => m.id), ['antigravity/gemini-pro', 'antigravity/gemini-flash']);
});

test('a conversation opened again by another agy, as after a reload or in the background process, keeps the model and thinking level picked in it, whatever another conversation picks since', async (t) => {
  const { ag, agents } = setup(t, { idleStopMs: 40 });
  const conv = await ag.createSession(CWD);
  await conv.setModel('antigravity/gemini-flash');
  await conv.setOption('effort', 'low');
  const id = conv.id;
  conv.dispose();
  await until(() => agents[0].child.signalCode !== null || agents[0].child.exitCode !== null, 'its agy to stop once nothing is open');
  const other = await ag.createSession(CWD);
  await other.setOption('effort', 'medium');
  const again = await ag.openSession(id, { cwd: CWD });
  assert.equal(agents.length, 2, 'it opens in another agy');
  assert.deepEqual([again.getModel(), again.options().find((o) => o.id === 'effort').value, other.getModel()], ['antigravity/gemini-flash', 'low', 'antigravity/gemini-pro'],
    'agy keeps each conversation\'s own model and thinking level, which the engine opens it with');
  assert.equal(again.openNotes, undefined, 'and its page says nothing of them');
});
