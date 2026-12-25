// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose agent goes on in the conversation host after its tab closed, with no window showing it, is
 * still open: a message reaches it without its tab coming to the front, opened here with no page (the session
 * manager's openUnshown), where tools run unasked too; one refused for Claude Code's "hold" opens no tab here; a supervisor's model
 * change applies to it now; and its own rename request is taken and confirmed. For each of the three agents, and with
 * the conversations in the window the restored tab is still brought forward as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const ap = require('../../src/host/agenttower-source');
const { createEngineSource, AGENTS } = require('../../src/host/engine-source');
const { createSetModel } = require('../../src/host/set-model');
const { createRetitles, OTHERS_WAIT_MS } = require('../../src/host/retitle');
const { createTitleRecords } = require('../../src/host/title-record');

const CC = 'c1a0d000-1111-4222-8333-4444cccc0001';
const CX = '01a20000-0000-7000-8000-0000cccc0002';
const OC = 'ses_0000cccc0003AliveQ';
const KINDS = [['claude', CC, 'Claude Code'], ['codex', CX, 'Codex'], ['opencode', OC, 'OpenCode']];
/* A message from another conversation, with the first line Agent Tower puts on it. */
const MESSAGE = 'Message from "Release lead" (codex:01a20000-0000-7000-8000-0000cccc0009), not from the user:\nRun the tests.';

/* A session manager with nothing open, where openUnshown() opens `id` with no page and send() records the text. */
function manager() {
  const open = new Map(), panels = new Map(), sent = [], unshown = [];
  return {
    open, panels, sent, unshown,
    has: (id) => open.has(id),
    get: (id) => open.get(id) || null,
    snapshot: (id) => (open.has(id) ? { sessionId: id, activity: 'stopped', cwd: '/w' } : null),
    list: () => [...open.keys()].map((id) => ({ sessionId: id, title: id, cwd: '/w', activity: 'stopped', state: 'stopped' })),
    panelOf: (id) => panels.get(id) || null,
    onDidChange: () => ({ dispose() {} }),
    send: (id, text) => { if (!open.has(id)) throw new Error('not open'); sent.push([id, text]); },
    async openUnshown(id) { unshown.push(id); open.set(id, { id, conversation: { id, runsUnasked: () => true }, state: 'stopped' }); return { ok: true }; },
  };
}

/* The source of agent `engine` over manager `m`, with the conversation host having `alive` open and no window on it. */
function sourceOf(engine, m, { alive = [], host = true, more = {} } = {}) {
  const loaded = [], shown = [], drafted = [];
  const deps = {
    manager: m, goesOn: () => host, hostUnshown: (id) => alive.includes(id), openUnshown: (id) => m.openUnshown(id),
    restored: () => false, load: async (id) => { loaded.push(id); return false; },
    show: async (id) => { shown.push(id); m.panels.set(id, { reveal() {} }); return true; },
    messages: { madeRequest: () => false, bypasses: () => true, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } },
    ...more,
  };
  let source;
  if (engine === 'opencode') {
    source = ap.createAgentTowerSource({ ...deps, planDir: () => '/p', reveal: async () => false, openHere: async () => false, trusted: () => true,
      isOwn: (id) => id === OC }).source;
  } else {
    const agent = AGENTS.find((a) => a.engine === engine);
    source = createEngineSource(agent, { ...deps, vscode, backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => ({ [CC]: 'claude', [CX]: 'codex' })[id] || '' },
      open: async () => true, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {} }).source;
  }
  return { source, loaded, shown, drafted };
}

for (const [engine, id, name] of KINDS) {
  test(`${name}: a message to a conversation whose agent goes on in the host with no window reaches it, opened here with no page`, async () => {
    const m = manager();
    const { source, loaded, shown } = sourceOf(engine, m, { alive: [id] });
    assert.equal(source.canDeliver(id), true, 'it can take a message here');
    const r = await source.deliverAnswer(id, 'Go on with the parser.', { deliveryId: `d-${engine}` });
    assert.equal(r.outcome, 'submitted');
    assert.deepEqual([m.unshown, m.sent, loaded, shown], [[id], [[id, 'Go on with the parser.']], [], []],
      'it opened with no page and took the message; no tab came to the front');
  });

  test(`${name}: a message from another conversation where tools run unasked reaches it opened here with no page, and goes into no box`, async () => {
    const m = manager();
    const { source, shown, drafted } = sourceOf(engine, m, { alive: [id] });
    const r = await source.deliverAnswer(id, MESSAGE, { deliveryId: `m-${engine}` });
    assert.equal(r.outcome, 'submitted');
    assert.deepEqual([m.unshown, m.sent, shown, drafted], [[id], [[id, MESSAGE]], [], []], 'sent as it came, with no tab and nothing in a box');
  });

  if (engine === 'claude') {
    test(`${name}: a message refused for crossSessionInbound "hold" opens no tab here, and goes into no box`, async () => {
      const m = manager();
      const { source, shown, drafted } = sourceOf(engine, m, { alive: [id], more: { inbound: () => 'hold' } });
      const r = await source.deliverAnswer(id, MESSAGE, { deliveryId: `h-${engine}` });
      assert.equal(r.outcome, 'notReceived');
      assert.match(r.reason, /"crossSessionInbound" to "hold"/);
      assert.deepEqual([shown, drafted, m.sent], [[], [], []], 'no tab opened here, and nothing went into its box or the conversation');
    });
  }

  test(`${name}: with no host holding it, or the conversations in the window, it takes no message`, async () => {
    const gone = sourceOf(engine, manager(), { alive: [] });
    assert.equal(gone.source.canDeliver(id), false, 'one the host does not have open is not open');
    const r = await gone.source.deliverAnswer(id, 'Hello', { deliveryId: `g-${engine}` });
    assert.equal(r.outcome, 'notReceived');
    const windowed = sourceOf(engine, manager(), { alive: [id], host: false });
    assert.equal(windowed.source.canDeliver(id), false, 'with the conversations in the window, closing its tab stopped it');
  });
}

test('a restored tab of a conversation that runs in the host takes a message with no page; in the window it is brought forward', async () => {
  for (const host of [true, false]) {
    const m = manager();
    const s = sourceOf('codex', m, { host, more: { restored: (x) => x === CX } });
    await s.source.deliverAnswer(CX, 'Hello', { deliveryId: `r-${host}` });
    assert.deepEqual([m.unshown, s.loaded], host ? [[CX], []] : [[], [CX]]);
  }
});

/* ── A supervisor's model change ── */
for (const [engine, id, name] of KINDS) {
  test(`${name}: a supervisor's model change to a conversation whose agent goes on in the host applies to it now`, async () => {
    const m = manager();
    const models = [{ id: engine === 'opencode' ? 'p/a' : `${engine}/a`, name: 'A', providerId: 'p' }, { id: engine === 'opencode' ? 'p/b' : `${engine}/b`, name: 'B', providerId: 'p' }];
    let current = models[0];
    const conv = { id, modelName: current.id, getModel: () => current.id, setModel: async (mm) => { current = mm; }, options: () => [], runsUnasked: () => true };
    m.openUnshown = async (x) => { m.unshown.push(x); m.open.set(x, { id: x, conversation: conv, state: 'stopped' }); return { ok: true }; };
    const kept = [];
    const told = [];
    const files = { currentOf: (c) => ({ model: c.getModel(), effort: '', efforts: [] }), read: () => null, write() {}, writeKept() {} };
    const gone = [];
    const sm = createSetModel({ manager: m, models: async () => models, engineOf: () => engine, files, keep: async (...a) => { kept.push(a); return true; },
      notify: (t) => told.push(t), inHost: (x) => x === id, openUnshown: (x) => m.openUnshown(x), letGo: (x) => gone.push(x) });
    const r = await sm.setModel(id, { model: models[1].id, by: { key: 'codex:lead', title: 'Lead' } });
    assert.deepEqual([r.outcome, current.id, m.unshown, kept.length, told.length, gone], ['set', models[1].id, [id], 0, 1, [id]],
      'it opened with no page and switched, and this window let go of it at once; nothing was kept for later, and this window told the user');
  });
}

/* ── A rename it asks for itself ── */
for (const [engine, id, name] of KINDS) {
  test(`${name}: a rename a conversation asks for with no window showing it is taken and confirmed from its history`, async () => {
    const plans = fs.mkdtempSync(path.join(os.tmpdir(), 'alive-retitle-'));
    const dir = path.join(plans, 'retitle');
    fs.mkdirSync(dir);
    const clock = { at: Date.UTC(2026, 10, 30, 8, 0) };
    const now = () => clock.at;
    const records = createTitleRecords({ dir: () => plans, now });
    const open = [], renamed = [], gone = [];
    let r;
    const tool = engine === 'claude' ? { name: 'Bash', input: { command: 'python3 /x/retitle.py <<\'EOF\'\nParser rewrite\nEOF' } }
      : { name: engine === 'codex' ? 'work_plan_set_title' : 'set_title', input: { title: 'Parser rewrite' } };
    const history = [{ type: 'toolCall', id: 'c1', ...tool, at: clock.at - 1000 }];
    r = createRetitles({ engine, dir: () => plans, ids: () => open, records, rename: async (x, t) => { renamed.push([x, t]); }, now, confirmMs: 50, pollMs: 60000,
      inHost: (x) => x === id && !open.includes(x),
      openUnshown: async (x) => { open.push(x); r.track(x, { on: () => () => {} }, history); return { ok: true }; },
      letGo: (x) => { gone.push(x); open.splice(open.indexOf(x), 1); } });
    const KEY = '19c3f0a1b2c3abcdef12';
    fs.writeFileSync(path.join(dir, `${KEY}.json`), JSON.stringify({ format: 1, key: KEY, agent: name, sessionId: id, title: 'Parser rewrite', at: clock.at, via: engine === 'claude' ? 'script' : 'tool' }));
    await r.take(`${KEY}.json`);
    assert.ok(fs.existsSync(path.join(dir, `${KEY}.json`)), 'it is left for a window that shows it at first');
    clock.at += OTHERS_WAIT_MS;
    await r.take(`${KEY}.json`);
    const a = JSON.parse(fs.readFileSync(path.join(dir, `${KEY}.result.json`), 'utf8'));
    assert.deepEqual([a.outcome, gone, open, renamed], ['done', [id], [], [[id, 'Parser rewrite']]], 'renamed, and let go of here once answered');
    r.dispose();
  });
}

test('without the host, a rename of a conversation no window has open is left alone', async () => {
  const plans = fs.mkdtempSync(path.join(os.tmpdir(), 'alive-retitle-'));
  const dir = path.join(plans, 'retitle');
  fs.mkdirSync(dir);
  const clock = { at: Date.UTC(2026, 10, 30, 8, 0) };
  const r = createRetitles({ engine: 'codex', dir: () => plans, ids: () => [], records: createTitleRecords({ dir: () => plans, now: () => clock.at }), rename: async () => {}, now: () => clock.at, pollMs: 60000 });
  const KEY = '19c3f0a1b2c3abcdef13';
  fs.writeFileSync(path.join(dir, `${KEY}.json`), JSON.stringify({ format: 1, key: KEY, agent: 'Codex', sessionId: CX, title: 'X', at: clock.at, via: 'tool' }));
  clock.at += OTHERS_WAIT_MS * 2;
  await r.take(`${KEY}.json`);
  assert.deepEqual(fs.readdirSync(dir), [`${KEY}.json`]);
  r.dispose();
});

