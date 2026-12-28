// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the numbers on a page's changes of its view (Focus view, the subagent filter, the agent map and its mode):
 * the extension says which of them it has taken in each view it sends, and a view sent before it took the page's latest
 * change leaves those parts as the page has them. Without them, a setting changing between the page's change and the
 * extension keeping it sent the page its old view, and the page went back to it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `chat.js has ${from.trim()}`);
  return PAGE.slice(a + from.length, b);
}
const pageLine = (start) => { const line = PAGE.split('\n').find((l) => l.startsWith(start)); assert.ok(line, `chat.js has ${start.trim()}`); return line; };

/* chat.js's numbering of its view changes and its handling of the extension's 'view', on a page whose own state is
   `state` ({ view, mapOn, subView }). */
function page(state) {
  return new Function('S', `
    const posted = [];
    const api = { postMessage: (m) => posted.push(m) };
    let view = S.view;
    let mapOn = S.mapOn;
    let subView = S.subView;
    let mode = '';
    const MV = { setMode: (m) => { mode = m; } };
    const paintFocus = () => {};
    const renderSide = () => {};
    const keepingEnd = (fn) => fn();
    const renderStatus = () => {};
    const opened = () => {};
    const setMapView = (on) => { mapOn = on; };
    const setSubView = (v) => { subView = v; };
    ${pageLine('  let viewSeq = 0;')}
    ${pageLine('  const tellView = ')}
    const take = (m) => {${slice("} else if (m.type === 'view') {", "} else if (m.type === 'menuOf')")}};
    return { posted, tellView, take, now: () => ({ focus: view.focus, pin: view.pin, toggle: view.toggle, mapOn, subView, mode }) };`)(state);
}

test('each change the page sends is numbered, and a view sent before the extension took the latest one keeps Focus view, the filter and the map as the page has them', () => {
  /* The page has just turned Focus view on, picked Main and opened the agent map, telling the extension of each. */
  const p = page({ view: { focus: true, pin: true, toggle: true }, mapOn: true, subView: 'main' });
  p.tellView({ type: 'setFocusView', on: true });
  p.tellView({ type: 'setSubView', view: 'main' });
  p.tellView({ type: 'setMapView', on: true });
  assert.deepEqual(p.posted, [{ type: 'setFocusView', on: true, seq: 1 }, { type: 'setSubView', view: 'main', seq: 2 }, { type: 'setMapView', on: true, seq: 3 }]);

  /* A setting changed before the extension kept them: it sends the view it still has, having taken up to the first. */
  p.take({ type: 'view', focus: false, pin: false, toggle: true, map: false, mapMode: 'table', sub: 'all', seq: 1 });
  assert.deepEqual(p.now(), { focus: true, pin: false, toggle: true, mapOn: true, subView: 'main', mode: '' },
    'its changes stay; the pin follows the extension');

  /* Once it has taken them all, the view it sends is the page's view. */
  p.take({ type: 'view', focus: true, pin: true, toggle: true, map: true, mapMode: 'graph', sub: 'main', seq: 3 });
  assert.deepEqual(p.now(), { focus: true, pin: true, toggle: true, mapOn: true, subView: 'main', mode: 'graph' });

  /* After that a change made elsewhere (the command, another page of the conversation) is shown. */
  p.take({ type: 'view', focus: false, pin: true, toggle: true, map: false, mapMode: 'table', sub: 'all', seq: 3 });
  assert.deepEqual(p.now(), { focus: false, pin: true, toggle: true, mapOn: false, subView: 'all', mode: 'table' });
});

test('a view without a number is shown as it is', () => {
  const p = page({ view: { focus: true, pin: true, toggle: true }, mapOn: false, subView: 'main' });
  p.tellView({ type: 'setFocusView', on: true });
  p.take({ type: 'view', focus: false, pin: true, toggle: true, map: false, mapMode: 'graph', sub: 'all' });
  assert.deepEqual(p.now(), { focus: false, pin: true, toggle: true, mapOn: false, subView: 'all', mode: 'graph' });
});

test('the panel sends with each view the latest change of the page it has kept, from 0 again when the page loads again', async () => {
  let focus = false;
  let sub = 'all';
  let fail = false;
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond: () => {},
    view: { focus: () => focus, pin: () => true, sub: () => sub,
      setFocus: (on) => { if (fail) throw new Error('not kept'); focus = on; return true; },
      setSub: (v) => { sub = v; return true; } } });
  const lastView = () => { const v = panel.posted.filter((m) => m.type === 'view'); return v[v.length - 1]; };
  const settle = () => new Promise((r) => setTimeout(r, 10));
  try {
    panel.fromPage({ type: 'ready' });
    assert.equal(lastView().seq, 0);

    panel.fromPage({ type: 'setFocusView', on: true, seq: 1 });
    chat.postView();
    assert.deepEqual([lastView().focus, lastView().seq], [false, 0], 'sent before it is kept: the old view, saying so');
    await settle();
    chat.postView();
    assert.deepEqual([lastView().focus, lastView().seq], [true, 1]);

    panel.fromPage({ type: 'setSubView', view: 'main', seq: 2 });
    await settle();
    chat.postView();
    assert.deepEqual([lastView().sub, lastView().seq], ['main', 2]);

    fail = true;
    panel.fromPage({ type: 'setFocusView', on: false, seq: 3 });
    await settle();
    chat.postView();
    assert.deepEqual([lastView().focus, lastView().seq], [true, 3], 'not kept: taken all the same, so the page shows what the extension has');

    panel.fromPage({ type: 'setMapView', on: true, seq: 4 });
    panel.fromPage({ type: 'setMapMode', mode: 'table', seq: 5 });
    await settle();
    chat.postView();
    assert.equal(lastView().seq, 5);

    panel.fromPage({ type: 'setFocusView', on: true, seq: 2 });
    await settle();
    chat.postView();
    assert.equal(lastView().seq, 5, 'an older number does not go back');

    panel.fromPage({ type: 'ready' });
    assert.equal(lastView().seq, 0, 'the page loaded again numbers from 1');
  } finally { panel.dispose(); }

  /* A panel whose view cannot keep Focus view or the filter takes the page's change at once. */
  const bare = createFakePanel();
  const plain = new ChatPanel({ vscode: createFakeVscode(), panel: bare, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond: () => {}, view: { focus: () => false, pin: () => true } });
  try {
    bare.fromPage({ type: 'ready' });
    bare.fromPage({ type: 'setFocusView', on: true, seq: 1 });
    bare.fromPage({ type: 'setSubView', view: 'main', seq: 2 });
    plain.postView();
    const v = bare.posted.filter((m) => m.type === 'view');
    assert.equal(v[v.length - 1].seq, 2);
  } finally { bare.dispose(); }
});
