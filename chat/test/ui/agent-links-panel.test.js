// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What the chat panel tells its page for the agent map view (src/ui/chat-panel.js postLinks, wantMap): the links of
   the conversation from core.depGraph, again only when they differ, and the view to show when the dependency graph asks
   for it or the page showed it before it was loaded again. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const ID = 'aaaa1111-0000-4000-8000-000000000001';

function graph(links) {
  const changed = new Set();
  const wanted = new Set();
  const asked = [];
  return {
    links, asked, wantNext: false,
    of(sourceId, sessionId) { asked.push([sourceId, sessionId]); return this.links; },
    onDidChange(fn) { changed.add(fn); return { dispose: () => changed.delete(fn) }; },
    takeMapWanted() { const w = this.wantNext; this.wantNext = false; return w; },
    onDidWantMap(fn) { wanted.add(fn); return { dispose: () => wanted.delete(fn) }; },
    change() { for (const fn of changed) fn(); },
    want(sourceId, sessionId) { for (const fn of wanted) fn(sourceId, sessionId); },
  };
}
function open(depGraph, engine = 'claude') {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  conversation.id = ID;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, depGraph });
  return { chat, panel };
}
/* Each message carries the host's `now`, left out here. */
const ofType = (panel, type) => panel.posted.filter((m) => m.type === type).map(({ now, ...m }) => m);
const settle = () => new Promise((r) => setTimeout(r, 20));

test('the page gets the links after its reset, once, and again only when they differ apart from their time', async () => {
  const g = graph({ key: `claude-code:${ID}`, title: 'T', at: 1, rows: [] });
  const { chat, panel } = open(g);
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  const types = panel.posted.map((m) => m.type);
  assert.equal(ofType(panel, 'agentLinks').length, 1);
  assert.ok(types.indexOf('agentLinks') > types.indexOf('reset'), 'after the reset');
  assert.deepEqual(ofType(panel, 'agentLinks')[0], { type: 'agentLinks', links: g.links, off: false });
  assert.deepEqual(g.asked[0], ['claude-code', ID], 'asked under the source id');
  g.links = { ...g.links, at: 2 };
  g.change();
  assert.equal(ofType(panel, 'agentLinks').length, 1, 'a new time alone is no change');
  g.links = { ...g.links, rows: [{ number: '1', title: 'x', state: 'doing' }] };
  g.change();
  assert.equal(ofType(panel, 'agentLinks').length, 2);
  chat.dispose();
});

test('without core.depGraph nothing is sent: the page says the links are not available', async () => {
  const { chat, panel } = open(null);
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  assert.equal(ofType(panel, 'agentLinks').length, 0);
  chat.dispose();
});

test('the dependency graph asks for the map view: at once for this conversation, at ready when it asked before', async () => {
  const g = graph(null);
  const { chat, panel } = open(g);
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  g.want('codex', ID);
  g.want('claude-code', 'some-other-id');
  assert.equal(ofType(panel, 'mapView').length, 0, 'not for another conversation');
  g.want('claude', ID);
  assert.deepEqual(ofType(panel, 'mapView'), [{ type: 'mapView', on: true }], 'its engine id names it too');
  chat.dispose();
  const g2 = graph(null);
  g2.wantNext = true;
  const second = open(g2);
  second.panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  assert.deepEqual(ofType(second.panel, 'mapView'), [{ type: 'mapView', on: true }]);
  second.chat.dispose();
});

test('a page that showed the map view shows it again when it is loaded again', async () => {
  const { chat, panel } = open(graph(null));
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  panel.fromPage({ type: 'setMapView', on: true });
  panel.posted.length = 0;
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  assert.deepEqual(ofType(panel, 'mapView'), [{ type: 'mapView', on: true }]);
  panel.fromPage({ type: 'setMapView', on: false });
  panel.posted.length = 0;
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  assert.equal(ofType(panel, 'mapView').length, 0);
  chat.dispose();
});

test('the view is kept for the conversation where a record keeps it, and comes back with the page', async () => {
  const { createViewRecord } = require('../../src/host/view-record');
  const store = new Map();
  const memo = { get: (k, d) => (store.has(k) ? store.get(k) : d), update: async (k, v) => { store.set(k, v); } };
  const record = createViewRecord({ memo });
  const kept = [];
  const view = { focus: () => false, map: (id) => record.map(id), setMap: (on, id) => { kept.push([on, id]); return record.setMap(id, on); } };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  conversation.id = ID;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, view });
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  assert.strictEqual(ofType(panel, 'view').pop().map, false);
  panel.fromPage({ type: 'setMapView', on: true });
  await settle();
  assert.deepStrictEqual(kept, [[true, ID]]);
  assert.strictEqual(record.map(ID), true);
  panel.posted.length = 0;
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  assert.strictEqual(ofType(panel, 'view').pop().map, true, 'a page loaded again shows the view');
  record.drop(ID);
  assert.strictEqual(record.map(ID), false, 'a deleted conversation\'s record goes');
  chat.dispose();
});
