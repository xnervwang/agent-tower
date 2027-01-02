// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's queue on a Codex page, as Codex's own page lists the messages it holds for the next turn: not at the end of
 * the log but in the bottom bar over the message box's panel, where it stays as the log scrolls (media/chat.js
 * keepQueuedLast); a panel of its own at most three tenths of the page's height, which scrolls within itself past that
 * (codex-chrome.css); a line for each message (chat.js cxQueuedRow): the queue's mark at its left, or a notice's, or the
 * round mark of the conversation a message comes from; the pictures it carries after it, three at most and how many
 * more; its words cut to the line, all of them on hover; and its buttons at its right, Delete, Edit message, Steer and
 * the …, showing throughout. A Claude Code, OpenCode or Antigravity page, and a page of Codex in the Claude Code panel's
 * look, keep the queue at the end of the log, each message in its box. The messages are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const P = require('../../media/chat.js');
const { Doc } = require('./home-dom');
const chatText = require('./page-text');

const PAGE = chatText.script();
const CHROME = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-chrome.css'), 'utf8');
const QUEUE_WORDS = require('../../media/codex-turn.js').QUEUE_WORDS;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pic = (n) => ({ kind: 'image', name: 'image', url: `data:image/png;base64,${PNG.replace('AAAA', `AA${String(n).padStart(2, '0')}`)}` });

/* The statement of chat.js that starts with `head`, up to its end at `tail`. */
function statement(head, tail) {
  const at = PAGE.indexOf(head);
  assert.ok(at >= 0, `chat.js has ${head.trim()}`);
  return PAGE.slice(at, PAGE.indexOf(tail, at) + tail.length);
}
/* The function `name` of chat.js, or '' where it has none. */
function cut(name) {
  const m = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE);
  return m ? m[0] : '';
}
function constLine(name) {
  const m = new RegExp(`\\n  (?:const|let) ${name} = [^\\n]*\\n`).exec(PAGE);
  return m ? m[0] : '';
}
const named = (e) => e.children.map((c) => c.id || c.className);

/* keepQueuedLast as chat.js has it, run twice on a page drawn in `look` whose queue holds `queued` messages and starts
   where the page's HTML has it (in the dock over the note, src/ui/chat-panel.js), or in the log after the working line
   (`inLog`): the log's children and the dock's after it. */
function placed(look, queued, inLog = false) {
  const doc = new Doc();
  const log = doc.createElement('main');
  log.id = 'log';
  const row = doc.createElement('div');
  row.className = 'msg reply';
  log.append(row);
  const dock = doc.createElement('div');
  dock.id = 'dock';
  const statusEl = doc.createElement('div');
  statusEl.id = 'status';
  const queuedEl = doc.createElement('div');
  queuedEl.id = 'queued';
  const noteEl = doc.createElement('div');
  noteEl.id = 'note';
  const form = doc.createElement('form');
  form.id = 'composer';
  dock.append(noteEl, form);
  if (inLog) log.append(statusEl, queuedEl); else dock.insertBefore(queuedEl, noteEl);
  for (let i = 0; i < queued; i++) queuedEl.append(doc.createElement('div'));
  const fn = statement('  function keepQueuedLast() {', '\n  }\n');
  vmod.runInNewContext(`const LOOK = ${JSON.stringify(look)};\n${fn}\nkeepQueuedLast(); keepQueuedLast();`, { log, dock, queuedEl, statusEl, noteEl, form });
  return { log: named(log), dock: named(dock) };
}

test("on a Codex page the queue stays in the bottom bar over the message box's panel, and the working line alone ends the log", () => {
  for (const queued of [0, 2]) {
    assert.deepEqual(placed('codex', queued), { log: ['msg reply', 'status'], dock: ['queued', 'note', 'composer'] },
      `${queued} queued: the queue where Codex's page lists it, over the box and what joins it, not in the log`);
  }
  assert.deepEqual(placed('codex', 1, true), { log: ['msg reply', 'status'], dock: ['queued', 'note', 'composer'] }, 'one found in the log goes back over the box');
  assert.deepEqual(placed('panel', 2), { log: ['msg reply', 'status', 'queued'], dock: ['note', 'composer'] },
    "the Claude Code panel's look keeps it at the log's end, the working line over it while it holds a message");
  assert.deepEqual(placed('panel', 0), { log: ['msg reply', 'status', 'queued'], dock: ['note', 'composer'] }, 'and while it is empty');
  assert.deepEqual(placed('panel', 1, true), { log: ['msg reply', 'status', 'queued'], dock: ['note', 'composer'] }, 'and once it is there already');
});

/* paintAgentQueue as chat.js has it on a page drawn in `look`, on the stand-in DOM, with the page's parts it calls:
   queuedEl, what it posts and the pictures it asks for. The conversation's supervisor is sup-1. */
function codexQueue(look) {
  const doc = new Doc();
  const asked = [];
  const posted = [];
  const towerMark = { content: { cloneNode: () => { const m = doc.createElement('svg'); m.setAttribute('class', 'tower-mark'); return m; } } };
  const body = `
    const queuedEl = document.createElement('div');
    const T = { QUEUE_WORDS };
    const LOOK = ${JSON.stringify(look)};
    const stamp = (at) => 'at ' + at;
    const imageCache = new Map();
    function askImage(src) { asked.push(src); }
    function drawAttImage() {}
    function openQueueMenu() {}
    const $ = (id) => (id === 'towerMark' ? towerMark : null);
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const supKeys = new Set(['codex:sup-1']);
    const titleBy = new Map();
    const colorOf = () => '';
    const slotOf = () => 2;
    const supLang = () => 'en';
    const relayLang = () => 'en';
    function queuedBox() { throw new Error('a box of the log'); }
    ${constLine('supervises')}${constLine('senderTitle')}${constLine('CX_QUEUED_PICTURES')}${constLine('queuedDrawing')}${constLine('queuedCardsKept')}
    function keepQueuedLast() {}
    /* The queue's folds (queuedFold, showQueue), with stand-ins for what measures them and for their buttons. */
    const queuedOpen = new Set();
    const queuedFolds = { next: [], shown: [] };
    const foldOf = new Map();
    const foldWatch = { observe() {}, unobserve() {} };
    function paintFolds() {}
    function foldButton(entry, cls, text) { const b = el('button', cls, text); b.hidden = true; return b; }
    ${constLine('queuedShown')}${cut('queuedRowKey')}${constLine('saidBelow')}${cut('showQueue')}${cut('queuedFold')}
    ${cut('el')}${cut('icon')}${cut('metaRow')}${cut('markSender')}${cut('codexQueuedThumbs')}${cut('queueGlyph')}${cut('queueDrag')}${cut('cxQueuedRow')}${cut('nameQueueHandles')}${cut('placeSendAll')}${cut('sendAllGlyph')}${cut('paintAgentQueue')}
    const hook = (name) => (name === 'codexQueuedThumbs' ? codexQueuedThumbs : null);
    return { paintAgentQueue, queuedEl };`;
  const page = new Function('document', 'P', 'api', 'QUEUE_WORDS', 'asked', 'CXP', 'towerMark', body)(doc, P, { postMessage: (m) => posted.push(m) }, QUEUE_WORDS, asked,
    require('../../media/codex-chat.js'), towerMark);
  return { ...page, asked, posted };
}
/* What a row of the queue holds, left to right: each child's class (an image's 'img'). */
const parts = (row) => row.children.map((c) => (c.tagName === 'IMG' ? 'img' : c.getAttribute('class') || c.tagName.toLowerCase()));
/* The child of `e` with class `cls`, or null. */
const child = (e, cls) => (e ? e.children.find((c) => c.classList.contains(cls)) || null : null);
const actsOf = (row) => row.querySelectorAll('.queued-act').map((b) => b.dataset.action);
const button = (row, action) => row.querySelectorAll('.queued-act').find((b) => b.dataset.action === action);

test("a message in Codex's queue on a Codex page is one line: the queue's mark, its words cut to the line with all of them on hover, and its buttons", () => {
  const page = codexQueue('codex');
  const long = 'Also update the changelog once the build is done,\nand say which tests were slow   on the way.';
  page.paintAgentQueue({ paused: false, items: [{ id: 'q1', text: long, mine: true }, { id: 'q2', text: 'Then the docs.', mine: true }] });
  const rows = page.queuedEl.children;
  assert.equal(rows.length, 2, 'a row for each message');
  const [row] = rows;
  assert.deepEqual(parts(row), ['cx-queued-lead', 'cx-queued-text', 'queued-actions'], 'its mark, its words, its buttons, on one line');
  assert.ok(row.classList.contains('queued-msg') && row.classList.contains('cx-queued'), 'a queued row of a Codex page');
  assert.ok(!row.classList.contains('msg') && !row.querySelector('.user-box') && !row.querySelector('.queued-state'), 'not your message\'s box with Queued');
  assert.equal(row.dataset.queue, 'q1');
  assert.ok(child(child(row, 'cx-queued-lead'), 'cx-queued-mark'), "the queue's mark at its left");
  const text = row.querySelector('.cx-queued-text');
  assert.equal(text.textContent, 'Also update the changelog once the build is done, and say which tests were slow on the way.', 'its words on one line');
  assert.equal(text.title, long, 'all of them on hover');
  assert.deepEqual(actsOf(row), ['remove', 'edit', 'steer', 'more'], 'Delete, Edit message, Steer and the …');
  button(row, 'steer').click();
  button(row, 'remove').click();
  assert.deepEqual(page.posted, [{ type: 'queueAction', action: 'steer', id: 'q1' }, { type: 'queueAction', action: 'delete', id: 'q1' }], 'which do what they did');
});

test("a message from another conversation and a notice in Codex's queue each fit the line: whose it is, and what it says", () => {
  const page = codexQueue('codex');
  page.paintAgentQueue({ paused: false, items: [
    { id: 'q1', text: 'Keep the old parser behind a flag.', mine: false, sender: { sourceId: 'codex', sessionId: 'peer-7', title: 'Docs writer' } },
    { id: 'q2', text: 'Ship it once the docs are out.', mine: false, sender: { sourceId: 'codex', sessionId: 'sup-1', title: 'Lead planner' } },
    { id: 'q3', text: '', mine: false, notice: { label: 'notice', text: 'Docs writer finished its turn.', raw: 'Docs writer finished its turn.' } }] });
  const [peer, sup, notice] = page.queuedEl.children;
  assert.deepEqual(parts(peer), ['cx-queued-lead', 'cx-queued-from', 'cx-queued-text', 'queued-actions']);
  assert.equal(child(child(peer, 'cx-queued-lead'), 'peer-mark').textContent, 'D', "the sender's round mark");
  assert.equal(peer.querySelector('.cx-queued-from').textContent, 'Docs writer', 'its name');
  assert.equal(peer.querySelector('.cx-queued-text').textContent, 'Keep the old parser behind a flag.');
  assert.ok(peer.classList.contains('peer') && peer.dataset.peerSlot === '2', "in the sender's colour");
  assert.ok(sup.classList.contains('peer-sup'), "a supervisor's in its purple");
  assert.deepEqual(parts(notice), ['cx-queued-lead', 'cx-queued-from', 'cx-queued-text', 'queued-actions']);
  assert.ok(notice.classList.contains('queued-notice') && child(child(notice, 'cx-queued-lead'), 'tower-mark'), "Agent Tower's mark");
  assert.equal(notice.querySelector('.cx-queued-from').textContent, P.noticeTitle('en'));
  assert.equal(notice.querySelector('.cx-queued-text').textContent, 'Docs writer finished its turn.');
  for (const r of [peer, sup]) {
    assert.deepEqual(actsOf(r), ['remove', 'steer', 'more'], 'with the queue\'s buttons but Edit message, which would put words the user did not type in the message box');
  }
  assert.deepEqual(actsOf(notice), ['remove', 'steer', 'steerAll', 'more'], 'and the last of them Send all now');
  page.paintAgentQueue({ paused: false, items: [
    { id: 'q4', text: 'Run the tests again.', mine: true, supervisor: { sourceId: 'codex', sessionId: 'sup-1', title: 'Night desk' } },
    { id: 'q5', text: 'then the docs', mine: true }] });
  const [passed, own] = page.queuedEl.children;
  assert.deepEqual(actsOf(passed), ['remove', 'steer', 'more'], 'a supervisor\'s message for the user has no Edit message either');
  assert.deepEqual(parts(passed), ['cx-queued-lead', 'cx-queued-from cx-queued-relay', 'cx-queued-text', 'queued-actions'], "it names who passed it on before its words");
  assert.deepEqual([passed.querySelector('.cx-queued-from').textContent, passed.querySelector('.cx-queued-from').classList.contains('cx-queued-relay'),
    passed.querySelector('.cx-queued-text').textContent, !!child(child(passed, 'cx-queued-lead'), 'cx-queued-mark')],
  ['Sent by Night desk', true, 'Run the tests again.', true], 'as under such a message once it comes: Sent by and the supervisor, then the words alone, with the queue\'s mark');
  assert.deepEqual(actsOf(own), ['remove', 'edit', 'steer', 'steerAll', 'more'], 'words the user typed keep it');
});

test("Send all now is on the last of two or more messages in Codex's queue, beside its Steer, and moves to the new last as a message joins, the rows staying as they were", () => {
  const page = codexQueue('codex');
  const item = (id) => ({ id, text: `words of ${id}`, mine: true });
  page.paintAgentQueue({ paused: false, items: [item('q1')] });
  assert.deepEqual(actsOf(page.queuedEl.children[0]), ['remove', 'edit', 'steer', 'more'], 'one alone has none');
  page.paintAgentQueue({ paused: false, items: [item('q1'), item('q2')] });
  const [first, second] = page.queuedEl.children;
  assert.deepEqual([actsOf(first), actsOf(second)], [['remove', 'edit', 'steer', 'more'], ['remove', 'edit', 'steer', 'steerAll', 'more']]);
  const all = button(second, 'steerAll');
  assert.deepEqual([all.getAttribute('aria-label'), all.title], ['Send all now', 'Send all now, in the order queued, without interrupting the model']);
  assert.ok(all.querySelector('.send-all-mark'), 'its mark the two triangles');
  all.click();
  assert.deepEqual(page.posted.filter((m) => m.type === 'queueAction'), [{ type: 'queueAction', action: 'steerAll' }]);
  page.paintAgentQueue({ paused: false, items: [item('q1'), item('q2'), item('q3')] });
  const [a, b, c] = page.queuedEl.children;
  assert.ok(a === first && b === second, 'the rows there before are the same elements');
  assert.deepEqual([actsOf(b), actsOf(c)], [['remove', 'edit', 'steer', 'more'], ['remove', 'edit', 'steer', 'steerAll', 'more']], 'now on the new last');
  page.paintAgentQueue({ paused: false, items: [item('q1')] });
  assert.deepEqual(actsOf(page.queuedEl.children[0]), ['remove', 'edit', 'steer', 'more'], 'and gone with one left');
});

test("in the Claude Code panel's look too, a notice or another conversation's message in Codex's queue offers no Edit message", () => {
  const page = codexQueue('panel');
  page.paintAgentQueue({ paused: false, items: [{ id: 'q1', text: 'next', mine: true }] });
  assert.deepEqual(actsOf(page.queuedEl.children[0]), ['remove', 'edit', 'steer', 'more'], 'words the user typed keep it');
  /* The stand-in draws no box of the log (queuedBox), so the rule is read where the buttons are made, before the look is. */
  assert.match(cut('paintAgentQueue'), /\.\.\.\(it\.notice \|\| it\.sender \|\| it\.supervisor \? \[\] : \[act\('edit', [^\n]*\n[^\n]*\n[^\n]*\n\s*if \(LOOK === 'codex'\) return cxQueuedRow\(it, acts\);/,
    'the button is left out for a notice or a sender\'s message before the row takes either look');
});

test('the pictures of a message in the line: three at most after the mark, then how many more', () => {
  const page = codexQueue('codex');
  page.paintAgentQueue({ paused: false, items: [
    { id: 'q1', text: 'what colours?', attachments: [pic(1), pic(2)] },
    { id: 'q2', text: '', attachments: [pic(1), pic(2), pic(3), pic(4), pic(5)] }] });
  const [two, five] = page.queuedEl.children;
  assert.deepEqual(parts(two), ['cx-queued-lead', 'queued-thumbs', 'cx-queued-text', 'queued-actions']);
  assert.equal(child(two, 'queued-thumbs').children.length, 2);
  assert.equal(two.querySelector('.cx-queued-text').textContent, 'what colours?');
  assert.deepEqual(parts(child(five, 'queued-thumbs')), ['img', 'img', 'img', 'queued-more']);
  assert.equal(five.querySelector('.queued-more').textContent, '+2');
  assert.equal(five.querySelector('.cx-queued-text').textContent, '5 images', "a message of pictures alone named as Codex's page names it");
});

test('after a stop the line saying the queue waits comes first, with Resume, over the messages', () => {
  const page = codexQueue('codex');
  page.paintAgentQueue({ paused: true, items: [{ id: 'q1', text: 'next', mine: true }] });
  const [line, row] = page.queuedEl.children;
  assert.ok(line.classList.contains('queue-paused'));
  assert.equal(line.querySelector('.queue-paused-text').textContent, QUEUE_WORDS.paused);
  line.querySelector('.queue-resume').click();
  assert.deepEqual(page.posted, [{ type: 'queueAction', action: 'resume' }]);
  assert.ok(row.classList.contains('cx-queued'));
});

test("a page of Codex in the Claude Code panel's look keeps your message's box with Queued", () => {
  const page = codexQueue('panel');
  page.paintAgentQueue({ paused: false, items: [{ id: 'q1', text: 'next', mine: true }] });
  const [row] = page.queuedEl.children;
  assert.ok(row.classList.contains('msg') && row.querySelector('.user-box .bubble') && row.querySelector('.queued-state'), 'the box of the log');
  assert.ok(row.querySelector('.user-box .fold .fold-clip .bubble') && row.querySelector('.user-box .fold .fold-more') && row.querySelector('.user-box .fold-less'),
    'its words in the fold of a sent message, with Show more and Show less');
  assert.ok(!row.classList.contains('cx-queued'));
});

/* The declarations of every rule of `sheet` whose selectors include `sel`, one after another. */
function rule(sheet, sel) {
  const out = [];
  for (const m of sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(',').map((s) => s.trim()).includes(sel)) out.push(m[2]);
  }
  return out.join('');
}

test("the queue's panel on a Codex page is at most three tenths of the page high and scrolls within itself; each row keeps its line", () => {
  const panel = rule(CHROME, 'body[data-look="codex"] #dock > #queued');
  assert.match(panel, /max-height: min\(30vh, max\(38px, calc\(100vh - 300px\)\)\);/,
    'three tenths of the page at most, as Codex\'s own list; on a page too short for that and the rest of the bar under its header, one row at 300px high, three tenths from about 430px');
  assert.match(panel, /overflow-y: auto;/, 'scrolling within itself past that, the message box staying in sight');
  assert.match(panel, /overflow-x: hidden;/);
  assert.match(rule(CHROME, 'body[data-look="codex"] #log > .permission:not(.settled)'), /margin-top: 2px;/,
    "a request at the log's end, right after the last row with the queue out of the log, keeps the 2px its inset lifts it by over that row");
  const row = rule(CHROME, 'body[data-look="codex"] #queued > .cx-queued');
  assert.match(row, /flex: none;/, 'no row squeezed by the panel\'s height');
  assert.match(row, /display: flex;/);
  assert.match(row, /align-items: center;/);
  const words = rule(CHROME, 'body[data-look="codex"] #queued .cx-queued-text');
  for (const d of ['flex: 1 1 auto;', 'min-width: 0;', 'overflow: hidden;', 'text-overflow: ellipsis;', 'white-space: nowrap;']) assert.ok(words.includes(d), `the words cut to the line: ${d}`);
  const acts = rule(CHROME, 'body[data-look="codex"] #queued .cx-queued .queued-actions');
  for (const d of ['position: static;', 'flex: none;', 'opacity: 1;']) assert.ok(acts.includes(d), `the buttons in the line, showing throughout: ${d}`);
});
