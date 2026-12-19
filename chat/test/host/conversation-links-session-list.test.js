// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations a page may link to include the rows of this window's session list (Agent Tower's sessionHistory),
 * so that a Claude Code or Codex conversation whose tab closed is still linked, as OpenCode's own are
 * (src/host/conversation-links.js). A click on one that only the session list knows opens it as the row does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const links = require('../../src/host/conversation-links');

const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));

const CODEX_OPEN = '0f9e8d7c-aaaa-4222-8333-444455556666';
const CODEX_CLOSED = '1a2b3c4d-bbbb-4222-8333-444455556666';
const CLAUDE_CLOSED = '5e6f7a8b-cccc-4222-8333-444455556666';
const row = (s, id, title, extra = {}) => Object.assign({ key: JSON.stringify([s, id]), s, id, title, time: '1h', here: false, elsewhere: false }, extra);

/* Agent Tower's interface: allConversations() lists the open Codex conversation alone, as it does once the other
   conversation's tab closed; sessionHistory.snapshot() gives the session list's rows of every agent. */
function core({ all = [], rows = [], opened = 'done' } = {}) {
  const allFns = new Set(), historyFns = new Set();
  const c = {
    features: ['allConversations', 'planSummary'],
    all, rows, opens: [],
    allConversations() { return c.all; },
    onDidChangeAllConversations: (fn) => { allFns.add(fn); return { dispose: () => allFns.delete(fn) }; },
    sessionHistory: {
      snapshot: () => ({ rows: c.rows, total: c.rows.length, running: 0, waiting: 0,
        sources: [{ id: 'claude-code', label: 'Claude Code' }, { id: 'codex', label: 'Codex' }, { id: 'opencode', label: 'OpenCode' }], logos: {}, restricted: false }),
      onDidChange: (fn) => { historyFns.add(fn); return { dispose: () => historyFns.delete(fn) }; },
      open: async (key, where) => { c.opens.push([key, where]); return typeof opened === 'function' ? opened(key) : opened; },
      archive: async () => 'done',
    },
    listening: () => historyFns.size,
    fireAll: () => { for (const fn of [...allFns]) fn(); },
    fireHistory: () => { for (const fn of [...historyFns]) fn(); },
  };
  return c;
}

function make(over = {}) {
  const state = { on: true, active: true, own: [{ id: 'ses_own1', title: 'Own one', cwd: '/w', lastActiveAt: 5 }], core: [], own2: [] };
  const l = links.createConversationLinks({
    on: () => state.on,
    active: () => state.active,
    own: async () => state.own,
    openCore: async (t) => { state.core.push(t); },
    openOwn: async (id, handOff) => { state.own2.push([id, handOff]); return true; },
    historyWaitMs: 0,
    ...over,
  });
  return { l, state };
}

test("a Claude Code or Codex conversation the session list has is linked while no tab shows it, each conversation once", async () => {
  const c = core({
    all: [
      { sourceId: 'opencode', label: 'OpenCode', sessionId: 'ses_own1', title: 'Own one', cwd: '/w', lastActiveAt: 9 },
      { sourceId: 'codex', label: 'Codex', sessionId: CODEX_OPEN, title: 'Codex open', cwd: '/w', lastActiveAt: 8 },
    ],
    rows: [
      row('codex', CODEX_OPEN, 'Codex open', { here: true }),
      row('codex', CODEX_CLOSED, 'Codex closed'),
      row('claude-code', CLAUDE_CLOSED, 'Claude closed'),
      row('opencode-plus', 'ses_own1', 'Own one'),
      row('codex', 'abcdef01-dddd-4222-8333-444455556666', '(untitled)'),
    ],
  });
  const { l } = make();
  l.attach(c);
  await settle();
  const got = l.current().list;
  assert.deepEqual(got.map((e) => [e.sourceId, e.sessionId, e.title, e.label]), [
    ['opencode', 'ses_own1', 'Own one', 'OpenCode'],
    ['codex', CODEX_OPEN, 'Codex open', 'Codex'],
    ['codex', CODEX_CLOSED, 'Codex closed', 'Codex'],
    ['claude-code', CLAUDE_CLOSED, 'Claude closed', 'Claude Code'],
    ['codex', 'abcdef01-dddd-4222-8333-444455556666', '', 'Codex'],
  ], "the session list's rows follow Agent Tower's list and this extension's own; OpenCode's earlier id names the same conversation");
  assert.equal(c.listening(), 1, 'the session list is followed while a page is open');
});

test('closing a tab keeps its link: the session list still has the row after allConversations() drops it', async () => {
  const c = core({
    all: [{ sourceId: 'codex', label: 'Codex', sessionId: CODEX_CLOSED, title: 'Codex closed', cwd: '/w', lastActiveAt: 8 }],
    rows: [row('codex', CODEX_CLOSED, 'Codex closed', { here: true })],
  });
  const { l } = make();
  let fired = 0;
  l.onDidChange(() => fired++);
  l.attach(c);
  await settle();
  const rev = l.current().rev;
  c.all = [];
  c.fireAll();
  c.rows = [row('codex', CODEX_CLOSED, 'Codex closed')];
  c.fireHistory();
  await settle();
  assert.deepEqual(l.current().list.filter((e) => e.sessionId === CODEX_CLOSED).map((e) => [e.sourceId, e.title]), [['codex', 'Codex closed']],
    'still linked, once');
  c.rows = [row('codex', CODEX_CLOSED, 'Codex renamed')];
  const before = fired;
  c.fireHistory();
  await settle();
  assert.equal(l.current().list.find((e) => e.sessionId === CODEX_CLOSED).title, 'Codex renamed');
  assert.ok(l.current().rev > rev);
  assert.equal(fired, before + 1, 'a change of the rows reaches the pages');
  c.rows = [];
  c.fireHistory();
  await settle();
  assert.ok(!l.current().list.some((e) => e.sessionId === CODEX_CLOSED), 'a conversation gone from the session list is no longer linked');
  l.dispose();
  assert.equal(c.listening(), 0);
});

test('the session list is not followed while no page is open or the setting is off', async () => {
  const c = core({ rows: [row('codex', CODEX_CLOSED, 'Codex closed')] });
  const { l, state } = make();
  state.active = false;
  l.attach(c);
  await settle();
  assert.equal(c.listening(), 0);
  state.active = true;
  l.settingChanged();
  await settle();
  assert.equal(c.listening(), 1);
  assert.ok(l.current().list.some((e) => e.sessionId === CODEX_CLOSED));
  state.on = false;
  l.settingChanged();
  assert.equal(c.listening(), 0);
  assert.deepEqual(l.current().list, []);
});

test("a click on a conversation only the session list has opens it as the row does; one Agent Tower lists still goes to Agent Tower", async () => {
  const c = core({
    all: [{ sourceId: 'codex', label: 'Codex', sessionId: CODEX_OPEN, title: 'Codex open', cwd: '/w', lastActiveAt: 8 }],
    rows: [row('codex', CODEX_OPEN, 'Codex open', { here: true }), row('codex', CODEX_CLOSED, 'Codex closed'), row('opencode', 'ses_own1', 'Own one')],
  });
  const { l, state } = make();
  l.attach(c);
  await settle();
  assert.equal(await l.open('codex', CODEX_CLOSED), 'agentTower');
  assert.deepEqual(c.opens, [[JSON.stringify(['codex', CODEX_CLOSED]), 'tab']]);
  assert.deepEqual(state.core, []);
  assert.equal(await l.open('codex', CODEX_OPEN), 'agentTower');
  assert.deepEqual(state.core, [{ sourceId: 'codex', sessionId: CODEX_OPEN, title: 'Codex open', cwd: '/w' }]);
  assert.equal(c.opens.length, 1);
  assert.equal(await l.open('opencode', 'ses_own1'), 'here', "this extension's own conversation opens here as before");
  assert.deepEqual(state.own2, [['ses_own1', true]]);

  const gone = core({ rows: [row('codex', CODEX_CLOSED, 'Codex closed')], opened: 'gone' });
  const g = make();
  g.l.attach(gone);
  await settle();
  assert.equal(await g.l.open('codex', CODEX_CLOSED), 'agentTower');
  assert.deepEqual(g.state.core, [{ sourceId: 'codex', sessionId: CODEX_CLOSED, title: 'Codex closed', cwd: '' }],
    'a row the session list no longer has goes to Agent Tower');
});

test("the first page to open does not read the session list's rows synchronously: they are read once, in a later task", async () => {
  const c = core({ rows: [row('codex', CODEX_CLOSED, 'Codex closed')] });
  let reads = 0;
  const snapshot = c.sessionHistory.snapshot;
  c.sessionHistory.snapshot = () => { reads++; return snapshot(); };
  const { l, state } = make({ historyWaitMs: 250 });
  state.active = false;
  l.attach(c);
  state.active = true;
  l.settingChanged();
  /* The list changes as the page's conversation opens (its row is open here now). */
  c.fireHistory();
  c.fireHistory();
  assert.deepEqual([reads, c.listening()], [0, 1], 'the page listens to the list but does not read its rows synchronously');
  await settle(20);
  assert.equal(reads, 1, "the rows are read once, in a separate task that also takes the list's changes made meanwhile, before the list's usual wait");
  assert.ok(l.current().list.some((e) => e.sessionId === CODEX_CLOSED), 'and the page links what the list has');
  l.dispose();
});

test("a conversation no list has yet, such as a review a page has just started, goes to Agent Tower with the folder of the page it was started from", async () => {
  const { l, state } = make({ openOwn: async (id, handOff) => { state.own2.push([id, handOff]); return false; } });
  const own = require('../../src/host/source-id').current();
  l.attach(core());
  l.refresh();
  await settle();
  assert.equal(await l.open(own, 'review-just-made', { cwd: '/w/project' }), 'agentTower');
  assert.deepEqual(state.core.map((t) => [t.sessionId, t.cwd]), [['review-just-made', '/w/project']]);
  state.core.length = 0;
  assert.equal(await l.open(own, 'ses_own1', { cwd: '/elsewhere' }), 'agentTower');
  assert.deepEqual(state.core.map((t) => t.cwd), ['/w'], "a listed conversation keeps its own folder");
  state.core.length = 0;
  assert.equal(await l.open(own, 'review-just-made'), 'agentTower');
  assert.deepEqual(state.core.map((t) => t.cwd), [''], 'without one, its folder stays unknown');
});
