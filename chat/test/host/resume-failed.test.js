// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation that fails to open, as for an id Codex has no record of: its tab shows Codex's own page's row,
 * "Failed to resume chat" over Codex's words, with Retry, and reads no history; another engine's keeps the error page,
 * and so do the failures that have pages of their own.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');
const { bannerOf } = require('../../src/host/resume-failed');
const { createHeldPage } = require('../../src/host/held-page');

const ID = '01a00000-0000-7000-8000-000000000000';
const SAID = `no rollout found for thread id ${ID}`;

function setup({ engine = 'codex', error = SAID, code } = {}) {
  const state = { error, tries: 0 };
  const manager = createSessionManager({
    info: async (id) => ({ id, title: '', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      state.tries++;
      if (state.error) throw Object.assign(new Error(state.error), code ? { code } : {});
      return { on: () => () => {}, send() {}, abort() {}, dispose() {} };
    },
  });
  const views = [], shown = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { const v = { panel, entry, dispose() {} }; shown.push(v); return v; },
    focus: () => {},
    busy: async () => false,
    engineOf: () => engine,
    heldPage: (panel, h) => {
      const v = { panel, held: h, banners: [h.banner], disposed: 0, banner(b) { v.banners.push(b); }, refresh() {}, dispose() { v.disposed++; } };
      views.push(v);
      return v;
    },
  });
  return { provider, manager, state, views, shown };
}
const open = (provider, panel) => provider.resolveCustomEditor(provider.openCustomDocument(uriOf(ID)), panel);

test('a Codex conversation that does not open shows the row Codex\'s own page shows, with Retry, and no history', async () => {
  const s = setup();
  const panel = control.panel();
  await open(s.provider, panel);
  assert.strictEqual(s.views.length, 1);
  assert.deepStrictEqual(s.views[0].banners[0], { text: `Failed to resume chat\n${SAID}`, retry: true, busy: false, error: true });
  assert.strictEqual(s.views[0].held.history, false, 'there is no history to read');
  assert.strictEqual(s.views[0].held.engine, 'codex');

  await s.views[0].held.retry();
  assert.deepStrictEqual(s.views[0].banners.slice(1), [
    { text: 'Opening this conversation here…', retry: true, busy: true },
    { text: `Failed to resume chat\n${SAID}`, retry: true, busy: false, error: true },
  ], 'Retry tries again in the same page and says the same when it fails again');
  assert.strictEqual(s.views.length, 1);

  s.state.error = '';
  await s.views[0].held.retry();
  assert.strictEqual(s.views[0].disposed, 1, 'once it opens the row goes');
  assert.strictEqual(s.shown.length, 1);
  assert.strictEqual(s.manager.panelOf(ID), panel);
});

test('another engine\'s conversation, and the failures with pages of their own, keep those pages', async () => {
  for (const [engine, code] of [['opencode', undefined], ['claude', undefined], ['codex', 'notKept'], ['codex', 'notFound']]) {
    const s = setup({ engine, code, error: 'it failed' });
    const panel = control.panel();
    await open(s.provider, panel);
    assert.strictEqual(s.views.length, 0, `${engine} ${code || ''}`);
    assert.match(panel.webview.html, /This conversation could not be opened: it failed/);
  }
  assert.strictEqual(bannerOf({ ok: false, pid: 4242, error: '' }, 'codex'), null, 'another window holding it is asked about, not shown as failed');
  assert.deepStrictEqual(bannerOf({ ok: false, error: '' }, 'codex'), { text: 'Failed to resume chat', retry: true, busy: false, error: true });
});

test('the page of a conversation that did not open reads no history, and its banner keeps the error mark for the page', async () => {
  const posted = [];
  let reads = 0;
  const backend = { engineOf: () => 'codex', engine: () => ({ readHistory: async () => { reads++; return []; } }) };
  const made = [];
  const page = createHeldPage({ backend, makePanel: (opts) => { made.push(opts); return { disposed: false, replaceHistory: () => posted.push('history'), setReadOnly: () => {}, dispose() {} }; } });
  const view = page(control.panel(), { sessionId: ID, engine: 'codex', banner: bannerOf({ ok: false, error: SAID }, 'codex'), retry: () => {}, history: false });
  await new Promise((r) => setImmediate(r));
  view.refresh();
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(reads, 0);
  assert.deepStrictEqual(posted, []);
  assert.strictEqual(made[0].readOnly.error, true);
});
