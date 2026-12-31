// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Recent models on an OpenCode page beside a Codex page's (src/host/recent-models.js, media/recent-models.js):
 * each kind of conversation keeps a list of its own, and an OpenCode entry names its provider; the rows leave out a
 * model no longer listed and an effort the model in use does not take, and the entries stay; an OpenCode page's list is
 * written only once a pick made on the page is set and nothing else has been picked for a moment, never as the page
 * asks for it or lists its models (src/ui/chat-panel.js setModel, setOption, chat/index.js); the one who hears a pick
 * kept gets what was read as it was made; the picks a closing window keeps also go to its file, which the next window
 * puts into the list only where the global state did not take them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/recent-models.js');
const recent = require('../../src/host/recent-models');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const OC_KEY = 'agentTower.chat.openCodeRecentModels';
const CX_KEY = 'agentTower.chat.codexRecentModels';
const EF_KEY = 'agentTower.chat.openCodeEfforts';
const drained = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

const US = 'amazon-bedrock/us.anthropic.claude-haiku-4-5';
const DIRECT = 'anthropic/claude-haiku-4-5';
const PICKLE = 'opencode/big-pickle';
/* OpenCode's models as its model option lists them (src/opencode/mapper.js modelsFromConfig): one model of two
   providers, and a third. */
const OC_MODELS = Object.freeze([
  { id: US, name: 'Claude Haiku 4.5 (US)', vendor: 'amazon-bedrock', providerId: 'amazon-bedrock' },
  { id: DIRECT, name: 'Claude Haiku 4.5', vendor: 'anthropic', providerId: 'anthropic' },
  { id: PICKLE, name: 'Big Pickle', vendor: 'opencode', providerId: 'opencode' },
].map(Object.freeze));

/* The extension's global state, with each write it took. */
function memoOf(init = {}) {
  const store = { ...init };
  const writes = [];
  return { store, writes, get: (k, d) => (k in store ? store[k] : d), update: async (k, v) => { writes.push([k, v]); store[k] = v; } };
}
/* Timers of the test's: run() fires those still set. */
function timersOf() {
  const set = [];
  return {
    set,
    setTimer: (fn, ms) => { const t = { fn, ms, on: true }; set.push(t); return t; },
    clearTimer: (t) => { if (t) t.on = false; },
    run: () => { for (const t of set.filter((x) => x.on)) { t.on = false; t.fn(); } },
  };
}

test("Codex's and OpenCode's lists are kept apart, and an OpenCode entry is its model with its provider", () => {
  assert.equal(recent.RECENT_KEYS.codex, CX_KEY);
  assert.equal(recent.RECENT_KEYS.opencode, OC_KEY);
  assert.deepEqual(R.withRecent([], { model: 'codex/gpt-5.5', effort: 'high' }), [{ model: 'gpt-5.5', effort: 'high', tier: null }], "a Codex entry, without Codex's prefix, as before");
  let list = R.withRecent([], { model: US, effort: 'high' }, 'opencode');
  list = R.withRecent(list, { model: DIRECT, effort: 'high' }, 'opencode');
  list = R.withRecent(list, { model: US, effort: 'default' }, 'opencode');
  assert.deepEqual(list, [{ model: US, effort: '' }, { model: DIRECT, effort: 'high' }, { model: US, effort: 'high' }],
    "one model of two providers is two entries, with no speed, and OpenCode's default effort is kept as ''");
  assert.deepEqual(R.withRecent(list, { model: DIRECT, effort: 'high' }, 'opencode'), [{ model: DIRECT, effort: 'high' }, { model: US, effort: '' }, { model: US, effort: 'high' }],
    'a combination picked again goes first, once');
  assert.equal(R.withRecent(Array.from({ length: 40 }, (_, i) => ({ model: `p/m${i}`, effort: '' })), { model: 'p/new' }, 'opencode').length, R.MAX_RECENT);
});

test("an OpenCode page's rows leave out a model no longer listed and an effort the model in use does not take, and the entries stay", () => {
  const kept = [
    { model: 'opencode/gone', effort: 'high' },
    { model: US, effort: 'max' },
    { model: DIRECT, effort: 'max' },
    { model: US, effort: 'high' },
    { model: US, effort: '' },
    { model: PICKLE, effort: '' },
  ];
  const before = JSON.stringify(kept);
  const at = (o) => R.recentRows({ kind: 'opencode', recent: kept, models: OC_MODELS, current: { model: US, effort: 'high' }, efforts: ['default', 'low', 'medium', 'high'], ...o });
  assert.deepEqual(at(), [
    { model: DIRECT, name: 'Claude Haiku 4.5', effort: 'max', provider: 'anthropic' },
    { model: US, name: 'Claude Haiku 4.5 (US)', effort: 'high', provider: 'amazon-bedrock' },
    { model: US, name: 'Claude Haiku 4.5 (US)', effort: '', provider: 'amazon-bedrock' },
  ], "three at most, the latest first: none for a model gone from the list, none for an effort the model in use does not take; another model's efforts OpenCode does not name, so its row stays");
  assert.equal(JSON.stringify(kept), before, 'the entries left out are kept');
  assert.equal(at({ models: [...OC_MODELS, { id: 'opencode/gone', name: 'Gone', vendor: 'opencode' }] })[0].model, 'opencode/gone', 'and show again once the list has their model');
  assert.deepEqual(at({ current: { model: DIRECT, effort: '' }, efforts: ['default', 'low'] }).map((r) => `${r.model}:${r.effort}`),
    [`${US}:max`, `${US}:high`, `${US}:`], "the efforts weighed are the model in use's");
  assert.deepEqual(R.recentRows({ kind: 'opencode', recent: [{ model: PICKLE, effort: 'high' }, { model: PICKLE, effort: '' }], models: OC_MODELS,
    current: { model: PICKLE, effort: '' }, efforts: [] }).map((r) => r.effort), [''], 'a model in use that takes no effort keeps its row of none');
  assert.equal(at({ efforts: null }).length, 3, 'while the efforts are not known, no effort is left out');
  assert.deepEqual(R.recentRows({ kind: 'opencode', recent: [], models: OC_MODELS, current: { model: US, effort: 'high' }, efforts: ['high'] }), [],
    'with nothing picked there are no rows: no model in use and no other model of the list stands in');
});

test("an OpenCode page's list is written once a pick is set and nothing else has been picked for a moment, and never as the page asks for it", async () => {
  const codex = [{ model: 'gpt-5.5', effort: 'high', tier: null }];
  const memo = memoOf({ [CX_KEY]: codex });
  const t = timersOf();
  let model = US;
  let effort = 'default';
  const conversation = { getModel: () => model, options: () => [{ id: 'mode', value: 'build' }, { id: 'effort', value: effort }] };
  const posts = [];
  const p = recent.createRecentPicks({ memo, conversation, post: (m) => posts.push(m), setTimer: t.setTimer, clearTimer: t.clearTimer });
  assert.equal(p.onMessage({ type: 'recentModels' }), true, 'it takes the page asking');
  assert.deepEqual(posts.pop(), { type: 'recentModels', entries: [] });
  assert.equal(p.onMessage({ type: 'cxChromeRecent', seq: 1 }), false, "and no other page's message");
  assert.deepEqual(memo.writes, [], 'asked, it writes nothing');

  /* A drag across the effort slider: one pick a level, and one entry, the level it ends on. */
  for (const e of ['low', 'medium', 'high']) { effort = e; p.picked({ effort: e }); }
  assert.deepEqual(memo.writes, [], 'nothing while the picks follow each other');
  assert.equal(t.set.filter((x) => x.on).length, 1, 'one timer waits');
  assert.equal(t.set[t.set.length - 1].ms, recent.PICK_QUIET_MS);
  t.run();
  const ocWrites = () => memo.writes.filter(([k]) => k === OC_KEY);
  assert.deepEqual(ocWrites(), [[OC_KEY, [{ model: US, effort: 'high' }]]]);
  assert.deepEqual(posts.pop(), { type: 'recentModels', entries: [{ model: US, effort: 'high' }] }, 'the page is told the entries once one is kept');

  /* A model, then its effort. */
  model = DIRECT;
  p.picked({ model: DIRECT });
  effort = 'low';
  p.picked({ effort: 'low' });
  t.run();
  /* A model alone: the effort the conversation has for it once nothing has been picked for a while. */
  model = PICKLE;
  effort = 'high';
  p.picked({ model: PICKLE });
  effort = 'default';
  t.run();
  /* A row of Recent models names its effort, whatever the conversation reports meanwhile. */
  model = US;
  p.picked({ model: US, effort: 'high' });
  t.run();
  assert.deepEqual(memo.store[OC_KEY], [{ model: US, effort: 'high' }, { model: PICKLE, effort: '' }, { model: DIRECT, effort: 'low' }]);
  assert.equal(ocWrites().length, 4, 'one write for each pick kept');
  assert.deepEqual(memo.store[EF_KEY], { [DIRECT]: 'low', [PICKLE]: 'default', [US]: 'high' },
    'the effort of each pick is kept for its model too, Default as such, for the next conversation and the next pick of that model');
  assert.equal(recent.openCodeEffortOf(memo, PICKLE), 'default');
  assert.equal(memo.store[CX_KEY], codex, "Codex's list is left as it was");
  assert.ok(memo.writes.every(([k]) => k === OC_KEY || k === EF_KEY), "and nothing but OpenCode's is written");

  p.onMessage({ type: 'recentModels' });
  const written = memo.writes.length;
  assert.equal(ocWrites().length, 4, 'asking again writes nothing');
  t.run();
  assert.equal(memo.writes.length, written, 'nor does a timer with no pick');

  /* An effort, then another model before the moment has passed: the effort stays with the model it was picked with. */
  effort = 'low';
  p.picked({ effort: 'low' });
  model = DIRECT;
  effort = 'default';
  p.picked({ model: DIRECT });
  t.run();
  assert.deepEqual(memo.store[OC_KEY].slice(0, 2), [{ model: DIRECT, effort: '' }, { model: US, effort: 'low' }], 'an entry each');
  assert.equal(recent.openCodeEffortOf(memo, US), 'low', 'the effort picked is the one kept for that model');
  model = US;

  p.picked({ effort: 'low' });
  const told = posts.length;
  const kept = ocWrites().length;
  p.dispose();
  assert.equal(ocWrites().length, kept + 1, 'a pick still waiting is kept as the page goes');
  assert.deepEqual(ocWrites().at(-1)[1][0], { model: US, effort: 'low' });
  assert.equal(posts.length, told, 'and nothing more is said to it');
  p.picked({ effort: 'high' });
  t.run();
  assert.equal(ocWrites().length, kept + 1, 'a page gone picks nothing');

  /* A pick waiting on a page is kept at once when a new conversation is about to read the model picked last. */
  const q = recent.createRecentPicks({ memo, conversation, setTimer: t.setTimer, clearTimer: t.clearTimer });
  model = PICKLE;
  q.picked({ model: PICKLE, effort: 'high' });
  await recent.settleRecentPicks();
  assert.equal(recent.lastOpenCodeModel(memo), PICKLE, 'settleRecentPicks() keeps it');
  q.dispose();
  model = US;
  await recent.keepOpenCodePick(memo, { model: DIRECT });
  assert.deepEqual([memo.store[OC_KEY][0], recent.openCodeEffortOf(memo, DIRECT)], [{ model: DIRECT, effort: '' }, 'default'],
    'a model picked with the model picker goes first, with the effort last picked with it (Default, kept in the list as none)');

  const none = recent.createRecentPicks({ memo: null, conversation, setTimer: t.setTimer, clearTimer: t.clearTimer });
  none.picked({ effort: 'high' });
  t.run();
  none.dispose();
});

test("the one who hears a pick kept gets what keepPicksIn's context() gave as the pick was made, however much later it is kept", async () => {
  const memo = memoOf();
  const t = timersOf();
  let model = US;
  let effort = 'default';
  const conversation = { getModel: () => model, options: () => [{ id: 'effort', value: effort }] };
  const heard = [];
  let now = 'a';
  recent.keepPicksIn((pick) => heard.push(pick), () => now);
  try {
    const p = recent.createRecentPicks({ memo, conversation, setTimer: t.setTimer, clearTimer: t.clearTimer });
    model = DIRECT;
    p.picked({ model: DIRECT });
    now = 'b';
    t.run();
    assert.deepEqual(heard, [{ model: DIRECT, effort: 'default', context: 'a' }], 'what it gave as the model was picked, not as the pick was kept');

    /* A drag across the effort slider is still one entry, the level it ends on, with what was read at that level. */
    for (const [e, c] of [['low', 'c'], ['medium', 'd'], ['high', 'e']]) { now = c; effort = e; p.picked({ effort: e }); }
    now = 'f';
    t.run();
    assert.deepEqual(heard.slice(1), [{ model: DIRECT, effort: 'high', context: 'e' }]);

    /* An effort waiting for its model's entry as another model is picked: each entry with what was read as it was made. */
    now = 'g';
    effort = 'low';
    p.picked({ effort: 'low' });
    now = 'h';
    model = PICKLE;
    p.picked({ model: PICKLE });
    now = 'i';
    t.run();
    assert.deepEqual(heard.slice(2).map((h) => `${h.model}:${h.effort}:${h.context}`), [`${DIRECT}:low:g`, `${PICKLE}:low:h`]);

    /* Kept at once, as the window closes. */
    now = 'j';
    p.picked({ model: US, effort: 'high' });
    now = 'k';
    await recent.settleRecentPicks();
    assert.deepEqual(heard.at(-1), { model: US, effort: 'high', context: 'j' });

    /* A pick kept as it is made reads nothing. */
    await recent.keepOpenCodePick(memo, { model: DIRECT, effort: 'low' });
    assert.equal(heard.at(-1).model, DIRECT);
    assert.equal(heard.at(-1).context, undefined);
    p.dispose();
  } finally {
    recent.keepPicksIn(null);
  }
});

test('the picks a closing window keeps go to its file too, and the next window puts them into Recent models only where the global state did not take them', async () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'at-closing-picks-'));
  const file = path.join(dir, '4242.json');
  const t = timersOf();
  let model = US;
  let effort = 'default';
  const conversation = { getModel: () => model, options: () => [{ id: 'effort', value: effort }] };
  const was = [{ model: PICKLE, effort: '' }];
  /* The closing window's global state, and the next window's, which has none of what the first wrote as it closed. */
  const closing = memoOf({ [OC_KEY]: was, [EF_KEY]: { [PICKLE]: 'default' } });
  const kept = memoOf({ [OC_KEY]: was, [EF_KEY]: { [PICKLE]: 'default' } });

  /* Nothing waiting: no file. */
  await recent.settleRecentPicks({ closing: file });
  assert.ok(!fs.existsSync(file), 'with no pick waiting nothing is written');

  /* A drag across the effort slider and another model, both still waiting as the window closes. */
  const p = recent.createRecentPicks({ memo: closing, conversation, setTimer: t.setTimer, clearTimer: t.clearTimer });
  for (const e of ['low', 'medium', 'high']) { effort = e; p.picked({ effort: e }); }
  const q = recent.createRecentPicks({ memo: closing, conversation, setTimer: t.setTimer, clearTimer: t.clearTimer });
  model = DIRECT;
  effort = 'low';
  q.picked({ model: DIRECT });
  await recent.settleRecentPicks({ closing: file });
  const written = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(written.before, was, 'the list as it was before them');
  assert.deepEqual(written.picks, [{ model: US, effort: 'high' }, { model: DIRECT, effort: 'low' }], 'each pick kept, in order, the drag as the level it ends on');
  assert.deepEqual(fs.readdirSync(dir), ['4242.json'], 'and no temporary file is left');
  p.dispose();
  q.dispose();

  /* The next window, whose global state has the list as it was: the picks go first, the later one first. */
  fs.writeFileSync(path.join(dir, '4243.json.4243.ab12.tmp'), 'not yet renamed');
  await recent.foldClosingPicks(kept, dir);
  assert.deepEqual(kept.store[OC_KEY], [{ model: DIRECT, effort: 'low' }, { model: US, effort: 'high' }, { model: PICKLE, effort: '' }]);
  assert.deepEqual(kept.store[EF_KEY], { [PICKLE]: 'default', [US]: 'high', [DIRECT]: 'low' });
  assert.deepEqual(fs.readdirSync(dir), ['4243.json.4243.ab12.tmp'], 'the file is taken out, and a temporary one of another window left alone');

  /* A window whose global state took the writes, or that another window has written since: the file changes nothing. */
  fs.writeFileSync(file, JSON.stringify(written));
  const since = memoOf({ [OC_KEY]: [{ model: DIRECT, effort: 'high' }, ...was] });
  await recent.foldClosingPicks(since, dir);
  assert.deepEqual(since.writes, [], 'nothing is written where the list is not as it was');
  assert.ok(!fs.existsSync(file), 'and the file is taken out all the same');

  /* No folder, or no global state: nothing. */
  const writes = kept.writes.length;
  await recent.foldClosingPicks(kept, path.join(dir, 'none'));
  await recent.foldClosingPicks(null, dir);
  assert.equal(kept.writes.length, writes);
  /* The folder the window gives (chat/index.js) keeps its name: a file an earlier version wrote there as it closed is
     read by the next window whatever its version. */
  assert.equal(require('../../src/host/closing-writes').dirOf('opencode-picks'), path.join(require('../../src/paths').root(), 'opencode-picks-closing'));
});

/* An OpenCode conversation with its page, the page's Recent models a part that records what it is told. */
async function oc() {
  const vscode = createFakeVscode();
  vscode.workspace.textDocuments = [];
  vscode.window.tabGroups = { all: [], close: async () => {} };
  const panel = createFakePanel();
  const c = createFakeConversation();
  c.engine = 'opencode';
  c.id = 'ses_recent';
  c.cwd = '/w';
  const calls = [];
  const s = { model: US, effort: 'default', fail: false };
  c.getModel = () => s.model;
  c.setModel = async (m) => { calls.push(['setModel', m.id]); if (s.fail) throw new Error('refused'); s.model = m.id; };
  c.preferEffort = (v) => calls.push(['preferEffort', v]);
  c.options = () => [{ id: 'mode', name: 'Mode', value: 'build', values: [{ value: 'build' }, { value: 'plan' }] },
    { id: 'effort', name: 'Effort', value: s.effort, values: ['default', 'low', 'high'].map((value) => ({ value })) }];
  c.setOption = async (id, v) => { calls.push(['setOption', id, v]); if (id === 'effort') s.effort = v; };
  const told = [];
  const recentPicks = { picked: (x) => told.push(x), onMessage: (m) => { if (m && m.type === 'recentModels') { told.push('asked'); return true; } return false; } };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => OC_MODELS.map((m) => ({ ...m })), respond() {}, recentPicks });
  chat.onMessage({ type: 'ready' });
  await drained();
  return { c, s, chat, calls, told, panel };
}

test("an OpenCode page's picks of a model and an effort reach Recent models once set, a row's effort before its model, and the page loading picks nothing", async () => {
  const { s, chat, calls, told, panel } = await oc();
  const ids = [];
  chat.modelPicked = (id) => ids.push(id);
  assert.ok(panel.posted.some((m) => m.type === 'models'), 'the page has its list of models');
  assert.deepEqual(told, [], 'the page loading and its models listed are no pick');
  chat.onMessage({ type: 'recentModels' });
  chat.onMessage({ type: 'setModel', id: DIRECT });
  await drained();
  chat.onMessage({ type: 'setOption', id: 'effort', value: 'high' });
  chat.onMessage({ type: 'setOption', id: 'mode', value: 'plan' });
  await drained();
  chat.onMessage({ type: 'setModel', id: US, effort: 'low' });
  await drained();
  assert.deepEqual(told, ['asked', { model: DIRECT }, { effort: 'high' }, { model: US, effort: 'low' }], 'a model, an effort and a row of Recent models; the mode is none of them');
  assert.deepEqual(calls, [['setModel', DIRECT], ['setOption', 'effort', 'high'], ['setOption', 'mode', 'plan'], ['preferEffort', 'low'], ['setModel', US]],
    "a row's effort is given before its model is set, for OpenCode to set once the model is");
  s.fail = true;
  chat.onMessage({ type: 'setModel', id: PICKLE });
  await drained();
  chat.onMessage({ type: 'setOption', id: 'effort', value: 'nonsense' });
  await drained();
  assert.equal(told.length, 4, 'a pick that fails, and an effort the conversation does not offer, are none');
  assert.deepEqual(ids, [DIRECT, US], 'the window is told the models picked that were set, which it keeps as the last one used');

  /* A model picked without an effort takes the effort last picked with it, given before the model is set. */
  s.fail = false;
  chat.recentPicks.effortFor = (id) => (id === DIRECT ? 'high' : '');
  calls.length = 0;
  chat.onMessage({ type: 'setModel', id: DIRECT });
  await drained();
  chat.onMessage({ type: 'setModel', id: PICKLE });
  await drained();
  assert.deepEqual(calls, [['preferEffort', 'high'], ['setModel', DIRECT], ['setModel', PICKLE]], 'and none for a model no effort was picked with');
  assert.deepEqual(told.slice(-2), [{ model: DIRECT }, { model: PICKLE }], 'the pick is told as the model alone');
});

test('the page loads media/recent-models.js before chat.js, and an OpenCode page alone has Recent models in its model menu', () => {
  const files = require('../../src/ui/page-files');
  const at = (name) => files.SCRIPTS.findIndex((e) => e[0] === 'media' && e[1] === name);
  assert.ok(at('recent-models.js') >= 0 && at('recent-models.js') < at('chat.js'), 'window.RecentModels is there when chat.js starts');
  const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(INDEX, /const ocRecent = conv\.engine === 'opencode' \? createRecentPicks\(\{ memo, conversation: conv,/);
  assert.match(INDEX, /recentPicks: ocRecent \|\| undefined,/);
  const PAGE = chatText.script();
  assert.match(PAGE, /const RM = AGENT === 'OpenCode' && window\.RecentModels \? window\.RecentModels : null;/);
  assert.match(PAGE, /RM\.recentRows\(\{ kind: 'opencode', recent: recentKept, models: models\.list,/, 'its rows from the models the page lists');
});
