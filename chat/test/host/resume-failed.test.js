// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation that fails to open, as for an id Codex has no record of: its tab shows Codex's own page's row,
 * "Failed to resume chat" over Codex's words, with Retry, and reads no history; another engine's keeps the error page,
 * and so do the failures that have pages of their own. The page stands for the conversation as Codex's page does: the
 * approval modes, Ask for approval picked, images and the IDE context, and the window's chime and information box; its
 * tab is titled "Codex" when no title is known for the conversation, with a Codex tab's icon.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');
const { bannerOf, surfaceOf, dressTab } = require('../../src/host/resume-failed');
const { MODES } = require('../../../src/engines/codex/conversation');
const { createHeldPage } = require('../../src/host/held-page');

const ID = '01a00000-0000-7000-8000-000000000000';
const SAID = `no rollout found for thread id ${ID}`;

function setup({ engine = 'codex', error = SAID, code, known = '' } = {}) {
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
    knownTitle: () => known,
    titleOf: () => known,
    iconFor: (activity, s) => ({ icon: `${engine}-${activity}${s.running === false ? '-not-running' : ''}`, id: s.sessionId }),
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

test('the page stands for the Codex conversation as Codex\'s page does, and its tab is titled and drawn as a Codex tab', async () => {
  const s = setup();
  const panel = control.panel();
  panel.title = 'New conversation';
  await open(s.provider, panel);
  const surface = s.views[0].held.surface;
  assert.ok(surface, 'a Codex page is given what it offers');
  assert.deepStrictEqual(surface.conversation.options(), [{ id: 'mode', name: 'Mode', value: 'ask', values: MODES.map((m) => ({ ...m })) }],
    'the approval modes of a Codex conversation, Ask for approval picked');
  await surface.conversation.setOption('mode', 'full-access');
  assert.strictEqual(surface.conversation.options()[0].value, 'full-access', 'a pick changes it for this page');
  await surface.conversation.setOption('mode', 'nothing-such');
  assert.strictEqual(surface.conversation.options()[0].value, 'full-access', 'and only to a mode Codex has');
  assert.deepStrictEqual(surface.conversation.attachments(), { images: true, ideContext: true }, 'images and the IDE context for its box');
  assert.strictEqual(surface.asOpen, true, 'with the window\'s chime and information box');
  assert.strictEqual(panel.title, 'Codex', 'its tab is titled as Codex\'s page titles it');
  assert.deepStrictEqual(panel.iconPath, { icon: 'codex-stopped-not-running', id: ID }, 'with the icon of a Codex tab whose conversation does not run, the framed one');

  const named = setup({ known: 'Budget review' });
  const other = control.panel();
  await open(named.provider, other);
  assert.strictEqual(other.title, 'Budget review', 'a title known for the conversation stays');
  assert.strictEqual(surfaceOf('opencode'), null, 'another engine\'s page is given nothing');
  const p = { title: 'x' };
  dressTab(p, 'claude', { known: '', icon: () => 'icon' });
  assert.deepStrictEqual(p, { title: 'x' }, 'nor is its tab changed');
});

test('a held page takes what it is given beyond its history: the stand-in\'s offers, and the window\'s parts for one that stands as open', async () => {
  const made = [];
  const backend = { engineOf: () => 'codex', engine: () => ({ readHistory: async () => [] }) };
  const page = createHeldPage({ backend, makePanel: (opts) => { made.push(opts); return { disposed: false, replaceHistory() {}, setReadOnly() {}, dispose() {} }; } });
  page(control.panel(), { sessionId: ID, engine: 'codex', banner: bannerOf({ ok: false, error: SAID }, 'codex'), retry: () => {}, history: false, surface: surfaceOf('codex') });
  assert.strictEqual(made[0].asOpen, true);
  assert.strictEqual(made[0].conversation.options()[0].value, 'ask');
  assert.deepStrictEqual(made[0].conversation.attachments(), { images: true, ideContext: true });
  await assert.rejects(made[0].conversation.send('hello'), 'its stand-in still sends nothing');
  page(control.panel(), { sessionId: ID, engine: 'codex', banner: { text: 'Open in codex exec.', retry: true }, retry: () => {} });
  assert.strictEqual(made[1].asOpen, undefined, 'a page of one open elsewhere has none of it');
  assert.strictEqual(typeof made[1].conversation.options, 'undefined');
});
