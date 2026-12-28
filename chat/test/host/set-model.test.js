// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * setModel() of this extension's Agent Tower source (src/host/set-model.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSetModel, noticeText, languageOf } = require('../../src/host/set-model');
const { createModelFiles } = require('../../src/host/model-file');

const ID = 'ses_0000000000SETMODEL001';
const A = { id: 'amazon-bedrock/model-a', invokeId: 'model-a', name: 'Model A', providerId: 'amazon-bedrock' };
const B = { id: 'amazon-bedrock/model-b', invokeId: 'model-b', name: 'Model B', providerId: 'amazon-bedrock' };
const C = { id: 'amazon-bedrock/model-c', invokeId: 'model-c', name: 'Model C', providerId: 'amazon-bedrock' };
const EFFORTS = { [A.id]: ['low', 'high', 'default'], [B.id]: ['medium', 'max', 'default'], [C.id]: [] };
const BY = { key: 'codex:0199a1b2-sup1', title: 'Codex lead' };

/* A conversation as src/host/model-choice.js gives it, on a backend that resets the effort to 'default' when the model
   changes, as OpenCode 2.4.1 does. */
function conversation(model, effort) {
  const calls = [];
  const c = {
    modelName: model,
    effort,
    calls,
    options: () => (EFFORTS[c.modelName] && EFFORTS[c.modelName].length ? [{ id: 'effort', value: c.effort, values: EFFORTS[c.modelName].map((v) => ({ value: v, name: v })) }] : []),
    async setModel(m, how) { calls.push(['setModel', m.id]); c.how = how; c.modelName = m.id; c.effort = EFFORTS[m.id].length ? 'default' : ''; },
    async setOption(id, v, o) { calls.push(['setOption', id, v]); c.optionHow = o; if (id === 'effort') c.effort = v; },
    preferEffort(v) { calls.push(['preferEffort', v]); },
    on() { return () => {}; },
  };
  return c;
}

function setup(t, { open = null, state = 'stopped', keep, engineOf } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-set-model-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = createModelFiles({ dir: () => dir, models: () => [A, B, C], now: () => 1765555200000 });
  const notices = [], lines = [], kept = [];
  const entries = new Map(open ? [[ID, { conversation: open, state, title: 'Docs pass' }]] : []);
  const s = createSetModel({
    manager: { get: (id) => entries.get(id) || null },
    models: async () => [A, B, C],
    files,
    keep: keep || (async (id, choice) => { kept.push([id, choice]); return true; }),
    title: () => 'Docs pass',
    notify: (text) => notices.push(text),
    language: () => 'en',
    now: () => 1765555300000,
    log: (l) => lines.push(l),
    ...(engineOf ? { engineOf } : {}),
  });
  return { s, dir, files, notices, lines, kept, read: () => JSON.parse(fs.readFileSync(path.join(dir, `${ID}.model.json`), 'utf8')) };
}

test('open here: the model and the effort change as when the user picks them', async (t) => {
  const conv = conversation(A.id, 'low');
  const s = setup(t, { open: conv });
  const r = await s.s.setModel(ID, { model: B.id, effort: 'max', by: BY, shown: true });
  assert.deepEqual(r, { outcome: 'set', reason: '', model: B.id, effort: 'max', label: 'Model B', from: { model: A.id, effort: 'low' } });
  assert.deepEqual(conv.calls, [['setModel', B.id], ['setOption', 'effort', 'max']]);
  assert.deepEqual([conv.how, conv.optionHow], [{ forNew: false }, { forNew: false }],
    'for this conversation alone: neither the model nor the effort is saved as the default for new conversations');
  assert.deepEqual([s.read().model, s.read().effort, s.read().change], [B.id, 'max', { by: BY.key, byTitle: BY.title, at: 1765555300000, from: { model: A.id, effort: 'low' } }]);
  assert.deepEqual(s.notices, ['Supervisor "Codex lead" changed the model of "Docs pass" to Model B, effort max, as you asked.']);
  assert.match(s.lines[0], /^the supervisor Codex lead changed the model of ses_0000000000SETMODEL001 to amazon-bedrock\/model-b, effort max, from amazon-bedrock\/model-a low$/);
});

test('open here: a model named without its provider, and an effort on its own', async (t) => {
  const conv = conversation(A.id, 'low');
  const s = setup(t, { open: conv });
  assert.equal((await s.s.setModel(ID, { model: 'model-b', by: BY })).model, B.id);
  const effortOnly = await s.s.setModel(ID, { effort: 'medium', by: BY });
  assert.deepEqual([effortOnly.outcome, effortOnly.model, effortOnly.effort], ['set', B.id, 'medium']);
  const same = await s.s.setModel(ID, { model: B.id, effort: 'medium', by: BY });
  assert.deepEqual([same.outcome, same.from], ['unchanged', { model: B.id, effort: 'medium' }]);
  assert.equal(s.notices.length, 2, 'no change, no notice');
});

test('refused: an unlisted model, an effort the model does not take, an effort for a model without efforts, and a call that names neither', async (t) => {
  const s = setup(t, { open: conversation(A.id, 'low') });
  const r = await s.s.setModel(ID, { model: 'other/model-z', by: BY });
  assert.deepEqual([r.outcome, r.reason], ['refused', 'OpenCode does not offer other/model-z; it can switch to: Model A (amazon-bedrock/model-a), Model B (amazon-bedrock/model-b), Model C (amazon-bedrock/model-c)']);
  assert.deepEqual([(await s.s.setModel(ID, { effort: 'max', by: BY })).reason], ['amazon-bedrock/model-a takes low, high, default, not max']);
  const c = setup(t, { open: conversation(C.id, '') });
  assert.deepEqual([(await c.s.setModel(ID, { effort: 'high', by: BY })).reason], ['OpenCode offers no effort for amazon-bedrock/model-c']);
  assert.deepEqual([(await s.s.setModel(ID, { by: BY })).reason, (await s.s.setModel('not an id!', { model: A.id })).reason],
    ['name a model, an effort or both', 'that is not an OpenCode conversation id']);
  assert.equal(fs.existsSync(path.join(s.dir, `${ID}.model.json`)), false, 'nothing was written');
});

test('a new model that does not offer the effort keeps its own, and says so', async (t) => {
  const conv = conversation(A.id, 'low');
  const s = setup(t, { open: conv });
  const r = await s.s.setModel(ID, { model: B.id, effort: 'low', by: BY });
  assert.deepEqual([r.outcome, r.effort, r.reason], ['set', 'default', 'amazon-bedrock/model-b takes medium, max, default, not low, so the effort is default']);
});

test('during a turn the model waits for the next message, and its effort is chosen then', async (t) => {
  const conv = conversation(A.id, 'low');
  const s = setup(t, { open: conv, state: 'working' });
  const r = await s.s.setModel(ID, { model: B.id, effort: 'max', by: BY });
  assert.deepEqual(conv.calls, [['setModel', B.id], ['preferEffort', 'max']]);
  assert.deepEqual([r.outcome, r.reason], ['set', 'the effort is set with the model before the next message, if amazon-bedrock/model-b offers it']);
  assert.deepEqual([r.effort, s.read().model, s.read().effort, !!s.read().change], ['max', B.id, 'max', true], 'the effort asked for, not the old model\'s option read during the turn');
  assert.deepEqual(s.notices, ['Supervisor "Codex lead" changed the model of "Docs pass" to Model B, effort max, as you asked.']);
  conv.effort = 'max';
  s.files.write(ID, conv);
  assert.deepEqual([s.read().effort, s.read().change && s.read().change.from], ['max', { model: A.id, effort: 'low' }], 'the change stays once the turn ends with that effort');
});

test('a backend error is answered with failed, and the file is not written', async (t) => {
  const conv = conversation(A.id, 'low');
  conv.setModel = async () => { throw new Error('OpenCode went away'); };
  const s = setup(t, { open: conv });
  assert.deepEqual(await s.s.setModel(ID, { model: B.id, by: BY }), { outcome: 'failed', reason: 'OpenCode went away', model: A.id, effort: 'low', label: A.id, from: { model: A.id, effort: 'low' } });
  assert.equal(fs.existsSync(path.join(s.dir, `${ID}.model.json`)), false);
});

test('shown nowhere: the choice is kept until the conversation opens', async (t) => {
  const s = setup(t);
  s.files.writeKept(ID, { model: A.id, effort: 'low' });
  const r = await s.s.setModel(ID, { model: B.id, effort: 'max', by: BY, shown: false });
  assert.deepEqual(r, { outcome: 'set', reason: 'no window shows the conversation; it uses this from when it opens', model: B.id, effort: 'max', label: 'Model B', from: { model: A.id, effort: 'low' } });
  assert.deepEqual(s.kept, [[ID, { model: B.id, effort: 'max' }]]);
  assert.deepEqual([s.read().model, s.read().effort, s.read().change.told, s.read().change.from], [B.id, 'max', false, { model: A.id, effort: 'low' }]);
  assert.deepEqual(s.notices, [], 'no window shows it, so no notice yet');
  const same = await s.s.setModel(ID, { model: B.id, by: BY, shown: false });
  assert.equal(same.outcome, 'unchanged');
  const failing = setup(t, { keep: async () => false });
  assert.deepEqual([(await failing.s.setModel(ID, { model: B.id, by: BY })).outcome], ['failed']);
});

test('the notice in English and in Chinese, as the supervisor badge picks its language', () => {
  assert.equal(noticeText('zh', { supervisor: 'Codex lead', conversation: 'Docs pass', label: 'Model B', effort: 'max' }),
    '主管「Codex lead」照你的要求把「Docs pass」的模型改成了 Model B，思考档位 max。');
  assert.equal(noticeText('en', { supervisor: 'Codex lead', conversation: 'Docs pass', label: 'Model C', effort: '' }),
    'Supervisor "Codex lead" changed the model of "Docs pass" to Model C, as you asked.');
  assert.deepEqual([languageOf('auto', 'zh-cn'), languageOf('auto', 'en'), languageOf('chinese', 'en'), languageOf('english', 'zh-tw'), languageOf('auto', 'zh-tw'), languageOf('chinese', 'zh-hk')], ['zh', 'en', 'zh', 'en', 'zh-tw', 'zh-tw']);
});

test('a Claude Code conversation takes only Claude Code\'s models, named as the picker names them', async (t) => {
  const CL = { id: 'claude/sonnet', invokeId: 'sonnet', name: 'Sonnet', providerId: 'claude' };
  const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-set-model-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const conv = conversation(A.id, '');
  conv.modelName = 'claude/opus';
  const files = createModelFiles({ dir: () => dir, models: () => [A, CL], now: () => 1765555200000 });
  const s = createSetModel({ manager: { get: (id) => (id === CC ? { conversation: conv, state: 'stopped', title: 'Night desk' } : null) },
    models: async () => [A, B, CL], engineOf: (id) => (id === CC ? 'claude' : 'opencode'), files, keep: async () => true, title: () => 'Night desk',
    notify: () => {}, language: () => 'en', now: () => 1765555300000, log: () => {} });
  const no = await s.setModel(CC, { model: A.id, by: BY });
  assert.deepEqual([no.outcome, no.reason], ['refused', 'Claude Code does not offer amazon-bedrock/model-a; it can switch to: Sonnet (sonnet)'],
    'the refusal names Claude Code\'s models as Claude Code does');
  EFFORTS[CL.id] = [];
  const yes = await s.setModel(CC, { model: 'claude/sonnet', by: BY });
  assert.deepEqual([yes.outcome, conv.calls[0]], ['set', ['setModel', 'claude/sonnet']]);
  assert.deepEqual([yes.model, yes.from.model], ['sonnet', 'opus'], 'the answer names the models without the engine\'s prefix');
  delete EFFORTS[CL.id];
});

test('a Codex conversation no window shows: its file names models as Codex does, and a supervisor\'s choice is checked against it as the picker names them', async (t) => {
  const TH = '01a20000-0000-7000-8000-0000000e0002';
  const CX = { id: 'codex/gpt-5.1-codex', invokeId: 'gpt-5.1-codex', name: 'GPT-5.1 Codex', providerId: 'codex' };
  const CY = { id: 'codex/gpt-5.1', invokeId: 'gpt-5.1', name: 'GPT-5.1', providerId: 'codex' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-set-model-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = createModelFiles({ dir: () => dir, models: () => [A, CX, CY], now: () => 1765555200000, as: (id) => (id === TH ? { agent: 'codex', prefix: 'codex/' } : null) });
  files.writeKept(TH, { model: CX.id, effort: 'high' }, null);
  const kept = [];
  const s = createSetModel({ manager: { get: () => null }, models: async () => [A, CX, CY], engineOf: (id) => (id === TH ? 'codex' : 'opencode'), files,
    keep: async (id, choice) => { kept.push(choice); return true; }, title: () => 'Night desk', notify: () => {}, language: () => 'en', now: () => 1765555300000, log: () => {} });
  const same = await s.setModel(TH, { model: 'gpt-5.1-codex', by: BY });
  assert.deepEqual([same.outcome, kept], ['unchanged', []], 'the model it has, named as Codex names it, changes nothing');
  const set = await s.setModel(TH, { model: 'gpt-5.1', effort: 'low', by: BY });
  assert.equal(set.outcome, 'set');
  const rec = JSON.parse(fs.readFileSync(path.join(dir, `${TH}.model.json`), 'utf8'));
  assert.deepEqual([rec.agent, rec.model, rec.effort, rec.change.from], ['codex', 'gpt-5.1', 'low', { model: 'gpt-5.1-codex', effort: 'high' }],
    'the file names the new model and the one before it as Codex does');
});

test('a Codex conversation takes its models named as Codex does, and an effort a listed model does not take is refused', async (t) => {
  const TH = '01a20000-0000-7000-8000-0000000e0003';
  const CX = { id: 'codex/gpt-5.1-codex', invokeId: 'gpt-5.1-codex', name: 'GPT-5.1 Codex', providerId: 'codex', efforts: ['low', 'medium', 'high'] };
  const CY = { id: 'codex/gpt-5.1', invokeId: 'gpt-5.1', name: 'GPT-5.1', providerId: 'codex', efforts: ['minimal', 'low'] };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-set-model-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = createModelFiles({ dir: () => dir, models: () => [A, CX, CY], now: () => 1765555200000, as: (id) => (id === TH ? { agent: 'codex', prefix: 'codex/' } : null) });
  files.writeKept(TH, { model: CX.id, effort: 'high' }, null);
  const rec = JSON.parse(fs.readFileSync(path.join(dir, `${TH}.model.json`), 'utf8'));
  assert.deepEqual(rec.choices, [{ model: 'gpt-5.1-codex', label: 'GPT-5.1 Codex', efforts: ['low', 'medium', 'high'] }, { model: 'gpt-5.1', label: 'GPT-5.1', efforts: ['minimal', 'low'] }],
    'every Codex model is listed with its own efforts');
  const kept = [];
  const s = createSetModel({ manager: { get: () => null }, models: async () => [A, CX, CY], engineOf: (id) => (id === TH ? 'codex' : 'opencode'), files,
    keep: async (id, choice) => { kept.push(choice); return true; }, title: () => 'Night desk', notify: () => {}, language: () => 'en', now: () => 1765555300000, log: () => {} });
  const no = await s.setModel(TH, { model: 'gpt-5.1', effort: 'high', by: BY });
  assert.deepEqual([no.outcome, no.reason, kept], ['refused', 'GPT-5.1 takes the efforts minimal, low, not high', []], 'the other model\'s efforts are known, so one it does not take is refused');
  const bad = await s.setModel(TH, { model: 'gpt-9', by: BY });
  assert.deepEqual([bad.outcome, bad.reason], ['refused', 'Codex has no model gpt-9 for this conversation; it can switch to gpt-5.1-codex, gpt-5.1']);
  const yes = await s.setModel(TH, { model: 'gpt-5.1', effort: 'minimal', by: BY });
  assert.deepEqual([yes.outcome, yes.model, yes.effort, yes.from], ['set', 'gpt-5.1', 'minimal', { model: 'gpt-5.1-codex', effort: 'high' }],
    'the answer names the models as Codex does');
});

test('the notice of a change kept while no window showed the conversation names it by its own title when the window has none yet', async (t) => {
  const TH = '01a20000-0000-7000-8000-0000000e0005';
  const CX = { id: 'codex/gpt-5.1-codex', invokeId: 'gpt-5.1-codex', name: 'GPT-5.1 Codex', providerId: 'codex', efforts: ['low', 'high'] };
  const CY = { id: 'codex/gpt-5.1', invokeId: 'gpt-5.1', name: 'GPT-5.1', providerId: 'codex', efforts: ['low', 'high'] };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-set-model-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let s = null;
  const files = createModelFiles({ dir: () => dir, models: () => [CX, CY], now: () => 1765555200000, as: () => ({ agent: 'codex', prefix: 'codex/' }),
    told: (id, change, rec, title) => s.told(id, change, rec, title) });
  files.writeKept(TH, { model: CX.id, effort: 'high' }, null);
  const notices = [];
  s = createSetModel({ manager: { get: () => null }, models: async () => [CX, CY], engineOf: () => 'codex', files, keep: async () => true,
    title: () => '', notify: (text) => notices.push(text), language: () => 'en', now: () => 1765555300000, log: () => {} });
  assert.equal((await s.setModel(TH, { model: 'gpt-5.1', effort: 'low', by: BY })).outcome, 'set');
  const conv = { modelName: CY.id, title: 'Import bank statements', options: () => [{ id: 'effort', value: 'low', values: [{ value: 'low' }, { value: 'high' }] }], on: () => () => {} };
  files.write(TH, conv);
  assert.deepEqual(notices, ['Supervisor "Codex lead" changed the model of "Import bank statements" to GPT-5.1, effort low, as you asked.'],
    'the conversation\'s title, not its id');
});

test("a conversation whose agent this window does not know is refused and logged, and nothing is written or kept", async (t) => {
  for (const [how, engineOf] of [['answers no engine', () => ''], ['throws', () => { throw new Error('gone'); }]]) {
    const s = setup(t, { open: conversation(A.id, 'low'), engineOf });
    const r = await s.s.setModel(ID, { model: B.id, effort: 'max', by: BY, shown: true });
    assert.deepEqual([r.outcome, r.reason], ['refused', 'no agent here knows this conversation'], `engineOf ${how}`);
    assert.ok(s.lines.includes(`a model change for ${ID}: no engine here knows the conversation`), JSON.stringify(s.lines));
    assert.equal(fs.existsSync(path.join(s.dir, `${ID}.model.json`)), false, 'no model file is written');
    assert.deepEqual([s.kept, s.notices], [[], []], 'nothing is kept and nobody is told');
  }
  const words = async (engineOf) => (await setup(t, { engineOf }).s.setModel('not an id!', { model: B.id, by: BY })).reason;
  assert.deepEqual([await words(() => ''), await words(() => 'antigravity'), await words(() => 'opencode'), await words(() => 'codex')],
    ['that is not a conversation id', 'that is not an Antigravity conversation id', 'that is not an OpenCode conversation id', 'that is not a Codex conversation id'],
    "an id that is no conversation's names the agent only when it is known");
});
