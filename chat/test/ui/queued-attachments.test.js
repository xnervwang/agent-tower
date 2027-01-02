// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What went with a message sent while a turn runs, on its row at the end of the conversation before the agent takes it
 * up, as Claude Code's own page draws a held prompt with the same chips as the message it becomes (its images,
 * documents, pasted texts, selections and the editor's file, above its words) and Codex's own page draws a queued
 * message with its pictures small before its words. The page's own copy of the message (ui.queued) keeps what went
 * with it without the pictures' data, which the page draws from the copies it kept as it sent them; a held row draws
 * the agent's (head().held, head().agentQueue). A row drawn again, as each head redraws the queue, keeps the elements
 * of its pictures. The events and the files are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createHeldPage } = require('../../src/host/held-page');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { Doc } = require('./home-dom');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const T = 1700000000000;
/* A picture of one pixel, as a page pastes one. */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const URL1 = `data:image/png;base64,${PNG}`;
const URL2 = `data:image/png;base64,${PNG.replace('AAAA', 'AAAB')}`;
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

function running(engine = 'claude') {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  return vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: 'first', at: T, messageId: 'u0' }], s, T);
}

/* ---------- the view model and the host ---------- */

test('what goes with a message is named for its queued row as the agent names it, without the data of any of it', () => {
  const sent = vm.sentAttachments({
    images: [{ mediaType: 'image/png', data: PNG, name: 'image.png' }, { mediaType: 'image/png', data: PNG, name: 'chart.png' }],
    documents: [{ kind: 'text', name: 'Pasted text', mediaType: 'text/plain', data: b64('a long paste'), pasted: true }, { kind: 'pdf', name: 'spec.pdf', mediaType: 'application/pdf', data: 'JVBERi0=' }],
    files: [{ path: '/w/app/a.js', name: 'a.js', text: 'x = 1', startLine: 3, endLine: 4 }, { path: '/w/app/b.js', name: 'b.js', opened: true }, { path: '/w/app/c.js', name: 'c.js' }],
    ideContext: 'not a card',
  });
  assert.deepEqual(sent, [
    { kind: 'file', name: 'b.js', path: '/w/app/b.js', opened: true },
    { kind: 'image', name: 'image.png' }, { kind: 'image', name: 'chart.png' },
    { kind: 'document', name: 'Pasted text' }, { kind: 'document', name: 'spec.pdf' },
    { kind: 'selection', name: 'a.js', path: '/w/app/a.js', startLine: 3, endLine: 4 }, { kind: 'file', name: 'c.js', path: '/w/app/c.js' },
  ], "the editor's file first, then the pictures, the documents and the files, as Claude Code's panel orders a message's chips");
  assert.deepEqual(vm.sentAttachments(null), []);
  assert.deepEqual(vm.sentAttachments([{ mediaType: 'image/png', data: PNG, name: 'image.png' }]), [{ kind: 'image', name: 'image.png' }], 'an array is the images');
});

test("the page's own copy of a message sent while a turn runs keeps what went with it, until the agent's held row takes its place", () => {
  let s = running();
  const attachments = vm.sentAttachments({ images: [{ mediaType: 'image/png', data: PNG, name: 'image.png' }], documents: [{ kind: 'text', name: 'Pasted text', data: b64('p'), pasted: true }] });
  s = vm.reduce(s, { type: 'ui.queued', text: 'look at this', images: 1, documents: 1, attachments }, T + 1);
  const q = vm.head(s).queued[0];
  assert.deepEqual(q.attachments, [{ kind: 'image', name: 'image.png' }, { kind: 'document', name: 'Pasted text' }]);
  assert.ok(!JSON.stringify(vm.head(s)).includes(PNG), 'no picture data in the head');
  s = vm.reduce(s, { type: 'ui.queued', text: '', attachments: [{ kind: 'image', name: 'image.png' }] }, T + 2);
  assert.deepEqual(vm.head(s).queued.map((x) => x.attachments.length), [2, 1], 'one with nothing but a picture is queued too');
  s = vm.reduce(s, { type: 'userMessage', messageId: 'u1', text: 'look at this', at: T + 3, held: true, attachments: [{ kind: 'image', name: 'image.png', url: URL1 }] }, T + 3);
  assert.deepEqual(vm.head(s).queued.map((x) => x.text), [''], 'its held row takes its place');
  assert.deepEqual(vm.head(s).held[0].attachments, [{ kind: 'image', name: 'image.png', url: URL1 }]);
});

function setup(conversation) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat };
}
const lastHead = (panel) => panel.posted.filter((m) => m.head).pop().head;

test('a message the page sends while a turn runs shows queued with what went with it, the pictures by name', async () => {
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  conversation.attachments = () => ({ images: true, files: true, selection: true, pdf: true, text: true });
  conversation.send = () => new Promise(() => {});
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'u0', text: 'first', at: 1 });
    await settle(40);
    panel.fromPage({ type: 'send', text: 'what colours?', images: [{ mediaType: 'image/png', data: PNG, name: 'image.png' }],
      documents: [{ kind: 'text', name: 'Pasted text', mediaType: 'text/plain', data: b64('a long paste'), pasted: true }],
      selections: [{ path: '/w/app/a.js', name: 'a.js', text: 'x = 1', startLine: 3, endLine: 3 }] });
    await settle(60);
    const q = lastHead(panel).queued;
    assert.deepEqual(q.map((x) => x.text), ['what colours?']);
    assert.deepEqual(q[0].attachments, [{ kind: 'image', name: 'image.png' }, { kind: 'document', name: 'Pasted text' },
      { kind: 'selection', name: 'a.js', path: '/w/app/a.js', startLine: 3, endLine: 3 }]);
    assert.ok(!JSON.stringify(lastHead(panel)).includes(PNG), 'the picture is not posted with every head');
  } finally { chat.dispose(); }
});

test('a message sent from the page of a conversation the background process runs stays queued with what went with it, the history read again or not', async () => {
  const vscode = createFakeVscode();
  const made = [];
  const heldPage = createHeldPage({
    backend: { engine: () => ({}), engineOf: () => 'claude' },
    makePanel: (opts) => { const c = new ChatPanel({ ...opts, vscode, extensionUri: Uri.file(ROOT) }); made.push(c); return c; },
  });
  const events = [{ type: 'turnStart', turnId: 't1', at: 1000 }, { type: 'userMessage', messageId: 'u1', text: 'Wait a minute.', at: 1000 }];
  const panel = createFakePanel();
  const view = heldPage(panel, { sessionId: '01a27300-0000-7000-8000-0000000000bb', engine: 'claude', banner: { text: 'Running in the background.', live: true },
    read: async () => events, act: () => new Promise(() => {}), takes: () => true, later: () => {} });
  panel.fromPage({ type: 'ready' });
  await settle();
  panel.fromPage({ type: 'send', text: 'and this one', images: [{ mediaType: 'image/png', data: PNG, name: 'image.png' }] });
  await settle();
  const names = () => (made[0].state.queued || []).map((q) => (q.attachments || []).map((a) => `${a.kind}:${a.name}`));
  assert.deepEqual(names(), [['image:image.png']]);
  view.refresh();
  await settle();
  assert.deepEqual(names(), [['image:image.png']], 'drawn again from the history, which does not have it yet');
  view.dispose();
});

/* ---------- the page ---------- */

/* The page's parts that draw the queue, run on the stand-in DOM: el, icon, metaRow, the cards (attachmentEl), the
   held rows, the page's own queued rows and paintQueued, with the page's copies of the pictures it sent. */
function cut(name, required = true) {
  const m = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE);
  if (!m && required) throw new Error(`chat.js has no function ${name}`);
  return m ? m[0] : '';
}
function constLine(name) {
  const m = new RegExp(`\\n  (?:const|let) ${name} = [^\\n]*\\n`).exec(PAGE);
  return m ? m[0] : '';
}
function queuePage({ agent = 'Claude Code' } = {}) {
  const doc = new Doc();
  const posted = [];
  const asked = [];
  const body = `
    const log = document.createElement('div');
    const queuedEl = document.createElement('div');
    const statusEl = document.createElement('div');
    log.append(queuedEl, statusEl);
    const caps = { queue: false };
    let agentQueueNow = null;
    let queuedNow = [];
    const stamp = (at) => 'at ' + at;
    const sentPastes = new WeakMap();
    const imageCache = new Map();
    function askImage(src) { asked.push(src); }
    function drawAttImage() {}
    function openImage() {}
    function keepQueuedLast() {}
    function sendWaitLine() { return document.createElement('div'); }
    const SENT_PICTURES_KEPT = 4;
    const SENT_PICTURES_FOR = 40;
    const sentPictures = [];
    const sentPicturesOf = new Map();
    let entriesDrawn = 0;
    ${constLine('HELD_BUSY')}${constLine('heldBusy')}${constLine('heldSendable')}${constLine('queuedDrawing')}${constLine('queuedCardsKept')}
    ${cut('el')}${cut('icon')}${cut('metaRow')}${cut('keepSentPictures')}${cut('attachmentEl')}${cut('numberPictures')}${cut('queuedCardEl', false)}
    /* The queue's folds (queuedFold, showQueue), with stand-ins for what measures them and for their buttons. */
    const queuedOpen = new Set();
    const queuedFolds = { next: [], shown: [] };
    const foldOf = new Map();
    const foldWatch = { observe() {}, unobserve() {} };
    function paintFolds() {}
    function foldButton(entry, cls, text) { const b = el('button', cls, text); b.hidden = true; return b; }
    ${constLine('queuedShown')}${cut('queuedRowKey')}${constLine('saidBelow')}${cut('showQueue')}${cut('queuedFold')}
    const SVG_NS = 'http://www.w3.org/2000/svg';
    ${cut('heldRows')}${cut('sendAllGlyph')}${cut('heldButtons')}${cut('queuedBox')}${cut('paintQueued')}
    return { paintQueued, keepSentPictures, queuedEl, log };`;
  const make = new Function('document', 'P', 'C', 'api', 'AGENT', 'asked', body);
  const page = make(doc, P, C, { postMessage: (m) => posted.push(m) }, agent, asked);
  return { ...page, doc, posted, asked };
}
const rowsOf = (page) => page.queuedEl.children.filter((r) => r.classList.contains('queued-msg'));
const cardsOf = (row) => row.querySelectorAll('.user-att .att-card');
const imgOf = (row) => row.querySelector('.user-att img.att-img');

test("a held row draws what went with its message as the message's chips above its words: a picture small, a document, a pasted text, a selection", () => {
  const page = queuePage();
  page.paintQueued({ status: 'running', heldActions: null, queued: [], held: [{ messageId: 'u1', text: 'what colours?', typed: true, at: T,
    attachments: [{ kind: 'image', name: 'image.png', url: URL1 }, { kind: 'document', name: 'spec.pdf' }, { kind: 'document', name: 'Pasted text', text: 'a long paste' },
      { kind: 'selection', name: 'a.js', path: '/w/app/a.js', startLine: 3, endLine: 4 }] }] });
  const [row] = rowsOf(page);
  assert.ok(row, 'one queued row');
  const cards = cardsOf(row);
  assert.deepEqual(cards.map((c) => c.querySelector('.att-name').textContent), ['Image', 'spec.pdf', 'Pasted text', 'a.js#3-4']);
  assert.equal(imgOf(row).src, URL1, 'the picture from the data: URL the agent gave');
  const box = row.querySelector('.user-box');
  assert.deepEqual(box.children.map((c) => c.className), ['user-att', 'fold', 'fold-less'],
    'the chips come first in the box, above the fold of the time and the words, as on a sent message');
  assert.equal(row.querySelector('.bubble').textContent, 'what colours?');
  assert.ok('chips' in row.dataset, 'the row says it has chips, for Queued to stand level with them');
});

test('a held row with nothing but pictures draws them with no words in their place; one with nothing at all goes on as before', () => {
  const page = queuePage();
  page.paintQueued({ status: 'running', heldActions: null, queued: [], held: [
    { messageId: 'u1', text: '', typed: true, at: T, attachments: [{ kind: 'image', name: 'image.png', url: URL1 }, { kind: 'image', name: 'image.png', url: URL2 }] },
    { messageId: 'u2', text: 'just words', typed: true, at: T + 1 }] });
  const [a, b] = rowsOf(page);
  assert.deepEqual(cardsOf(a).map((c) => c.querySelector('img').src), [URL1, URL2]);
  assert.equal(a.querySelector('.bubble').textContent, '', 'no "image.png, image.png" for words');
  assert.equal(b.querySelector('.user-att'), null, 'no chips row for a message that has none');
  assert.ok(!('chips' in b.dataset));
  assert.equal(b.querySelector('.bubble').textContent, 'just words');
});

test("the page's own copy of a queued message draws its pictures from what the page kept as it sent them, each copy taken by one row", () => {
  const page = queuePage();
  page.keepSentPictures('look at this', [URL1]);
  page.keepSentPictures('', [URL2]);
  page.paintQueued({ status: 'running', heldActions: null, held: [], queued: [
    { id: 'q1', text: 'look at this', at: T, images: 1, attachments: [{ kind: 'image', name: 'image.png' }] },
    { id: 'q2', text: '', at: T + 1, images: 1, attachments: [{ kind: 'image', name: 'image.png' }] },
    { id: 'q3', text: '', at: T + 2, images: 1, attachments: [{ kind: 'image', name: 'image.png' }] }] });
  const rows = rowsOf(page);
  assert.equal(imgOf(rows[0]).src, URL1);
  assert.equal(imgOf(rows[1]).src, URL2, 'one with no words takes the copy sent with no words');
  assert.equal(imgOf(rows[2]), null, 'none is left for the third, which shows an image\'s icon');
  assert.equal(cardsOf(rows[2]).length, 1);
  page.paintQueued({ status: 'running', heldActions: null, held: [{ messageId: 'u1', text: 'look at this', typed: true, at: T, attachments: [{ kind: 'image', name: 'image.png' }] }], queued: [] });
  assert.equal(imgOf(rowsOf(page)[0]).src, URL1, 'a held row the agent gives without the picture\'s data takes the copy too');
});

test('each head draws the queue again, and a picture already drawn keeps its element, so it is not decoded again', () => {
  const page = queuePage();
  const h = () => ({ status: 'running', heldActions: null, queued: [], held: [{ messageId: 'u1', text: 'what colours?', typed: true, at: T, attachments: [{ kind: 'image', name: 'image.png', url: URL1 }] }] });
  page.paintQueued(h());
  const first = imgOf(rowsOf(page)[0]);
  page.paintQueued(h());
  page.paintQueued(h());
  assert.strictEqual(imgOf(rowsOf(page)[0]), first);
  page.paintQueued({ status: 'running', heldActions: null, queued: [], held: [] });
  page.paintQueued(h());
  assert.notStrictEqual(imgOf(rowsOf(page)[0]), first, 'one let go once its row went is made anew');
});

test("a file the words name with an @ is no chip of the queued row, as in the message it becomes", () => {
  const page = queuePage({ agent: 'OpenCode' });
  page.paintQueued({ status: 'running', heldActions: null, queued: [], held: [{ messageId: 'h1', text: 'see @src/app.js', typed: true, at: T,
    attachments: [{ kind: 'file', name: 'app.js', path: '/w/src/app.js' }, { kind: 'file', name: 'notes.md', path: '/w/notes.md' }] }] });
  assert.deepEqual(cardsOf(rowsOf(page)[0]).map((c) => c.querySelector('.att-name').textContent), ['notes.md']);
});

/* ---------- Codex's queue ---------- */

function codexQueue() {
  const doc = new Doc();
  const asked = [];
  const QUEUE_WORDS = require('../../media/codex-turn.js').QUEUE_WORDS;
  const body = `
    const queuedEl = document.createElement('div');
    const T = { QUEUE_WORDS };
    const LOOK = 'codex';
    const stamp = (at) => 'at ' + at;
    const imageCache = new Map();
    function askImage(src) { asked.push(src); }
    function drawAttImage() {}
    function openQueueMenu() {}
    const SVG_NS = 'http://www.w3.org/2000/svg';
    ${constLine('CX_QUEUED_PICTURES')}${constLine('queuedDrawing')}${constLine('queuedCardsKept')}
    function keepQueuedLast() {}
    /* The queue's folds (queuedFold, showQueue), with stand-ins for what measures them and for their buttons. */
    const queuedOpen = new Set();
    const queuedFolds = { next: [], shown: [] };
    const foldOf = new Map();
    const foldWatch = { observe() {}, unobserve() {} };
    function paintFolds() {}
    function foldButton(entry, cls, text) { const b = el('button', cls, text); b.hidden = true; return b; }
    ${constLine('queuedShown')}${cut('queuedRowKey')}${constLine('saidBelow')}${cut('showQueue')}${cut('queuedFold')}
    ${cut('el')}${cut('icon')}${cut('metaRow')}${cut('codexQueuedThumbs', false)}${cut('queueGlyph')}${cut('queueDrag')}${cut('cxQueuedRow')}${cut('nameQueueHandles')}${cut('placeSendAll')}${cut('sendAllGlyph')}${cut('paintAgentQueue')}
    /* codex-chat.js gives the page its pictures (codexQueuedThumbs) through hook() and its words (CXP). */
    const hook = (name) => (name === 'codexQueuedThumbs' ? codexQueuedThumbs : null);
    return { paintAgentQueue, queuedEl };`;
  const page = new Function('document', 'P', 'api', 'QUEUE_WORDS', 'asked', 'CXP', body)(doc, P, { postMessage() {} }, QUEUE_WORDS, asked, require('../../media/codex-chat.js'));
  return { ...page, asked };
}

test("a message in Codex's queue on a Codex page has its pictures small before its words, as Codex's own page has them", () => {
  const page = codexQueue();
  page.paintAgentQueue({ paused: false, items: [
    { id: 'q1', text: 'what colours?', attachments: [{ kind: 'image', name: 'image', url: URL1 }, { kind: 'image', name: 'shot.png', path: '/w/shot.png' }] },
    { id: 'q2', text: '', attachments: [{ kind: 'image', name: 'image', url: URL1 }, { kind: 'image', name: 'image', url: URL2 }] },
    { id: 'q3', text: '', attachments: [{ kind: 'selection', name: 'a.js:3-5', path: '/w/a.js' }] },
    { id: 'q4', text: '', attachments: [{ kind: 'file', name: 'a.txt', path: '/w/a.txt' }, { kind: 'file', name: 'b.txt', path: '/w/b.txt' }] }] });
  const rows = page.queuedEl.children;
  const thumbs = (r) => r.querySelectorAll('.queued-thumbs img');
  const words = (r) => r.querySelector('.cx-queued-text').textContent;
  assert.deepEqual(thumbs(rows[0]).map((i) => i.src || i.dataset.src), [URL1, '/w/shot.png'], 'one from its data: URL, one read from its file');
  assert.deepEqual(page.asked, ['/w/shot.png']);
  assert.equal(rows[0].querySelector('.queued-thumbs').nextElementSibling.className, 'cx-queued-text', 'before the words');
  assert.equal(words(rows[0]), 'what colours?');
  assert.equal(words(rows[1]), '2 images', "a message of pictures alone is named as Codex's page names it");
  assert.equal(thumbs(rows[1]).length, 2);
  assert.equal(words(rows[2]), '1 selection');
  assert.equal(words(rows[3]), 'a.txt, b.txt', 'files by their names');
  assert.match(CSS, /\.queued-thumbs \.att-img \{[^}]*width: 24px;[^}]*height: 24px;/, "Codex's 24px");
});

test("Codex's queue is drawn again only when it changes, which a picture's data: URL does not have to be turned into a string to tell", () => {
  const paint = /function paintQueued\(h\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.doesNotMatch(paint, /JSON\.stringify\(agentQueueNow\)/, 'no JSON of the pictures with each head');
});

/* ---------- the pictures go to the page once ---------- */

/* A picture as large as a screenshot, past the length a head carries inline (chat-panel.js PICTURE_INLINE). */
const BIG = `data:image/png;base64,${'A'.repeat(20000)}`;

test('a held message\'s large picture goes to the page once, and every head after names it by its key', async () => {
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const { panel, chat } = setup(conversation);
  try {
    await settle();
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', messageId: 'u1', text: 'look', at: 2, held: true, attachments: [{ kind: 'image', name: 'image.png', url: BIG }, { kind: 'image', name: 'dot.png', url: URL1 }] });
    await settle(40);
    for (let i = 0; i < 5; i++) { conversation.emit({ type: 'text', delta: `part ${i}. ` }); await settle(30); }
    const heads = panel.posted.filter((m) => m.head && m.head.held && m.head.held.length).map((m) => m.head);
    assert.ok(heads.length >= 3, `the head went with each update: ${heads.length}`);
    for (const h of heads) {
      assert.ok(!JSON.stringify(h).includes('A'.repeat(1000)), 'no head carries the large picture');
      const [big, dot] = h.held[0].attachments;
      assert.equal(typeof big.picture, 'string');
      assert.equal(big.url, undefined);
      assert.equal(dot.url, URL1, 'a small one goes as it is');
    }
    const sent = panel.posted.filter((m) => m.type === 'pictures');
    assert.equal(sent.length, 1, 'posted once');
    assert.deepEqual(Object.entries(sent[0].pictures), [[heads[0].held[0].attachments[0].picture, BIG]]);
    const before = panel.posted.findIndex((m) => m.type === 'pictures');
    const first = panel.posted.findIndex((m) => m.head && m.head.held && m.head.held.length);
    assert.ok(before >= 0 && before < first, 'before the first head that names it');
    panel.fromPage({ type: 'ready' });
    await settle(40);
    assert.equal(panel.posted.filter((m) => m.type === 'pictures').length, 2, 'a page made again gets it again');
  } finally { chat.dispose(); }
});

test('the page puts each picture a head names by its key back in its place before it draws the head', () => {
  const body = `
    const pagePictures = new Map();
    ${constLine('PAGE_PICTURES_MAX')}${cut('keepPictures')}${cut('withPictures')}
    return { keepPictures, withPictures, pagePictures };`;
  const page = new Function(body)();
  page.keepPictures({ p1: BIG });
  const h = { status: 'running', held: [{ messageId: 'u1', text: 'look', attachments: [{ kind: 'image', name: 'image.png', picture: 'p1' }, { kind: 'image', name: 'x', picture: 'p9' }] }],
    queued: [], agentQueue: { paused: false, items: [{ id: 'q1', text: '', attachments: [{ kind: 'image', name: 'image', picture: 'p1' }] }] } };
  const out = page.withPictures(h);
  assert.equal(out.held[0].attachments[0].url, BIG);
  assert.equal(out.held[0].attachments[1].url, undefined, 'one it does not have draws as an image\'s icon');
  assert.equal(out.agentQueue.items[0].attachments[0].url, BIG, "Codex's queue too");
  assert.equal(h.held[0].attachments[0].url, undefined, 'the head as it came is left as it was');
  for (let i = 0; i < 200; i++) page.keepPictures({ [`k${i}`]: 'data:image/png;base64,AAAA' });
  assert.ok(page.pagePictures.size <= 64, `at most so many kept: ${page.pagePictures.size}`);
  assert.match(PAGE, /function applyHead\(h\) \{\n\s*h = withPictures\(h\);\n\s*head = h;/, 'every head, as it comes');
  assert.match(PAGE, /if \(m\.type === 'pictures'\) \{ keepPictures\(m\.pictures\); return; \}/);
});
