// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each chat page names the panel that built it in every message it sends (src/ui/chat-panel.js pageId, the page's
 * data-page-id, src/ui/page-rebuild.js pageWatch). The sidebar's conversations share one webview, and VS Code keeps
 * the page of the conversation shown before on the screen until the next one's page has loaded: what that page sends
 * meanwhile reaches the next conversation's panel. A panel takes only its own pages' messages, so that a draft typed
 * there or a message sent from it does not go to the other conversation (nor does src/host/kept-drafts.js keep that
 * draft as the other conversation's).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const rebuild = require('../../src/ui/page-rebuild');
const { followDrafts, createDraftRecord } = require('../../src/host/kept-drafts');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const MODEL = { id: 'us.xai.grok-4.7', name: 'Grok 4.7', vendor: 'xAI', contextWindow: 200000 };
const turns = async (n = 5) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r)); };
const idOf = (html) => (/<html [^>]*\bdata-page-id="([^"]+)"/.exec(html) || [])[1];

function conversation(id) {
  const sent = [];
  return { id, sent, on() { return () => {}; }, send(text) { sent.push(text); }, abort() {}, setModel: async () => {}, setOption: async () => {} };
}

/* Two panels on one webview, as the sidebar's: the panel of the conversation shown before, closed, and the next. */
function sidebarPair(t, { adopt = false } = {}) {
  const vscode = createFakeVscode();
  const before = createFakePanel();
  const next = createFakePanel();
  next.webview = before.webview;
  next.posted = before.posted;
  if (adopt) next.adoptsPage = { text: '' };
  const x = new ChatPanel({ vscode, panel: before, extensionUri: Uri.file(ROOT), conversation: conversation('ses_x'), listModels: async () => [MODEL], respond() {}, model: MODEL });
  const xId = idOf(before.webview.html);
  before.dispose();
  const y = new ChatPanel({ vscode, panel: next, extensionUri: Uri.file(ROOT), conversation: conversation('ses_y'), listModels: async () => [MODEL], respond() {}, model: MODEL });
  t.after(() => { x.dispose(); y.dispose(); });
  return { x, y, xId, page: before, next, vscode };
}

test('each panel names its page with an id of its own, which the pages it builds again keep', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { y, xId, page } = sidebarPair(t);
  const yId = idOf(page.webview.html);
  assert.match(String(xId), /^[A-Za-z0-9_-]{16,}$/);
  assert.match(String(yId), /^[A-Za-z0-9_-]{16,}$/);
  assert.notEqual(xId, yId, 'the next conversation\'s page has another id');
  page.fromPage({ type: 'scriptNotDelivered', file: 'chat.js', pageId: yId });
  t.mock.timers.tick(2000);
  assert.equal(y.rebuilds().built, 1);
  assert.equal(idOf(page.webview.html), yId, 'a page built again by the same panel has the same id');
});

test('a panel takes no message of the page another panel built in its webview: no ready, draft or message', async (t) => {
  const { y, xId, page } = sidebarPair(t);
  const yId = idOf(page.webview.html);
  const since = page.posted.length;
  page.fromPage({ type: 'ready', tellsTaken: true, bookmarks: ['i3'], pageId: xId });
  page.fromPage({ type: 'draftKept', text: 'typed for X', pageId: xId });
  page.fromPage({ type: 'send', text: 'sent on X', pageId: xId });
  await turns();
  assert.equal(y.ready, false, 'the other page\'s ready is not answered');
  assert.deepEqual(page.posted.slice(since).filter((m) => m.type === 'reset'), [], 'and no view goes to the webview for it');
  assert.deepEqual(y.viewBuilds(), { asked: 0, built: 0, gaveUp: false }, 'nor is a view waited for');
  assert.equal(y.keptDraft, '', 'the other page\'s draft is not this conversation\'s');
  assert.deepEqual(y.conversation.sent, [], 'a message sent on the other page does not go to this conversation');

  page.fromPage({ type: 'ready', tellsTaken: true, pageId: yId });
  page.fromPage({ type: 'draftKept', text: 'typed for Y', pageId: yId });
  page.fromPage({ type: 'send', text: 'sent on Y', pageId: yId });
  await turns();
  assert.equal(y.ready, true);
  assert.equal(page.posted.slice(since).filter((m) => m.type === 'reset').length, 1, 'its own page gets its view');
  assert.equal(y.keptDraft, 'typed for Y');
  assert.deepEqual(y.conversation.sent.map(String), ['sent on Y']);

  page.fromPage({ type: 'draftKept', text: 'named no page' });
  assert.equal(y.keptDraft, 'named no page', 'a message that names no page is taken as before');
});

test('the window\'s record of drafts keeps only the draft of a page the conversation\'s panel built', (t) => {
  const { y, xId, page } = sidebarPair(t);
  const yId = idOf(page.webview.html);
  const store = new Map();
  const record = createDraftRecord({ memo: { get: (k) => store.get(k), update: (k, v) => { if (v === undefined) store.delete(k); else store.set(k, v); }, keys: () => [...store.keys()] } });
  const drafts = followDrafts({ chat: y, panel: { webview: page.webview }, record, chats: new Set([y]) });
  t.after(() => drafts.close(true));
  page.fromPage({ type: 'draftKept', text: 'typed for X', pageId: xId });
  assert.equal(record.get('ses_y'), '', 'the other page\'s draft is not kept for this conversation');
  page.fromPage({ type: 'draftKept', text: 'typed for Y', pageId: yId });
  assert.equal(record.get('ses_y'), 'typed for Y');
});

test('a panel that takes over the page another built takes its messages until the page has the new id', async (t) => {
  const { y, xId, page } = sidebarPair(t, { adopt: true });
  const adopt = page.posted.find((m) => m.type === 'adopt');
  assert.ok(adopt, 'the page is told the conversation it shows now');
  const yId = adopt.pageId;
  assert.match(String(yId), /^[A-Za-z0-9_-]{16,}$/);
  assert.notEqual(yId, xId, 'and the id it goes by from now on');
  page.fromPage({ type: 'draftKept', text: 'before the page took it', pageId: xId });
  assert.equal(y.keptDraft, 'before the page took it', 'what the page sends before it has the id is its own');
  page.fromPage({ type: 'ready', tellsTaken: true, pageId: yId });
  page.fromPage({ type: 'draftKept', text: 'with the id', pageId: yId });
  page.fromPage({ type: 'draftKept', text: 'the old id again', pageId: xId });
  await turns();
  assert.equal(y.ready, true);
  assert.equal(y.keptDraft, 'with the id', 'once the page goes by the new id, the old one is another page\'s');
});

test('the page goes by the id a panel that takes it over gives it before it asks for its view', () => {
  const page = chatText.script();
  const at = page.indexOf("} else if (m.type === 'adopt') {");
  assert.ok(at > 0);
  const branch = page.slice(at, page.indexOf("} else if (m.type === 'earlier') {", at));
  const named = branch.indexOf('document.documentElement.dataset.pageId = m.pageId');
  assert.ok(named > 0, branch);
  assert.ok(named < branch.indexOf("api.postMessage({ type: 'ready'"), 'the ready that asks for the view already carries the new id');
});

test('the inline script names the page in each message posted through the API it shares', () => {
  const posted = [];
  const real = { postMessage: (m, transfer) => posted.push(transfer === undefined ? m : [m, transfer]), getState: () => ({ kept: 1 }), setState: (s) => posted.push({ state: s }) };
  let acquired = 0;
  const root = { dataset: { pageId: 'p1' } };
  const win = { addEventListener() {}, document: { documentElement: root } };
  rebuild.pageWatch(win, () => { acquired += 1; return real; });
  const api = win.ChatVsCodeApi();
  assert.equal(win.ChatVsCodeApi(), api, 'every script of the page gets the same object');
  assert.equal(acquired, 1);
  api.postMessage({ type: 'draftKept', text: 'a' });
  root.dataset.pageId = 'p2';
  api.postMessage({ type: 'send', text: 'b' }, ['port']);
  api.postMessage('plain');
  delete root.dataset.pageId;
  api.postMessage({ type: 'alive' });
  assert.deepEqual(api.getState(), { kept: 1 });
  api.setState({ draft: 'c' });
  assert.deepEqual(posted, [{ type: 'draftKept', text: 'a', pageId: 'p1' }, [{ type: 'send', text: 'b', pageId: 'p2' }, ['port']], 'plain', { type: 'alive' }, { state: { draft: 'c' } }]);
});

/* A page in a webview whose saved state is `store.state`, built from HTML that gave its root data-page-id `id` and its
   body the conversation `conversation`; what it posts goes to `to`. */
function builtPage(id, conversation, store, to) {
  const root = { dataset: { pageId: id } };
  const body = { dataset: { conversation, cwd: '/w/built' } };
  const real = { postMessage: (m) => to(m), getState: () => store.state, setState: (s) => { store.state = s; } };
  const win = { addEventListener() {}, document: { documentElement: root, body } };
  rebuild.pageWatch(win, () => real);
  return { win, root, body, api: () => win.ChatVsCodeApi() };
}

test('a page VS Code builds again from the HTML it came with, after another panel took it over, goes by that panel\'s id and gets its view', async (t) => {
  const { y, xId, page } = sidebarPair(t, { adopt: true });
  const adopt = page.posted.find((m) => m.type === 'adopt');
  const yId = adopt.pageId;
  assert.equal(idOf(page.webview.html), xId, 'the webview keeps the HTML of the panel that gave the page over');
  const store = { state: { views: { ses_x: { outline: true } } } };
  /* The page on the screen, told the takeover as media/chat.js's 'adopt' tells it. */
  const shown = builtPage(xId, 'ses_x', store, (m) => page.fromPage(m));
  shown.api();
  shown.root.dataset.pageId = adopt.pageId;
  shown.body.dataset.conversation = adopt.conversation;
  if (typeof shown.win.ChatKeepTakeover === 'function') shown.win.ChatKeepTakeover({ pageId: shown.root.dataset.pageId, conversation: shown.body.dataset.conversation, cwd: '/w/app' });
  shown.api().postMessage({ type: 'ready', tellsTaken: true });
  await turns();
  assert.equal(y.ready, true);
  assert.deepEqual(store.state.views, { ses_x: { outline: true } }, 'what else the page kept stays');

  /* Developer: Reload Webviews: the page built again from the same HTML, with the state the page kept. */
  const since = page.posted.length;
  const again = builtPage(idOf(page.webview.html), 'ses_x', store, (m) => page.fromPage(m));
  again.api().postMessage({ type: 'ready', tellsTaken: true });
  await turns();
  assert.equal(page.posted.slice(since).filter((m) => m.type === 'reset').length, 1, 'its ready is answered with its view, the conversation\'s rows');
  assert.equal(again.root.dataset.pageId, yId, 'for the page goes by the id of the panel that took it over');
  assert.deepEqual(again.win.ChatTakeover, { pageId: yId, conversation: 'ses_y', cwd: '/w/app' }, 'and has the conversation to name for media/chat.js');
  again.api().postMessage({ type: 'draftKept', text: 'typed after the reload' });
  assert.equal(y.keptDraft, 'typed after the reload');

  /* The next conversation's page in the same webview, built from HTML of its own, leaves the takeover alone. */
  const next = builtPage('zz-another-panel-id', 'ses_z', store, () => {});
  next.api();
  assert.equal(next.root.dataset.pageId, 'zz-another-panel-id');
  assert.equal(next.win.ChatTakeover, undefined);
});

test('the page keeps a takeover in its saved state as soon as it goes by the new id', () => {
  const page = chatText.script();
  const at = page.indexOf("} else if (m.type === 'adopt') {");
  const branch = page.slice(at, page.indexOf("} else if (m.type === 'earlier') {", at));
  const named = branch.indexOf('document.documentElement.dataset.pageId = m.pageId');
  const kept = branch.indexOf('window.ChatKeepTakeover(');
  assert.ok(kept > named, branch);
  assert.ok(kept < branch.indexOf("api.postMessage({ type: 'ready'"), 'before it asks for its view');
  const start = page.indexOf('const api = shared ? shared() : acquireVsCodeApi();');
  const takenUp = page.indexOf('window.ChatTakeover', start);
  assert.ok(start > 0 && takenUp > start && takenUp < page.indexOf('const kept = (() => {', start), 'and a page built again names the conversation before it reads what it kept for it');
});
