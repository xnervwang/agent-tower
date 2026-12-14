// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model file beside a conversation's plan (src/host/model-file.js): what it holds, when it is written, how long a
 * supervisor's change stays in it, and reading it back from Python.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createModelFiles, MAX_CHOICES } = require('../../src/host/model-file');
const { PYTHONS } = require('../../src/shared/python-runtime');

const ID = 'ses_0000000000MODELFILE01';
const A = { id: 'amazon-bedrock/model-a', name: 'Model A', providerId: 'amazon-bedrock' };
const B = { id: 'amazon-bedrock/model-b', name: 'Model B', providerId: 'amazon-bedrock' };
const HOOKS = path.join(__dirname, '..', '..', 'opencode-plugin', 'agent-work-plan', 'hooks');

/* A stand-in for the conversation object of src/host/model-choice.js, with a model, an effort option and events. */
function conversation(model, effort, efforts) {
  const listeners = new Set();
  const c = {
    modelName: model,
    effort,
    efforts,
    options: () => (c.efforts.length ? [{ id: 'mode', value: 'build', values: [] }, { id: 'effort', name: 'Effort', value: c.effort, values: c.efforts.map((v) => ({ value: v, name: v })) }] : []),
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const fn of [...listeners]) fn(ev); },
  };
  return c;
}

function setup(t, list = [A, B]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-model-file-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let clock = 1765555200000;
  const told = [];
  const files = createModelFiles({ dir: () => dir, models: () => list, now: () => clock, told: (id, change, rec) => told.push([id, change, rec.model]) });
  return { dir, files, told, file: path.join(dir, `${ID}.model.json`), tick: (ms) => { clock += ms; }, read: () => JSON.parse(fs.readFileSync(path.join(dir, `${ID}.model.json`), 'utf8')) };
}

test('the file holds the model, its label and effort, and the picker\'s models, with efforts for the current one only', (t) => {
  const s = setup(t);
  const conv = conversation(A.id, 'low', ['low', 'high', 'default']);
  assert.equal(s.files.write(ID, conv), true);
  assert.deepEqual(s.read(), { format: 1, agent: 'opencode', writtenAt: 1765555200000, model: A.id, label: 'Model A', effort: 'low',
    choices: [{ model: A.id, label: 'Model A', efforts: ['low', 'high', 'default'] }, { model: B.id, label: 'Model B', efforts: [] }] });
  assert.deepEqual(fs.readdirSync(s.dir), [`${ID}.model.json`], 'no temporary file is left');
});

test('a file that would differ only in writtenAt is not rewritten', (t) => {
  const s = setup(t);
  const conv = conversation(A.id, 'low', ['low', 'high']);
  s.files.write(ID, conv);
  s.tick(60000);
  assert.equal(s.files.write(ID, conv), false);
  assert.equal(s.read().writtenAt, 1765555200000);
  conv.effort = 'high';
  assert.equal(s.files.write(ID, conv), true);
  assert.deepEqual([s.read().effort, s.read().writtenAt], ['high', 1765555260000]);
});

test('a conversation on the agent\'s default model and without an effort option writes empty strings, and a model the picker does not list is named by its id', (t) => {
  const s = setup(t);
  s.files.write(ID, conversation('', '', []));
  assert.deepEqual([s.read().model, s.read().label, s.read().effort], ['', '', '']);
  s.files.write(ID, conversation('other/model-z', '', []));
  assert.deepEqual([s.read().model, s.read().label], ['other/model-z', 'other/model-z']);
  const empty = setup(t, []);
  empty.files.write(ID, conversation(A.id, '', []));
  assert.equal('choices' in empty.read(), false, 'with no list the file has no choices');
});

test('a model reported without the context suffix the picker\'s id has is named as the picker names it, an exact id first', (t) => {
  const long = { id: 'claude/global.anthropic.claude-opus-5-5[1m]', name: 'Opus 5.5' };
  const s = setup(t, [A, long]);
  s.files.write(ID, conversation('claude/global.anthropic.claude-opus-5-5', '', []));
  const both = setup(t, [{ id: 'claude/us.model-x[1m]', name: 'Model X (1M context)' }, { id: 'claude/us.model-x', name: 'Model X' }]);
  both.files.write(ID, conversation('claude/us.model-x', '', []));
  assert.deepEqual([s.read().label, both.read().label], ['Opus 5.5', 'Model X']);
});

test('at most 200 choices; past 200 models, no choices', (t) => {
  const many = [...Array(250)].map((_, i) => ({ id: `p/m${i}`, name: `M ${i}`.padEnd(300, 'x') }));
  const s = setup(t, [many[0], ...many.slice(0, MAX_CHOICES)]);
  s.files.write(ID, conversation('p/m0', '', []));
  const r = s.read();
  assert.equal(r.choices.length, MAX_CHOICES);
  assert.equal(r.choices[0].label.length, 200);
  assert.equal(new Set(r.choices.map((c) => c.model)).size, MAX_CHOICES);
  const over = setup(t, many);
  over.files.write(ID, conversation('p/m0', '', []));
  assert.equal('choices' in over.read(), false);
});

test('a supervisor\'s change stays while the model and effort are the ones it set, and goes once the user picks another', (t) => {
  const s = setup(t);
  const conv = conversation(B.id, 'high', ['low', 'high']);
  const change = { by: 'codex:sup1', byTitle: 'Codex lead', at: 1765555100000, from: { model: A.id, effort: 'low' } };
  s.files.write(ID, conv, change);
  assert.deepEqual(s.read().change, change);
  conv.emit({ type: 'turnEnd' });
  s.files.write(ID, conv);
  assert.deepEqual(s.read().change, change, 'the turn ended on the same model');
  conv.effort = 'low';
  s.files.write(ID, conv);
  assert.equal('change' in s.read(), false, 'the user picked another effort');
});

test('track() writes on opening, and again after a model, an option or the end of a turn', async (t) => {
  const s = setup(t);
  const conv = conversation(A.id, 'low', ['low', 'high']);
  const off = s.files.track(ID, conv);
  assert.equal(s.read().model, A.id);
  conv.modelName = B.id;
  conv.emit({ type: 'ui.model', model: B });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.read().model, B.id);
  conv.effort = 'high';
  conv.emit({ type: 'text', delta: 'x' });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.read().effort, 'low', 'reply text writes nothing');
  conv.emit({ type: 'options', options: [] });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.read().effort, 'high');
  off();
  conv.effort = 'low';
  conv.emit({ type: 'turnEnd' });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(s.read().effort, 'high', 'nothing after the returned function was called');
});

test('the user is told once about a change kept while no window showed the conversation', (t) => {
  const s = setup(t);
  const change = { by: 'codex:sup1', byTitle: 'Codex lead', at: 1765555100000, from: { model: A.id, effort: 'low' }, told: false };
  s.files.writeKept(ID, { model: B.id, effort: 'high' }, change);
  assert.deepEqual([s.read().model, s.read().label, s.read().effort, s.read().change.told], [B.id, 'Model B', 'high', false]);
  const conv = conversation(B.id, 'high', ['low', 'high']);
  s.files.track(ID, conv);
  const { told, ...rest } = change;
  assert.deepEqual(s.told, [[ID, rest, B.id]]);
  assert.deepEqual(s.read().change, rest, 'told: false is gone from the file');
  s.files.write(ID, conv);
  assert.equal(s.told.length, 1);
});

test('a Codex conversation\'s file names the Codex source and its models as Codex does, and reads back as the picker names them', (t) => {
  const TH = '01a20000-0000-7000-8000-0000000e0001';
  const CX = { id: 'codex/gpt-5.1-codex', invokeId: 'gpt-5.1-codex', name: 'GPT-5.1 Codex', providerId: 'codex' };
  const CY = { id: 'codex/gpt-5.1', invokeId: 'gpt-5.1', name: 'GPT-5.1', providerId: 'codex' };
  const CL = { id: 'claude/sonnet', invokeId: 'sonnet', name: 'Sonnet', providerId: 'claude' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-model-file-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let clock = 1765555200000;
  const files = createModelFiles({ dir: () => dir, models: () => [A, CL, CX, CY], now: () => clock,
    as: (id) => (id === TH ? { agent: 'codex', prefix: 'codex/' } : null) });
  const read = (id) => JSON.parse(fs.readFileSync(path.join(dir, `${id}.model.json`), 'utf8'));
  const conv = conversation(CX.id, 'high', ['low', 'medium', 'high']);
  const change = { by: 'claude-code:sup1', byTitle: 'Lead', at: 1765555100000, from: { model: CY.id, effort: 'low' } };
  assert.equal(files.write(TH, conv, change), true);
  assert.deepEqual(read(TH), { format: 1, agent: 'codex', writtenAt: 1765555200000, model: 'gpt-5.1-codex', label: 'GPT-5.1 Codex', effort: 'high',
    choices: [{ model: 'gpt-5.1-codex', label: 'GPT-5.1 Codex', efforts: ['low', 'medium', 'high'] }, { model: 'gpt-5.1', label: 'GPT-5.1', efforts: [] }],
    change: { by: 'claude-code:sup1', byTitle: 'Lead', at: 1765555100000, from: { model: 'gpt-5.1', effort: 'low' } } },
  'the Codex source id, the model as Codex names it, only Codex\'s models among the choices, and the earlier model of a change the same way');
  assert.deepEqual([files.read(TH).model, files.read(TH).choices.map((c) => c.model), files.read(TH).change.from.model], [CX.id, [CX.id, CY.id], CY.id],
    'read back, the ids are the picker\'s again');
  clock += 60000;
  assert.equal(files.write(TH, conv), false, 'nothing but writtenAt would change, so it is not rewritten');
  assert.equal(read(TH).change.byTitle, 'Lead', 'and the change stays while the model and effort are the ones it set');
  assert.equal(files.writeKept(TH, { model: CY.id, effort: '' }, null), true);
  assert.deepEqual([read(TH).model, read(TH).label, read(TH).choices.map((c) => c.model)], ['gpt-5.1', 'GPT-5.1', ['gpt-5.1-codex', 'gpt-5.1']],
    'a choice kept for when it opens is written the same way, with the choices it had');
  assert.equal(files.write(ID, conversation(A.id, '', [])), true);
  assert.deepEqual([read(ID).agent, read(ID).model, read(ID).choices.map((c) => c.model)], ['opencode', A.id, [A.id, CL.id, CX.id, CY.id]],
    'an OpenCode conversation\'s file is as before');
});

test('the shared plan_common.read_model() reads the file back', { skip: !PYTHONS.length && 'no Python' }, (t) => {
  const python = PYTHONS.find(([cmd, ...pre]) => cp.spawnSync(cmd, [...pre, '-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { t.skip('no Python 3.7 or later here'); return; }
  const s = setup(t);
  s.files.write(ID, conversation(A.id, 'low', ['low', 'high']), { by: 'codex:sup1', byTitle: 'Codex lead', at: 1765555100000, from: { model: B.id, effort: '' } });
  const r = cp.spawnSync(python[0], [...python.slice(1), '-B', '-c', 'import json, sys; sys.path.insert(0, sys.argv[1]); import plan_common as C; print(json.dumps(C.read_model(sys.argv[2])))',
    HOOKS, path.join(s.dir, `${ID}.json`)], { encoding: 'utf8' });
  const got = JSON.parse(r.stdout);
  assert.deepEqual([got.agent, got.model, got.label, got.effort, got.choices.length, got.change.byTitle], ['opencode', A.id, 'Model A', 'low', 2, 'Codex lead']);
});

test('a model whose ModelInfo lists its efforts is written with them, current or not', (t) => {
  const TH = '01a20000-0000-7000-8000-0000000e0004';
  const CX = { id: 'codex/gpt-5.1-codex', invokeId: 'gpt-5.1-codex', name: 'GPT-5.1 Codex', providerId: 'codex', efforts: ['low', 'medium', 'high'] };
  const CY = { id: 'codex/gpt-5.1', invokeId: 'gpt-5.1', name: 'GPT-5.1', providerId: 'codex', efforts: ['minimal', 'low'] };
  const CZ = { id: 'codex/gpt-5.1-mini', invokeId: 'gpt-5.1-mini', name: 'GPT-5.1 Mini', providerId: 'codex' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-model-file-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = createModelFiles({ dir: () => dir, models: () => [CX, CY, CZ], now: () => 1765555200000, as: () => ({ agent: 'codex', prefix: 'codex/' }) });
  files.write(TH, conversation(CZ.id, 'low', ['low', 'high']));
  const rec = JSON.parse(fs.readFileSync(path.join(dir, `${TH}.model.json`), 'utf8'));
  assert.deepEqual(rec.choices, [
    { model: 'gpt-5.1-codex', label: 'GPT-5.1 Codex', efforts: ['low', 'medium', 'high'] },
    { model: 'gpt-5.1', label: 'GPT-5.1', efforts: ['minimal', 'low'] },
    { model: 'gpt-5.1-mini', label: 'GPT-5.1 Mini', efforts: ['low', 'high'] },
  ], 'each its own efforts, and the current one without them the conversation\'s');
});
