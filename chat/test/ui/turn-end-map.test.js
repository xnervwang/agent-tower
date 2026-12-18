// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * As a turn ends with a command it started still running, the page's head stops counting the turn's commands
 * (view-model.js head().runningInTurn) and the agent map lists the command the turn left running. The panel
 * (src/ui/chat-panel.js flush) sends the two in one 'update', the map as its `agentMap`, so that the page draws the
 * background pill from both at once: sent one after the other, the page drew a frame between them whose pill had lost
 * the command, or had gone. A map that changes on its own still goes as an 'agentMap' of its own, and one that did not
 * change is not sent again. The page (media/chat.js) keeps the map of an update before it draws the head, and draws the
 * pill from both. The window step turn-end-pill reads the pill on every frame as such a turn ends, on each agent's page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const THREAD = '01a27100-0000-7000-8000-00000000e2d1';
const T0 = 1795590000000;

function conversation(engine) {
  const listeners = new Set();
  const c = {
    id: THREAD, engine,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {}, options: () => [],
    attachments: () => ({ images: true, files: false, selection: false }),
    dispose() {},
  };
  return c;
}
/* A panel on `engine`'s conversation whose session snapshot lists `work.background`. */
function panelFor(engine, work) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conv = conversation(engine);
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {},
    snapshot: () => ({ sessionId: THREAD, title: 'Serve the docs', activity: work.background.length ? 'background' : 'stopped', background: work.background }) });
  return { panel, chat, conv };
}
const LEFT = { kind: 'command', id: 'call_serve', title: 'npm run serve', pid: 0, since: T0 + 1000 };
const commandsOf = (map) => (map && map.shown ? map.background.map((b) => b.command) : []);
/* The agent maps the page was given, alone or with an update. */
const maps = (posted) => posted.flatMap((m) => (m.type === 'agentMap' ? [m] : m.type === 'update' && m.agentMap ? [m.agentMap] : []));

test('a turn that ends with a command left running sends the head and the map that lists the command in one update', async () => {
  for (const engine of ['codex', 'claude', 'opencode']) {
    const work = { background: [] };
    const { panel, chat, conv } = panelFor(engine, work);
    panel.fromPage({ type: 'ready' });
    await settle();
    conv.fire({ type: 'turnStart', turnId: 'turn-1', at: T0 });
    conv.fire({ type: 'toolCall', id: LEFT.id, name: 'bash', input: { command: LEFT.title }, at: T0 + 1000 });
    /* Codex counts the turn's unified exec commands while it runs; the others list a command moved to the background
       from its start. */
    if (engine === 'codex') conv.fire({ type: 'runningInTurn', count: 1, at: T0 + 1000 });
    else { work.background = [LEFT]; conv.fire({ type: 'background', id: LEFT.id, kind: 'shell', title: LEFT.title, status: 'running', at: T0 + 1000 }); }
    await settle();
    const during = panel.posted.filter((m) => m.type === 'update').pop();
    assert.equal(during.head.runningInTurn, engine === 'codex' ? 1 : undefined, `${engine}: the head counts the running turn's commands`);
    const from = panel.posted.length;
    /* The turn ends: the command it left running is a background event just before its end. */
    work.background = [LEFT];
    if (engine === 'codex') conv.fire({ type: 'runningInTurn', count: 0, at: T0 + 2000 });
    conv.fire({ type: 'background', id: LEFT.id, kind: 'shell', title: LEFT.title, status: 'running', at: T0 + 1000 });
    conv.fire({ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: T0 + 2000 });
    await settle();
    const after = panel.posted.slice(from);
    const updates = after.filter((m) => m.type === 'update');
    assert.equal(updates.length, 1, `${engine}: one update for the turn's end`);
    const [end] = updates;
    assert.equal(end.head.status, 'idle', `${engine}: its head says the turn is over`);
    assert.equal(end.head.runningInTurn, undefined, `${engine}: and no longer counts the turn's commands`);
    if (engine === 'codex') {
      assert.deepEqual(commandsOf(end.agentMap), ['npm run serve'], 'codex: the map that now lists the command left running comes in that update');
      assert.equal(after.filter((m) => m.type === 'agentMap').length, 0, 'codex: and not again on its own');
    } else {
      assert.equal(end.agentMap, undefined, `${engine}: a map that did not change does not come with it`);
      assert.deepEqual(commandsOf(maps(panel.posted).pop()), ['npm run serve'], `${engine}: the page still has the map that lists the command, from the update of its start`);
    }
    /* The command ends between turns: the map that no longer lists it comes with the update for its end. */
    const from2 = panel.posted.length;
    work.background = [];
    conv.fire({ type: 'background', id: LEFT.id, kind: 'shell', title: LEFT.title, status: 'done', at: T0 + 9000 });
    await settle();
    const gone = panel.posted.slice(from2);
    assert.equal(maps(gone).length, 1, `${engine}: the map that no longer lists it is sent once`);
    assert.equal(maps(gone)[0].shown, false, `${engine}: with nothing left in it`);
    chat.dispose();
  }
});

test('a map that changes on its own, without an update, still goes to the page as an agentMap', async () => {
  const work = { background: [] };
  const { panel, chat } = panelFor('claude', work);
  panel.fromPage({ type: 'ready' });
  await settle();
  const from = panel.posted.length;
  work.background = [LEFT];
  chat.postMap();
  const sent = panel.posted.slice(from);
  assert.deepEqual(sent.map((m) => m.type), ['agentMap']);
  assert.deepEqual(commandsOf(sent[0]), ['npm run serve']);
  chat.postMap();
  assert.equal(panel.posted.length, from + 1, 'unchanged, it is not sent again');
  chat.dispose();
});

test('the page keeps the map of an update before it draws the head, and then draws the pill from both', () => {
  const body = PAGE.slice(PAGE.indexOf("} else if (m.type === 'update') {"), PAGE.indexOf("} else if (m.type === 'adopt') {"));
  assert.match(body, /const map = m\.agentMap && typeof m\.agentMap === 'object' \? m\.agentMap : null;\n\s*if \(map\) takeMap\(map, false\);\n\s*if \(m\.head\) applyHead\(m\.head\);\n\s*if \(map\) takeMap\(map\);/,
    'kept first, the head drawn with it, then the map drawn');
  const take = PAGE.slice(PAGE.indexOf('function takeMap(m, draw = true) {'), PAGE.indexOf('  const gate = P.messageGate('));
  assert.match(take, /agentMap = m\.shown === true \? m : null;[^]*if \(!draw\) return;\n\s*drawMap\(\);/, 'kept, then drawn unless told not to');
  assert.match(PAGE, /\} else if \(m\.type === 'agentMap'\) \{\n\s*takeMap\(m\);/, 'a map alone is taken the same way');
});
