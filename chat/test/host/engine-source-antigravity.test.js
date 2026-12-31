// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity conversations' source for the session list (src/host/engine-source.js AGENTS): registered as
 * 'antigravity', its home ~/.gemini and its plans in the work plan plugin's data folder there, as the other agents'
 * are in theirs; its rows can be opened, made, forked and deleted, not renamed, which agy cannot do. Deleting and
 * temporary conversations go by what its engine says of the agy here (deleteRefusal(): agy deletes from 1.5.19 on):
 * while it says why not, or has not said, Delete stays and says why (sessionActions deleteWhy) and no temporary
 * conversation starts. It reads no work plan until there is a plugin to write one (chat/index.js planOn). Ids are made
 * up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EngineError } = require('../../../src/engines/contract');
const { createEngineSource, planDirFor, AGENTS } = require('../../src/host/engine-source');

const ID = '00000000-0000-4000-8000-000000000071';
const OLD = 'Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later';
const UNASKED = 'Antigravity has not said yet whether it can delete conversations here';

const vscode = {
  Uri: { file: (p) => ({ fsPath: p }) },
  extensions: { getExtension: () => undefined },
  workspace: { isTrusted: true },
  window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
};
const deps = (more = {}) => ({
  vscode, log: () => {}, isChatTab: () => false, sessionOfUri: () => '', folders: () => [],
  backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
  manager: { has: () => false, snapshot: () => null, list: () => [], onDidChange: () => ({ dispose() {} }) },
  ...more,
});

test('Antigravity is the third agent with a source of its own, its plans under ~/.gemini', () => {
  assert.deepEqual(AGENTS.map((a) => [a.engine, a.id, a.label]), [['claude', 'claude-code', 'Claude Code'], ['codex', 'codex', 'Codex'], ['antigravity', 'antigravity', 'Antigravity']]);
  const agent = AGENTS.find((a) => a.engine === 'antigravity');
  assert.equal(agent.home({}, '/home/u'), path.join('/home/u', '.gemini'));
  assert.equal(agent.extension, undefined, 'there is no official extension to look for');
  assert.equal(planDirFor(agent, { env: {}, home: '/home/u' }), path.join('/home/u', '.gemini', 'plugins', 'data', 'agent-work-plan-agent-tower'));
});

test("its rows open, start and fork conversations, offer no rename, and keep Delete, which says why before agy has said it can delete", () => {
  const agent = AGENTS.find((a) => a.engine === 'antigravity');
  const s = createEngineSource(agent, deps({ fork: async () => true }));
  try {
    assert.equal(s.source.id, 'antigravity');
    assert.equal(s.source.label, 'Antigravity');
    const a = s.source.sessionActions;
    assert.deepEqual([a.open, a.create, a.rename, a.delete, a.deleteWhy, a.temporary, a.own.map((x) => x.id)],
      [['tab', 'sidebar'], ['tab', 'sidebar'], false, true, UNASKED, [], ['fork']]);
    assert.deepEqual(s.temporaryPlaces(), [], 'no temporary conversation starts before agy has said it can delete one');
  } finally { s.dispose(); }
  for (const engine of ['claude', 'codex']) {
    const other = createEngineSource(AGENTS.find((x) => x.engine === engine), deps());
    try {
      const a = other.source.sessionActions;
      assert.deepEqual([a.rename, a.delete, a.deleteWhy], [true, true, undefined], `${engine}'s rows keep Rename and Delete, whatever its program's version`);
      assert.ok(a.temporary.length > 0, `${engine}'s rows keep the temporary conversations`);
    } finally { other.dispose(); }
  }
});

/* A temporary-conversation record of a window whose Agent Tower keeps them, every id registered. */
const temporaries = () => ({ supported: () => true, registered: () => true, answered: () => {} });
/* A source whose engine says `said` of deleting (its deleteRefusal(); a function gives it each time), `remove` its
   deleteSession, the plans in `home`. */
function made(t, { said = '', remove = async () => ({}), more = {} } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-source-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const removed = [];
  const engine = { id: 'antigravity', deleteRefusal: async () => (typeof said === 'function' ? said() : said), deleteSession: async (id) => { removed.push(id); return remove(id); } };
  const backend = { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (id === ID ? 'antigravity' : ''),
    engine: (id) => (id === 'antigravity' ? engine : null), deleteSession: (id) => engine.deleteSession(id) };
  const s = createEngineSource(AGENTS.find((a) => a.engine === 'antigravity'), deps({ backend, home, temporary: temporaries, create: async () => 'new-id', ...more }));
  t.after(() => s.dispose());
  return { s, removed, home };
}

test('an agy too old to delete: Delete stays and says why, and no temporary conversation starts, from the hourglass or a create', async (t) => {
  const { s, removed } = made(t, { said: OLD });
  await s.source.listSessions({ folders: [] });
  const a = s.source.sessionActions;
  assert.deepEqual([a.delete, a.deleteWhy, a.temporary], [true, OLD, []]);
  assert.deepEqual(s.temporaryPlaces(), []);
  const r = await s.source.runSessionAction('create', [], { where: 'tab', temporary: true });
  assert.deepEqual(r.results.map((x) => [x.outcome, x.reason]), [['refused', `Not started: Antigravity cannot start temporary conversations: ${OLD}.`]]);
  assert.deepEqual(removed, [], 'nothing is asked to be deleted');
});

test('an agy that can delete: no reason, the temporary conversations start in a tab or the sidebar, and Delete deletes it and its plan', async (t) => {
  const { s, removed, home } = made(t, { said: '' });
  await s.source.listSessions({ folders: [] });
  const a = s.source.sessionActions;
  assert.deepEqual([a.delete, a.deleteWhy, a.temporary], [true, undefined, ['tab', 'sidebar']]);
  assert.deepEqual(s.temporaryPlaces(), ['tab', 'sidebar']);
  const dir = planDirFor(AGENTS.find((x) => x.engine === 'antigravity'), { env: {}, home });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${ID}.json`), '{}');
  const r = await s.source.runSessionAction('delete', [ID], {});
  assert.deepEqual(r.results.map((x) => x.outcome), ['done']);
  assert.deepEqual(removed, [ID]);
  assert.equal(fs.existsSync(path.join(dir, `${ID}.json`)), false, 'its plan goes with it');
});

test("this window's own word on its channels' agy (deps.deleteRefusal) comes first, at each listing; null leaves it to the engine", async (t) => {
  let here = OLD;
  const { s } = made(t, { said: 'the engine was asked', more: { deleteRefusal: (engine) => (engine === 'antigravity' ? here : 'not this one') } });
  await s.source.listSessions({ folders: [] });
  assert.equal(s.source.sessionActions.deleteWhy, OLD);
  here = '';
  await s.source.listSessions({ folders: [] });
  assert.equal(s.source.sessionActions.deleteWhy, undefined, 'read again at the next listing, with no wait');
  const other = made(t, { said: 'the engine was asked', more: { deleteRefusal: () => null } });
  await other.s.source.listSessions({ folders: [] });
  assert.equal(other.s.source.sessionActions.deleteWhy, 'the engine was asked', "a window that cannot tell leaves it to the engine's answer");
});

test('a change of its channels has the next listing ask again at once, as another agy may be there now', async (t) => {
  let now = OLD;
  const listeners = [];
  const code = { ...vscode, workspace: { ...vscode.workspace, onDidChangeConfiguration: (fn) => { listeners.push(fn); return { dispose() {} }; } } };
  const { s } = made(t, { said: () => now, more: { vscode: code } });
  await s.source.listSessions({ folders: [] });
  assert.equal(s.source.sessionActions.deleteWhy, OLD);
  now = '';
  await s.source.listSessions({ folders: [] });
  assert.equal(s.source.sessionActions.deleteWhy, OLD, 'within half a minute a listing takes the answer it had');
  const fired = [];
  s.source.onDidChangeSessions(() => fired.push(1));
  for (const fn of listeners) fn({ affectsConfiguration: (k) => k === 'agentTower.chat.codex.channels' });
  assert.deepEqual(fired, [], "another agent's channels change nothing here");
  for (const fn of listeners) fn({ affectsConfiguration: (k) => k === 'agentTower.chat.antigravity.channels' });
  assert.deepEqual(fired, [1], 'its own do: the list lists anew');
  await s.source.listSessions({ folders: [] });
  assert.equal(s.source.sessionActions.deleteWhy, undefined, 'and that listing asks again');
});

test("the engine's refusals of a delete come back refused with its words, as an agy too old, one that keeps no such conversation or left it", async (t) => {
  for (const [code, words] of [['unsupported', `${OLD}.`], ['noConversation', 'Not found among the conversations Antigravity CLI saved in /x.'], ['elsewhere', 'Antigravity CLI left it in place']]) {
    const { s } = made(t, { remove: async () => { throw new EngineError(code, words); } });
    const r = await s.source.runSessionAction('delete', [ID], {});
    assert.deepEqual(r.results.map((x) => [x.outcome, x.reason]), [['refused', words]], code);
  }
});

test('a temporary conversation goes through deleteSession with its plan, one agy never saved counting as deleted', async (t) => {
  const gone = made(t, { remove: async () => { throw new EngineError('noConversation', 'Not found among the conversations Antigravity CLI saved in /x.'); } });
  let r = await gone.s.source.runSessionAction('delete', [ID], { temporary: true });
  assert.deepEqual([r.results[0].outcome, gone.removed], ['done', [ID]], 'one closed before its first message, which agy never saved');
  const old = made(t, { remove: async () => { throw new EngineError('unsupported', `${OLD}.`); } });
  r = await old.s.source.runSessionAction('delete', [ID], { temporary: true });
  assert.deepEqual(r.results.map((x) => [x.outcome, x.reason]), [['refused', `${OLD}.`]], 'one an agy too old cannot delete waits, refused with the reason');
});

test('with planOn saying no, it lists no plan for its conversations and offers no supervising', () => {
  const agent = AGENTS.find((a) => a.engine === 'antigravity');
  const s = createEngineSource(agent, deps({ planOn: (engine) => engine !== 'antigravity', supervise: { madeRequest: () => null }, supervises: () => true }));
  try {
    assert.equal(s.source.planPath('00000000-0000-4000-8000-000000000001'), null);
    assert.equal(s.source.features.includes('supervise'), false);
  } finally { s.dispose(); }
});
