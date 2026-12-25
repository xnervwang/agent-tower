// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the user typed is not lost as the sidebar goes to another conversation in its one webview, where the page of the
 * conversation shown before stays on the screen until the next one's page has loaded, and its panel is gone by then:
 *
 * - A message sent from the box: the page keeps the words in the box until its panel says it took that message
 *   ('sendTaken' with the id the 'send' carried, src/ui/chat-panel.js onPageMessage). A message no panel takes, as one
 *   sent on the page of the conversation shown before, stays in the box (media/chat.js submit, sendWaits).
 * - The draft the page had not saved yet (it saves 300 ms after the last key): the panel asks the page to save it as
 *   it closes ('draftNow'), and the draft that page sends after its panel is gone still goes to its own conversation's
 *   record of drafts, not to the next one's (src/host/kept-drafts.js followDrafts).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const P = require('../../media/chat.js');
const { followDrafts, createDraftRecord, keepClosedDraft } = require('../../src/host/kept-drafts');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const MODEL = { id: 'us.xai.grok-4.7', name: 'Grok 4.7', vendor: 'xAI', contextWindow: 200000 };
const turns = async (n = 5) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r)); };
const idOf = (html) => (/<html [^>]*\bdata-page-id="([^"]+)"/.exec(html) || [])[1];

function conversation(id) {
  const sent = [];
  return { id, sent, on() { return () => {}; }, send(text) { sent.push(text); }, abort() {}, setModel: async () => {}, setOption: async () => {} };
}

function memo() {
  const store = new Map();
  return { get: (k) => store.get(k), update: (k, v) => { if (v === undefined) store.delete(k); else store.set(k, v); }, keys: () => [...store.keys()] };
}

const panelOn = (vscode, panel, id) => new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conversation(id), listModels: async () => [MODEL], respond() {}, model: MODEL });

/* The text of the page's function `name`, one of those its script declares at its first level, to its closing brace. */
function body(name) {
  const at = PAGE.indexOf(`\n  function ${name}(`);
  assert.ok(at > 0, `the page has ${name}()`);
  const end = PAGE.indexOf('\n  }\n', at + 1);
  assert.ok(end > at);
  return PAGE.slice(at, end);
}

test('a panel says it took a message sent from its own page, with the id it went with, and not one of another page', async (t) => {
  const vscode = createFakeVscode();
  const before = createFakePanel();
  const next = createFakePanel();
  next.webview = before.webview;
  next.posted = before.posted;
  const x = panelOn(vscode, before, 'ses_x');
  const xId = idOf(before.webview.html);
  before.dispose();
  const y = panelOn(vscode, next, 'ses_y');
  const yId = idOf(before.webview.html);
  t.after(() => { x.dispose(); y.dispose(); });
  const since = before.posted.length;
  before.fromPage({ type: 'send', text: 'sent on X', sendId: 'sx1', pageId: xId });
  await turns();
  assert.deepEqual(before.posted.slice(since).filter((m) => m.type === 'sendTaken'), [], 'a message of the page another panel built is not taken');
  before.fromPage({ type: 'send', text: 'sent on Y', sendId: 'sy1', pageId: yId });
  await turns();
  assert.deepEqual(before.posted.slice(since).filter((m) => m.type === 'sendTaken').map((m) => m.id), ['sy1'], 'its own page\'s message is taken, named by its id');
  assert.deepEqual(y.conversation.sent.map(String), ['sent on Y']);
  before.fromPage({ type: 'send', text: 'with no id', pageId: yId });
  await turns();
  assert.equal(before.posted.slice(since).filter((m) => m.type === 'sendTaken').length, 1, 'a message that names no send of its own gets no answer');
});

test('the page\'s record of what it sent waits for the panel\'s answer, for a while at most, and knows each id once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(typeof P.sendWaits, 'function', 'the page keeps its sends until they are taken (sendWaits)');
  const w = P.sendWaits({ tag: 'p' });
  assert.equal(w.waiting, false);
  const one = { text: 'one' };
  const a = w.start(one);
  assert.match(a, /^sp\d+$/, 'the id names the page it came from');
  assert.equal(w.waiting, true, 'a message sent waits for its answer');
  assert.equal(w.take('sother'), null, 'an id the page did not give is not its own');
  assert.equal(w.waiting, true);
  assert.equal(w.take(a), one, 'the answer gives back what went with that message');
  assert.equal(w.waiting, false);
  assert.equal(w.take(a), null, 'once');
  const b = w.start({ text: 'two' });
  assert.notEqual(b, a);
  t.mock.timers.tick(P.SEND_TAKEN_MS - 1);
  assert.equal(w.waiting, true);
  t.mock.timers.tick(1);
  assert.equal(w.waiting, false, 'one no panel answered waits no longer, so that Enter sends it again');
  assert.deepEqual(w.take(b), { text: 'two' }, 'an answer that comes later still names it');
  assert.ok(P.SEND_TAKEN_MS >= 1000 && P.SEND_TAKEN_MS <= 5000, String(P.SEND_TAKEN_MS));
});

test('a message sent twice with one id, as one the page sends again after it waited for its answer, goes once and is answered twice', async (t) => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const y = panelOn(vscode, panel, 'ses_y');
  t.after(() => y.dispose());
  const yId = idOf(panel.webview.html);
  const since = panel.posted.length;
  panel.fromPage({ type: 'send', text: 'hello', sendId: 'sy1', pageId: yId });
  await turns();
  panel.fromPage({ type: 'send', text: 'hello', sendId: 'sy1', pageId: yId });
  await turns();
  assert.deepEqual(y.conversation.sent.map(String), ['hello'], 'the conversation gets it once');
  assert.deepEqual(panel.posted.slice(since).filter((m) => m.type === 'sendTaken').map((m) => m.id), ['sy1', 'sy1'], 'and the page hears both times that it was taken');
  panel.fromPage({ type: 'send', text: 'hello', sendId: 'sy2', pageId: yId });
  await turns();
  assert.deepEqual(y.conversation.sent.map(String), ['hello', 'hello'], 'the same words sent anew, with an id of their own, go again');
});

test('the page sends a message again with its id once it waited no longer, while the box still holds it as it went', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const w = P.sendWaits({ tag: 'p' });
  const pic = { name: 'a.png' };
  const a = w.start({ text: 'one', images: [pic], documents: [], selections: [], picked: [] });
  t.mock.timers.tick(P.SEND_TAKEN_MS);
  assert.equal(w.waiting, false);
  const again = w.start({ text: 'one', images: [pic], documents: [], selections: [], picked: [] });
  assert.equal(again, a, 'the same words with the same picture go with the same id');
  assert.equal(w.waiting, true, 'and wait for the answer again');
  t.mock.timers.tick(P.SEND_TAKEN_MS);
  const changed = w.start({ text: 'one more', images: [pic], documents: [], selections: [], picked: [] });
  assert.notEqual(changed, a, 'other words are another message');
  t.mock.timers.tick(P.SEND_TAKEN_MS);
  assert.notEqual(w.start({ text: 'one more', images: [{ name: 'a.png' }], documents: [], selections: [], picked: [] }), changed, 'so is another picture of the same name');
  t.mock.timers.tick(P.SEND_TAKEN_MS);
  const c = w.start({ text: 'two', images: [], documents: [], selections: [], picked: [] });
  assert.ok(w.take(c));
  assert.notEqual(w.start({ text: 'two', images: [], documents: [], selections: [], picked: [] }), c, 'one that was taken is not sent again under its id');
});

test('once a message is taken the box lets go of its words and keeps what was typed after them', () => {
  assert.equal(typeof P.boxAfterTaken, 'function');
  assert.equal(P.boxAfterTaken('hello', 'hello'), '');
  assert.equal(P.boxAfterTaken('hello w', 'hello'), ' w', 'what was typed after Enter stays');
  assert.equal(P.boxAfterTaken('hell', 'hello'), null, 'a box changed otherwise is left as it is');
  assert.equal(P.boxAfterTaken('', 'hello'), null);
  assert.equal(P.boxAfterTaken('kept', ''), 'kept', 'a message of pictures alone leaves the words');
});

test('the page sends the message with an id and keeps the box until the panel takes it', () => {
  const submit = body('submit');
  const posted = submit.indexOf('api.postMessage(msg);');
  assert.ok(posted > 0, submit);
  assert.match(submit.slice(0, posted), /msg\.sendId = sendWait\.start\(/, 'the message goes with the id of its send');
  assert.match(submit.slice(0, submit.indexOf('noteSent();')), /if \(sendWait\.waiting\) return/, 'Enter does not send it again while it waits');
  assert.doesNotMatch(submit.slice(posted), /input\.value = '';/, 'the box keeps the words once the message goes');
  assert.doesNotMatch(submit.slice(posted), /images\.length = 0|documents\.length = 0|selections\.length = 0/, 'and what goes with them');
  const taken = body('sendTaken');
  assert.match(taken, /sendWait\.take\(/);
  assert.match(taken, /P\.boxAfterTaken\(input\.value, /);
  assert.match(taken, /saveDraft\(\);/, 'the draft saved then is the box as it is left');
});

test('the page takes the panel\'s answer, and a request to save its draft now, as they come', () => {
  const at = PAGE.indexOf("window.addEventListener('message', (e) => {\n    const m = e.data || {};\n    const took = P.viewTaken(m);");
  assert.ok(at > 0, 'the page\'s listener of messages');
  const listener = PAGE.slice(at, PAGE.indexOf('gate.put(m);', at));
  assert.match(listener, /m\.type === 'sendTaken'[^\n]*sendTaken\(m\.id\)/, 'not after a reset drawn meanwhile');
  assert.match(listener, /m\.type === 'draftNow'[^\n]*draftNow\(\)/);
});

test('a panel of the sidebar tells the sidebar which messages are its page\'s', (t) => {
  const vscode = createFakeVscode();
  const panel = Object.assign(createFakePanel(), { inSidebar: true });
  const x = panelOn(vscode, panel, 'ses_x');
  t.after(() => x.dispose());
  const xId = idOf(panel.webview.html);
  assert.equal(typeof panel.ownsMessage, 'function', 'src/host/chat-sidebar.js asks it before it takes a first message as the empty view\'s');
  assert.deepEqual([panel.ownsMessage({ type: 'send', pageId: xId }), panel.ownsMessage({ type: 'send', pageId: 'another' }), panel.ownsMessage({ type: 'send' })], [true, false, true]);
  const tab = createFakePanel();
  const y = panelOn(vscode, tab, 'ses_y');
  t.after(() => y.dispose());
  assert.equal(tab.ownsMessage, undefined, 'a tab\'s panel is not given it');
});

test('a panel asks its page to save its draft as it closes', (t) => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const x = panelOn(vscode, panel, 'ses_x');
  t.after(() => x.dispose());
  const since = panel.posted.length;
  x.dispose();
  assert.deepEqual(panel.posted.slice(since).map((m) => m.type), ['draftNow']);
});

test('the draft the page of a closed panel sends goes to its own conversation, not to the next one\'s', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const vscode = createFakeVscode();
  const before = createFakePanel();
  const next = createFakePanel();
  next.webview = before.webview;
  next.posted = before.posted;
  const record = createDraftRecord({ memo: memo() });
  const chats = new Set();
  const x = panelOn(vscode, before, 'ses_x');
  const xId = idOf(before.webview.html);
  chats.add(x);
  const xDrafts = followDrafts({ chat: x, panel: { webview: before.webview }, record, chats });
  const drafts = new Map();
  const keepX = (text) => keepClosedDraft({ chat: x, chats, drafts, engine: 'claude', text });
  before.fromPage({ type: 'draftKept', text: 'saved before', pageId: xId });
  assert.equal(record.get('ses_x'), 'saved before');
  /* The sidebar leaves X: its panel closes with what it knew of the draft, then Y's panel takes the webview. */
  x.panel.inSidebar = true;
  before.dispose();
  chats.delete(x);
  xDrafts.close(keepX(), keepX);
  const y = panelOn(vscode, next, 'ses_y');
  const yId = idOf(before.webview.html);
  chats.add(y);
  const yDrafts = followDrafts({ chat: y, panel: { webview: before.webview }, record, chats });
  t.after(() => { x.dispose(); y.dispose(); yDrafts.close(true); });
  before.fromPage({ type: 'draftKept', text: 'typed just before', pageId: xId });
  assert.equal(record.get('ses_x'), 'typed just before', 'X\'s page saves after its panel closed: X\'s own record has it');
  assert.equal(drafts.get('ses_x'), 'typed just before', 'and so does the draft the next page of X starts with');
  assert.equal(record.get('ses_y'), '', 'Y\'s record does not');
  before.fromPage({ type: 'draftKept', text: 'names no page' });
  assert.equal(record.get('ses_x'), 'typed just before', 'a draft that names no page is not taken as X\'s any more');
  before.fromPage({ type: 'draftKept', text: 'typed for Y', pageId: yId });
  assert.equal(record.get('ses_y'), 'typed for Y');
  assert.equal(record.get('ses_x'), 'typed just before');
  before.fromPage({ type: 'draftKept', text: '', pageId: xId });
  assert.equal(record.get('ses_x'), '', 'a box X\'s page left empty takes X\'s draft out');
  assert.equal(drafts.has('ses_x'), false);
  t.mock.timers.tick(60000);
  before.fromPage({ type: 'draftKept', text: 'long after', pageId: xId });
  assert.equal(record.get('ses_x'), '', 'a while after its panel closed, that page is not listened to any more');
});

test('a draft the closed page sends while another page of the conversation is open is that page\'s to keep', (t) => {
  const vscode = createFakeVscode();
  const side = createFakePanel();
  const tab = createFakePanel();
  const record = createDraftRecord({ memo: memo() });
  const chats = new Set();
  const x = panelOn(vscode, side, 'ses_x');
  const xId = idOf(side.webview.html);
  const twin = panelOn(vscode, tab, 'ses_x');
  chats.add(x);
  chats.add(twin);
  t.after(() => { x.dispose(); twin.dispose(); });
  const xDrafts = followDrafts({ chat: x, panel: { webview: side.webview }, record, chats });
  side.dispose();
  chats.delete(x);
  const drafts = new Map();
  const keepX = (text) => keepClosedDraft({ chat: x, chats, drafts, engine: 'claude', text });
  xDrafts.close(keepX(), keepX);
  record.set('ses_x', 'in the tab');
  side.fromPage({ type: 'draftKept', text: 'late from the sidebar', pageId: xId });
  assert.equal(record.get('ses_x'), 'in the tab');
  assert.equal(drafts.has('ses_x'), false);
});

test('a page closing keeps the draft it is given in place of the one its panel knew', () => {
  const chat = { conversation: { id: 'cc1' }, keptDraft: 'older', disposed: false, panel: { inSidebar: true } };
  const drafts = new Map();
  assert.equal(keepClosedDraft({ chat, chats: new Set(), drafts, engine: 'claude', text: 'newer' }), true);
  assert.equal(drafts.get('cc1'), 'newer');
  assert.equal(keepClosedDraft({ chat, chats: new Set(), drafts, engine: 'claude' }), true);
  assert.equal(drafts.get('cc1'), 'older', 'without one, the panel\'s');
  assert.equal(keepClosedDraft({ chat, chats: new Set(), drafts, engine: 'claude', text: '' }), false);
  assert.equal(drafts.has('cc1'), false);
});
