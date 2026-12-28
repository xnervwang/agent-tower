// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/temporary.js and the parts of src/host/session-source.js and src/host/agenttower-source.js that
 * serve Agent Tower's temporary conversations.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const temporary = require('../../src/host/temporary');
const { createSessionSource } = require('../../src/host/session-source');
const { createAgentTowerSource } = require('../../src/host/agenttower-source');
const workplan = require('../../src/workplan');

const SOURCE = 'opencode-plus';
const ID = 'ses_temporary000000000001';
const KID = 'ses_temporary0000000000k1';
const GRANDKID = 'ses_temporary0000000000k2';
const OTHER = 'ses_temporary0000000other';
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/* A fake Agent Tower with the members of its feature 'temporary'; `ids` are the conversations it has registered as
   temporary for this source. */
function fakeCore({ features = ['temporary'], addAnswer = { ok: true, reason: '' }, members = true } = {}) {
  const listeners = new Set();
  const core = {
    features,
    ids: new Set(),
    added: [],
    fire(sourceId = SOURCE) { for (const fn of [...listeners]) fn({ sourceId }); },
    listeners,
  };
  if (members) {
    Object.assign(core, {
      isTemporary: (sourceId, id) => sourceId === SOURCE && core.ids.has(id),
      temporaryIds: (sourceId) => Object.freeze(sourceId === SOURCE ? [...core.ids].sort() : []),
      onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      async addTemporary(sourceId, id, opts) {
        core.added.push([sourceId, id, opts]);
        if (addAnswer.ok) { core.ids.add(id); core.fire(); }
        return addAnswer;
      },
    });
  }
  return core;
}

/* A tracker whose confirmation timer the test runs by hand. */
function tracker(opts = {}) {
  const timers = [];
  const t = temporary.createTemporary({ sourceId: SOURCE, setTimeout: (fn, ms) => { const h = { fn, ms, cleared: false }; timers.push(h); return h; },
    clearTimeout: (h) => { if (h) h.cleared = true; }, ...opts });
  return { t, timers, run: async () => { for (const h of timers.splice(0)) if (!h.cleared) h.fn(); await settle(); } };
}

test('descendants: a conversation\'s subagents and theirs, from OpenCode\'s records', () => {
  const records = [{ id: ID }, { id: KID, parentId: ID }, { id: GRANDKID, parentId: KID }, { id: OTHER }, { id: 'ses_x', parentId: OTHER }];
  assert.deepEqual(temporary.descendants(records, ID), [KID, GRANDKID]);
  assert.deepEqual(temporary.descendants(records, OTHER), ['ses_x']);
  assert.deepEqual(temporary.descendants(records, 'ses_none'), []);
});

test('the tracker is supported only by an Agent Tower with the feature and all its members', () => {
  const { t } = tracker();
  let told = 0;
  t.onDidChange(() => { told++; });
  assert.equal(t.supported(), false, 'nothing attached');
  assert.equal(t.attach(fakeCore({ features: [] })), false, 'no feature');
  assert.equal(t.attach(fakeCore({ members: false })), false, 'the feature without its members');
  const core = fakeCore();
  const before = told;
  assert.equal(t.attach(core), true);
  assert.ok(told > before, 'attaching tells the tabs to look again');
  assert.equal(t.is(ID), false);
  core.ids.add(ID);
  const n = told;
  core.fire();
  assert.equal(t.is(ID), true);
  assert.equal(t.registered(ID), true);
  assert.equal(told, n + 1, 'a change for this source is passed on');
  core.fire('claude-code');
  assert.equal(told, n + 1, 'a change for another source is not passed on');
  core.ids.delete(ID);
  core.fire();
  assert.equal(t.is(ID), false, 'kept as an ordinary conversation: no hourglass');
  t.attach(null);
  assert.equal(t.supported(), false);
  assert.equal(core.listeners.size, 0, 'the listener is disposed with the Agent Tower it was attached to');
});

test('the tracker marks a conversation started here at once', async () => {
  const core = fakeCore();
  const { t, timers, run } = tracker();
  t.attach(core);
  t.starting(ID);
  assert.equal(t.is(ID), true, 'marked before Agent Tower has heard of it');
  assert.equal(t.registered(ID), false);
  t.answered(ID);
  assert.equal(timers.length, 1);
  core.ids.add(ID);
  core.fire();
  assert.equal(timers[0].cleared, true, 'Agent Tower registered it from the answer, so the timer is cancelled');
  await run();
  assert.deepEqual(core.added, []);
  core.ids.delete(ID);
  core.fire();
  assert.equal(t.is(ID), false, 'Keep takes the mark off');
});

test('the tracker: this window registers a conversation Agent Tower left unregistered', async () => {
  const core = fakeCore();
  const { t, timers, run } = tracker({ confirmMs: 1234 });
  t.attach(core);
  t.starting(ID);
  t.answered(ID);
  assert.equal(timers[0].ms, 1234);
  await run();
  assert.deepEqual(core.added, [[SOURCE, ID, { by: 'source' }]]);
  assert.equal(t.registered(ID), true);
  assert.equal(t.is(ID), true);

  const refusing = fakeCore({ addAnswer: { ok: false, reason: 'only a new conversation can be made temporary this way' } });
  const logged = [];
  const second = tracker({ log: (l) => logged.push(l) });
  second.t.attach(refusing);
  second.t.answered(OTHER);
  assert.equal(second.t.is(OTHER), true, 'an answer without a start still marks it until Agent Tower replies');
  await second.run();
  assert.equal(second.t.is(OTHER), false);
  assert.ok(logged.some((l) => /did not register .* as temporary: only a new conversation/.test(l)), logged.join('\n'));
});

test('the tracker: register() marks as temporary a conversation this window started on its own, and registers it at once', async () => {
  const core = fakeCore();
  const { t, timers } = tracker();
  t.attach(core);
  assert.equal(t.sourceId, SOURCE, 'the tracker names the source it registers under');
  t.starting(ID);
  t.answered(ID);
  const done = t.register(ID);
  assert.equal(t.is(ID), true, 'marked while Agent Tower is asked');
  await done;
  assert.deepEqual(core.added, [[SOURCE, ID, { by: 'source' }]], 'registered now, by its source');
  assert.equal(timers[0].cleared, true, 'the timer an answer set for a later confirmation is cleared');
  assert.equal(t.registered(ID), true);
  await t.register(ID);
  assert.equal(core.added.length, 1, 'one registered already is not asked for again');

  const refusing = fakeCore({ addAnswer: { ok: false, reason: 'this window is in Restricted Mode' } });
  const second = tracker();
  second.t.attach(refusing);
  await second.t.register(OTHER);
  assert.equal(second.t.is(OTHER), false, 'the mark goes when Agent Tower refuses');
});

test('one record per source: each engine\'s conversations are marked and registered under its own source', async () => {
  const THREAD = '0a1b2c3d-0000-4000-8000-00000000000c';
  const listeners = new Set();
  const core = {
    features: ['temporary'],
    ids: { [SOURCE]: new Set(), codex: new Set() },
    added: [],
    isTemporary: (sourceId, id) => !!core.ids[sourceId] && core.ids[sourceId].has(id),
    temporaryIds: (sourceId) => Object.freeze([...(core.ids[sourceId] || [])].sort()),
    onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    fire(sourceId) { for (const fn of [...listeners]) fn({ sourceId }); },
    async addTemporary(sourceId, id, opts) { core.added.push([sourceId, id, opts]); core.ids[sourceId].add(id); core.fire(sourceId); return { ok: true, reason: '' }; },
  };
  const engines = { [ID]: 'opencode', [THREAD]: 'codex' };
  const timers = [];
  const all = temporary.createTemporaries({ sources: { opencode: SOURCE, codex: 'codex' }, engineOf: (id) => engines[id] || '',
    setTimeout: (fn) => { timers.push(fn); return { unref() {} }; }, clearTimeout: () => {} });
  let told = 0;
  const sub = all.onDidChange(() => { told++; });
  assert.notEqual(all.of('codex'), all.of('opencode'));
  assert.equal(all.of('claude'), all.of('opencode'), 'an engine with no source of its own falls back to OpenCode\'s');
  assert.equal(all.forId(THREAD), all.of('codex'));
  assert.equal(all.forId('ses_unknown000000000001'), all.of('opencode'), 'an id whose engine is not known yet');
  all.of('opencode').attach(core);
  all.of('codex').attach(core);

  core.ids.codex.add(THREAD);
  const before = told;
  core.fire('codex');
  assert.equal(all.is(THREAD), true, 'a Codex conversation Agent Tower registered under Codex gets the hourglass');
  assert.equal(all.of('opencode').is(THREAD), false, 'OpenCode\'s record does not have it');
  assert.ok(told > before, 'a change of either source tells the tabs to look again');
  delete engines[THREAD];
  assert.equal(all.is(THREAD), true, 'is() asks every source, for a restored tab whose engine is not known yet');
  engines[THREAD] = 'codex';

  const NEW = '0a1b2c3d-0000-4000-8000-00000000000d';
  engines[NEW] = 'codex';
  all.of('codex').starting(NEW);
  all.forId(NEW).answered(NEW);
  assert.equal(all.is(NEW), true);
  for (const fn of timers.splice(0)) fn();
  await settle();
  assert.deepEqual(core.added, [['codex', NEW, { by: 'source' }]], 'registered under the Codex source');

  sub.dispose();
  const n = told;
  core.fire('codex');
  assert.equal(told, n, 'a disposed listener hears nothing');
  all.dispose();
  assert.equal(listeners.size, 0, 'disposing drops every source\'s listener');
  assert.throws(() => temporary.createTemporaries({ sources: { codex: 'codex' } }), /no source is given for opencode/);
});

/* session-source with fakes; `rec` are OpenCode's records. */
function sessions({ core = null, records = [], here = {}, holders = {}, places = {}, active = [], tabs = [], create = async () => ID } = {}) {
  const calls = [];
  const t = temporary.createTemporary({ sourceId: SOURCE });
  if (core) t.attach(core);
  const source = createSessionSource({
    index: { list: async () => records, all: async () => records, stamp: async () => 's', invalidate: () => calls.push(['invalidate']) },
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set(active) }), placesOf: (r) => places[r.id] || [], kindOf: () => 'user', noteRuns: () => ({}) },
    manager: { has: (id) => id in here, snapshot: (id) => here[id] || null },
    platform: 'linux', ours: () => false, holder: (id) => holders[id] || null,
    open: async () => true,
    create: async (where, opts) => { calls.push(['create', where, opts]); return create(); },
    canRename: () => true, rename: async () => {}, canFork: () => false, fork: async () => {},
    remove: async (id) => calls.push(['remove', id]),
    temporary: t,
    removeTemporary: async (id, opts) => calls.push(['removeTemporary', id, opts]),
    tabbed: (id) => tabs.includes(id),
    setInterval: () => 0, clearInterval: () => {},
  });
  return { source, calls, t };
}
const rec = (id, extra = {}) => ({ id, title: id, cwd: '/w/p', parentId: '', createdAt: 1, lastActiveAt: 2, lastReplyAt: 2, busy: false, ...extra });

test('features: \'temporary\' is listed with the session list\'s features while the attached Agent Tower has it', () => {
  const plain = ['sessions', 'sessionImport', 'sessionSeen', 'sessionsNotice', 'accountInfo'];
  const core = fakeCore();
  const { source, t } = sessions();
  assert.deepEqual(source.features, plain, 'before Agent Tower is attached');
  t.attach(fakeCore({ features: ['deliver'] }));
  assert.deepEqual(source.features, plain, 'an Agent Tower without temporary conversations');
  t.attach(core);
  assert.deepEqual(source.features, [...plain, 'temporary']);
  const manager = { list: () => [], has: () => false, panelOf: () => null, snapshot: () => null };
  const link = createAgentTowerSource({ manager, planDir: () => '/p', sessions: source, reveal: async () => false, openHere: async () => false });
  assert.ok(link.source.features.includes('temporary'), 'the source registered with Agent Tower lists it');
  assert.equal(link.source.features.filter((f) => f === 'temporary').length, 1);
  t.attach(null);
  assert.ok(!link.source.features.includes('temporary'), 'the source drops it once no Agent Tower is attached');
  link.dispose();
  const bare = createSessionSource({ index: {}, elsewhere: {}, manager: {}, holder: () => null, canRename: () => false, create: async () => '' });
  assert.deepEqual(bare.features, plain, 'a source with no tracker never lists it');
});

test('create with temporary starts a marked conversation and answers its id', async () => {
  const core = fakeCore();
  const { source, calls, t } = sessions({ core });
  const r = await source.runSessionAction('create', [], { where: 'tab', temporary: true });
  assert.deepEqual(r.results, [{ sessionId: ID, outcome: 'done' }], 'the id, for Agent Tower to register');
  assert.deepEqual(calls[0], ['create', 'tab', { temporary: true }]);
  assert.equal(t.is(ID), true, 'marked until Agent Tower registers it');
  const plainCreate = await source.runSessionAction('create', [], { where: 'tab' });
  assert.deepEqual(plainCreate.results, [{ sessionId: ID, outcome: 'done' }]);
  assert.deepEqual(calls.find((c) => c[0] === 'create' && !c[2].temporary), ['create', 'tab', {}], 'an ordinary one is started without the option');

  const off = sessions();
  const refused = await off.source.runSessionAction('create', [], { where: 'tab', temporary: true });
  assert.equal(refused.results[0].outcome, 'refused');
  assert.equal(refused.results[0].sessionId, '');
  assert.deepEqual(off.calls.filter((c) => c[0] === 'create'), [], 'nothing is started');
});

test('delete with temporary: refused unless Agent Tower has registered it as temporary and nothing has it open or running', async () => {
  const core = fakeCore();
  const records = [rec(ID), rec(KID, { parentId: ID }), rec(GRANDKID, { parentId: KID }), rec(OTHER)];
  const del = async (opts) => {
    const s = sessions({ core, records, ...opts });
    const r = await s.source.runSessionAction('delete', [ID], { temporary: true });
    return { result: r.results[0], calls: s.calls };
  };
  const removals = (calls) => calls.filter((c) => c[0] === 'remove' || c[0] === 'removeTemporary');

  let r = await del({});
  assert.equal(r.result.outcome, 'refused');
  assert.match(r.result.reason, /not a temporary conversation/);
  assert.deepEqual(removals(r.calls), []);

  core.ids.add(ID);
  for (const [why, opts, reason] of [
    ['open in this window', { here: { [ID]: { activity: 'stopped' } } }, /open in this window/],
    ['open in another window', { holders: { [ID]: 4242 } }, /open in another VS Code window/],
    ['a tab here', { tabs: [ID] }, /has a tab in this window/],
    ['in the terminal interface', { places: { [ID]: [{ kind: 'tui', label: 'the terminal interface', running: false }] } }, /in use elsewhere \(the terminal interface\)/],
  ]) {
    r = await del(opts);
    assert.equal(r.result.outcome, 'refused', why);
    assert.match(r.result.reason, reason, why);
    assert.deepEqual(removals(r.calls), [], `${why}: nothing is removed`);
  }
  const running = sessions({ core, records: [rec(ID, { busy: true }), ...records.slice(1)], active: [ID] });
  const busy = (await running.source.runSessionAction('delete', [ID], { temporary: true })).results[0];
  assert.equal(busy.outcome, 'refused');
  assert.match(busy.reason, /running a turn/);
  assert.deepEqual(removals(running.calls), []);

  r = await del({});
  assert.deepEqual(r.result, { sessionId: ID, outcome: 'done' });
  assert.deepEqual(removals(r.calls), [['removeTemporary', ID, { children: [KID, GRANDKID], gone: false }]], 'its subagents\' things go too, nothing of another conversation');
  assert.ok(r.calls.some((c) => c[0] === 'invalidate'));

  const gone = await (async () => { const s = sessions({ core, records: [rec(OTHER)] }); return { r: (await s.source.runSessionAction('delete', [ID], { temporary: true })).results[0], calls: s.calls }; })();
  assert.equal(gone.r.outcome, 'done', 'OpenCode no longer has it: its own files still go');
  assert.deepEqual(removals(gone.calls), [['removeTemporary', ID, { children: [], gone: true }]]);

  const plainDelete = sessions({ core, records });
  assert.deepEqual((await plainDelete.source.runSessionAction('delete', [ID], {})).results, [{ sessionId: ID, outcome: 'done' }]);
  assert.deepEqual(removals(plainDelete.calls), [['remove', ID]], 'a delete without temporary calls remove()');
});

test('the remover deletes OpenCode\'s session and, for it and its subagents, the plan files, the scratch folder and any lock no one holds', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-temp-'));
  const plans = path.join(home, 'plans'), scratch = path.join(home, 'scratch'), locks = path.join(home, 'locks'), repo = path.join(home, 'repo');
  for (const d of [plans, path.join(plans, 'closed'), path.join(plans, 'stewards-told'), locks, repo]) fs.mkdirSync(d, { recursive: true });
  const own = (id) => [`${id}.json`, `${id}.turn`, `${id}.injected`, `${id}.reply.json`, `${id}.steward.json`, `${id}.handoff-abcdef0123456789.json`,
    path.join('closed', `${id}.json`), path.join('stewards-told', `${id}.json`)];
  for (const id of [ID, KID, OTHER]) {
    for (const n of own(id)) fs.writeFileSync(path.join(plans, n), '{}');
    fs.mkdirSync(path.join(scratch, id, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(scratch, id, 'sub', 'chart.png'), 'png');
    fs.writeFileSync(path.join(locks, `${id}.lock`), JSON.stringify({ pid: 999999 }));
  }
  fs.writeFileSync(path.join(repo, 'notes.md'), 'kept');
  const deleted = [], forgot = [];
  const remove = temporary.remover({
    deleteSession: async (id) => deleted.push(id),
    removePlan: (id) => workplan.removePlan(id, plans),
    removeScratch: (id) => workplan.removeScratch(id, home),
    lockFile: (id) => path.join(locks, `${id}.lock`),
    held: (id) => id === KID,
    forget: (id) => forgot.push(id),
  });
  const removed = await remove(ID, { children: [KID] });
  assert.deepEqual(deleted, [ID], 'OpenCode deletes the subagents\' sessions with it');
  assert.deepEqual(forgot, [ID]);
  for (const id of [ID, KID]) {
    for (const n of own(id)) assert.ok(!fs.existsSync(path.join(plans, n)), `${n} is removed`);
    assert.ok(!fs.existsSync(path.join(scratch, id)), `the scratch folder of ${id} is removed`);
  }
  assert.ok(!fs.existsSync(path.join(locks, `${ID}.lock`)), 'its leftover lock is removed');
  assert.ok(fs.existsSync(path.join(locks, `${KID}.lock`)), 'a lock held by a live process is kept');
  for (const n of own(OTHER)) assert.ok(fs.existsSync(path.join(plans, n)), `another conversation's ${n} stays`);
  assert.ok(fs.existsSync(path.join(scratch, OTHER, 'sub', 'chart.png')));
  assert.ok(fs.existsSync(path.join(locks, `${OTHER}.lock`)));
  assert.equal(fs.readFileSync(path.join(repo, 'notes.md'), 'utf8'), 'kept', 'files outside this extension\'s folder are not touched');
  assert.ok(removed.includes(`${ID}.reply.json`) && removed.includes(path.join('scratch', ID)), removed.join(', '));

  const again = [];
  await temporary.remover({ deleteSession: async (id) => again.push(id), removePlan: () => [], removeScratch: () => false })(OTHER, { gone: true });
  assert.deepEqual(again, [], 'OpenCode is not asked to delete a session it no longer has');
});

test('the remover with keepScratch leaves the scratch folders of it and its subagents, for Agent Tower to remove', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-temp-keep-'));
  const plans = path.join(home, 'plans');
  fs.mkdirSync(plans, { recursive: true });
  for (const id of [ID, KID]) {
    fs.writeFileSync(path.join(plans, `${id}.json`), '{}');
    fs.mkdirSync(path.join(home, 'scratch', id), { recursive: true });
  }
  const removed = await temporary.remover({ deleteSession: async () => {}, removePlan: (id) => workplan.removePlan(id, plans), removeScratch: (id) => workplan.removeScratch(id, home) })(ID, { children: [KID], keepScratch: true });
  for (const id of [ID, KID]) {
    assert.ok(!fs.existsSync(path.join(plans, `${id}.json`)), `the plan of ${id} is removed`);
    assert.ok(fs.existsSync(path.join(home, 'scratch', id)), `the scratch folder of ${id} stays`);
  }
  assert.ok(!removed.some((n) => n.startsWith('scratch')), removed.join(', '));
  fs.rmSync(home, { recursive: true, force: true });
});
