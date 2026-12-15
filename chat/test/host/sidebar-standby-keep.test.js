// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar's empty view as the page of a conversation whose first message starts another one in its place
 * (src/host/chat-sidebar.js standby, start() answering `startsAnew`), as a Codex one is, as the Claude Code panel's new
 * conversation page behaves: the conversation started for its first message takes over the page the view has
 * (inPlaceOf()), which is not built again, and the one that waited is no longer kept for the empty view; a conversation
 * opened from elsewhere meanwhile gets a page of its own. What is picked on the page (noteStandbyPicks()) is kept with
 * the one that waits, so that start() has it when the view is built again, as after a reload.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const sidebarMod = require('../../src/host/chat-sidebar');

const memento = (m = new Map()) => ({ m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); } });
/* Every microtask and timer the sidebar queued has run. */
const drained = () => new Promise((r) => setImmediate(r));
const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await drained(); return fn(); };

/* A sidebar on `memo` with a stand-in chat editor and a standby whose start() makes cx_n1, cx_n2, ..., each one whose
   first message starts another, recording the `kept` each start() is given. */
function make({ memo = memento(), from = 0 } = {}) {
  const opened = [];
  const starts = [];
  let made = from;
  const editor = { resolveCustomEditor: async (doc, panel) => { opened.push({ uri: doc.uri, panel }); } };
  const standby = {
    key: () => 'codex',
    start: async (kept) => {
      starts.push(kept ? JSON.parse(JSON.stringify(kept)) : null);
      return { id: `cx_n${++made}`, key: 'codex', at: Date.now(), startsAnew: true };
    },
  };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo, start: () => {}, standby, log: () => {} });
  const view = control.view();
  control.state.handlers[`${s.viewId}.focus`] = () => { view.show(); };
  s.provider.resolveWebviewView(view);
  return { s, view, opened, starts, memo };
}

test('the conversation started for the first message of the page that waits takes over that page, which is not built again', async () => {
  const { s, view, opened, memo } = make();
  await until(() => opened.length);
  const waited = opened[0].panel;
  assert.deepStrictEqual([opened[0].uri.path, s.standbyOne(), !!memo.m.get(sidebarMod.STANDBY_KEY)], ['/cx_n1', 'cx_n1', true], 'the page that waits, kept for the empty view');
  view.fromPage({ type: 'send', text: 'fix the parser' });
  s.inPlaceOf('cx_n1', { text: 'fix the parser' });
  assert.strictEqual(await s.open('cx_real'), true);
  await drained();
  const page = opened[1] && opened[1].panel;
  assert.deepStrictEqual([opened.length, opened[1] && opened[1].uri.path, page && page.adoptsPage, page && page.webview === view.webview], [2, '/cx_real', { text: 'fix the parser' }, true],
    'the one started takes over the page the view has, with the message shown as it sends');
  assert.deepStrictEqual([waited.disposed, s.current(), s.standbyOne(), memo.m.get(sidebarMod.KEY), memo.m.has(sidebarMod.STANDBY_KEY)], [true, 'cx_real', '', 'cx_real', false],
    'the one that waited gives way to it, and is not kept for the empty view any more');
});

test('a conversation opened from elsewhere while the page waits gets a page of its own; the one that waits stays kept', async () => {
  const { s, opened, memo } = make();
  await until(() => opened.length);
  s.inPlaceOf('cx_other', { text: 'not this page' });
  assert.strictEqual(await s.open('cx_listed'), true);
  await drained();
  assert.deepStrictEqual([opened[1] && opened[1].uri.path, opened[1] && opened[1].panel.adoptsPage, !!memo.m.get(sidebarMod.STANDBY_KEY)], ['/cx_listed', undefined, true],
    'another conversation\'s first message is not this page\'s: a page of its own, and the one that waits is kept');
  s.inPlaceOf(null);
});

test('what is picked on the page that waits is kept with it, for start() when the view is built again, as after a reload', async () => {
  const memo = memento();
  const first = make({ memo });
  await until(() => first.opened.length);
  first.s.noteStandbyPicks('cx_elsewhere', { model: 'codex/gpt-other' });
  first.s.noteStandbyPicks('cx_n1', { model: 'codex/gpt-mini', effort: 'low', plan: true });
  assert.deepStrictEqual(memo.m.get(sidebarMod.STANDBY_KEY).picks, { model: 'codex/gpt-mini', effort: 'low', plan: true }, 'the picks of its own page only');
  /* The window reloads: another sidebar on the same workspace state. */
  const again = make({ memo, from: 1 });
  await until(() => again.opened.length);
  const kept = again.starts[0];
  assert.deepStrictEqual([kept && kept.id, kept && kept.startsAnew, kept && kept.picks], ['cx_n1', true, { model: 'codex/gpt-mini', effort: 'low', plan: true }],
    'start() is given the one that waited with its picks');
});
