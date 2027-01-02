// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The queue at the end of the log keeps its rows while what they show stays the same (media/chat.js paintQueued,
 * showQueue): while the agent streams, the extension posts a head about every 16 ms (src/ui/chat-panel.js FLUSH_MS),
 * and a row drawn anew with each of them would take the button under a press away before its release, so that no
 * click comes of it. Each row is drawn again only when what it shows changes, and the rows around it stay as they
 * were, with their buttons, whether they are open, and the watch on their size.
 *
 * A press here is the browser's: a click comes of it only when the element under the pointer at its release is the
 * one it went down on. The page's parts run on the stand-in DOM (home-dom.js), as in queued-attachments.test.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const { Doc } = require('./home-dom');
const chatText = require('./page-text');

const PAGE = chatText.script();
const T = 1700000000000;
/* A head every FLUSH_MS (16 ms) while a press is held about 100 ms. */
const HEADS_PER_PRESS = 6;

function cut(name, required = true) {
  const m = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE);
  if (!m && required) throw new Error(`chat.js has no function ${name}`);
  return m ? m[0] : '';
}
function constLine(name) {
  const m = new RegExp(`\\n  (?:const|let) ${name} = [^\\n]*\\n`).exec(PAGE);
  return m ? m[0] : '';
}
/* A const of chat.js written over several lines, to its closing `});`. */
function constBlock(name) {
  const at = PAGE.indexOf(`\n  const ${name} = `);
  if (at < 0) throw new Error(`chat.js has no const ${name}`);
  return PAGE.slice(at, PAGE.indexOf('\n  });\n', at) + 6);
}

/* The queue's parts on a Claude Code or an OpenCode page, with stand-ins for what lays the page out: the watch on the
   folds' size records what it is given, and a fold shows Show more until it is opened. With `wait`, the line over
   held messages that wait (sendWaitLine) is the page's own, with what the page does as the agent answers its button
   (sendWaitAnswered, where the page has it). */
function queuePage({ agent = 'Claude Code', wait = false } = {}) {
  const doc = new Doc();
  const posted = [];
  const watched = { observe: [], unobserve: [] };
  const folded = [];
  const body = `
    const log = document.createElement('div');
    const queuedEl = document.createElement('div');
    const statusEl = document.createElement('div');
    log.append(statusEl, queuedEl);
    document.body.append(log);
    const caps = { queue: false };
    let agentQueueNow = null;
    const stamp = (at) => 'at ' + at;
    const sentPastes = new WeakMap();
    const imageCache = new Map();
    function askImage() {}
    function drawAttImage() {}
    function openImage() {}
    function keepQueuedLast() {}
    ${wait ? `${constBlock('SEND_WAIT')}${cut('sendWaitAnswered', false)}${cut('sendWaitLine')}` : "function sendWaitLine() { const d = document.createElement('div'); d.className = 'send-wait'; return d; }"}
    const SENT_PICTURES_KEPT = 4;
    const SENT_PICTURES_FOR = 40;
    const sentPictures = [];
    const sentPicturesOf = new Map();
    let entriesDrawn = 0;
    ${constLine('HELD_BUSY')}${constLine('heldBusy')}${constLine('heldSendable')}${constLine('queuedDrawing')}${constLine('queuedCardsKept')}
    ${cut('el')}${cut('icon')}${cut('metaRow')}${cut('keepSentPictures')}${cut('attachmentEl')}${cut('numberPictures')}${cut('queuedCardEl', false)}
    const queuedOpen = new Set();
    const queuedFolds = { next: [], shown: [] };
    const foldOf = new Map();
    const foldWatch = { observe: (b) => watched.observe.push(b), unobserve: (b) => watched.unobserve.push(b) };
    const thoughtCaret = () => document.createElement('span');
    function paintFold(entry) { entry.more.hidden = !!entry.unfolded; entry.less.hidden = !entry.unfolded; }
    function paintFolds(entries) { folded.push(entries); for (const e of entries) paintFold(e); }
    ${constLine('queuedShown')}${cut('queuedRowKey', false)}
    ${cut('foldButton')}${constLine('saidBelow')}${cut('showQueue')}${cut('queuedFold')}
    const SVG_NS = 'http://www.w3.org/2000/svg';
    ${cut('heldRows')}${cut('sendAllGlyph')}${cut('heldButtons', false)}${cut('queuedBox')}${cut('paintQueued')}
    return { paintQueued, queuedEl, queuedOpen, answered: typeof sendWaitAnswered === 'function' ? sendWaitAnswered : null };`;
  const page = new Function('document', 'P', 'C', 'api', 'AGENT', 'watched', 'folded', body)(doc, P, C, { postMessage: (m) => posted.push(m) }, agent, watched, folded);
  return { ...page, doc, posted, watched, folded };
}
const LONG = Array.from({ length: 20 }, (_, i) => `Line ${i + 1} of a queued message.`).join('\n');
const rowOf = (page, id) => page.queuedEl.children.find((r) => r.dataset.queued === id || r.dataset.queue === id) || null;
const actOf = (page, id, action) => { const r = rowOf(page, id); return r ? r.querySelectorAll('.queued-act').find((b) => b.dataset.action === action) || null : null; };
const moreOf = (page, id) => { const r = rowOf(page, id); return r ? r.querySelector('.fold-more') : null; };

/* A press on the element `find` gives, held while HEADS_PER_PRESS heads come; it clicks only when `find` gives the
   same element, still on the page, at its release. Whether it clicked. */
function press(page, find, head) {
  const down = find();
  assert.ok(down, 'the button is there to press');
  for (let i = 0; i < HEADS_PER_PRESS; i++) page.paintQueued(head());
  const up = find();
  if (!down.isConnected || up !== down) return false;
  down.click();
  return true;
}

/* The messages Claude holds for the turn running, by their ids (u1, a long one, and u2 by default), each of which it
   can take back, the last of them sent now. */
const held = (ids = ['u1', 'u2']) => ({
  status: 'running', queued: [], heldActions: { ids, sendNow: true },
  held: ids.map((id) => ({ messageId: id, text: id === 'u1' ? LONG : `Message ${id}.`, typed: true, at: T + Number(id.slice(1)) })),
});

test('while heads come every 16 ms with the same queue, a press held 100 ms on Show more, Send now or Remove from queue clicks it', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const page = queuePage({ agent });
    page.paintQueued(held());
    assert.ok(press(page, () => moreOf(page, 'u1'), held), `${agent}: Show more is the same button from its press to its release`);
    assert.ok(page.queuedOpen.has('u1'), `${agent}: Show more opened the message`);
    assert.equal(moreOf(page, 'u1').hidden, true, `${agent}: the message stays open as the heads go on`);
    assert.ok(press(page, () => actOf(page, 'u1', 'remove'), held), `${agent}: Remove from queue is the same button from its press to its release`);
    assert.ok(press(page, () => actOf(page, 'u2', 'sendAll'), held), `${agent}: Send all now is the same button from its press to its release`);
    assert.deepEqual(page.posted.filter((m) => m.type === 'heldAction').map((m) => `${m.action}:${m.id}`), ['remove:u1', 'sendAll:u2']);
    assert.equal(rowOf(page, 'u1').dataset.busy, 'remove', `${agent}: the row pressed says what it does`);
  }
});

test('a message joining the queue, or leaving it, leaves the other rows as they were, open, watched and folded once', () => {
  const page = queuePage();
  page.paintQueued(held(['u1']));
  const row = rowOf(page, 'u1');
  moreOf(page, 'u1').click();
  assert.ok(page.queuedOpen.has('u1'));
  const body = row.querySelector('.bubble');
  assert.equal(page.watched.observe.filter((b) => b === body).length, 1);
  page.paintQueued(held(['u1', 'u2']));
  assert.strictEqual(rowOf(page, 'u1'), row, 'the row there before is the same element');
  assert.ok(page.queuedOpen.has('u1') && moreOf(page, 'u1').hidden, 'and still open');
  assert.equal(page.watched.observe.filter((b) => b === body).length, 1, 'its size is not watched a second time');
  assert.equal(page.watched.unobserve.filter((b) => b === body).length, 0, 'nor let go');
  const last = page.folded[page.folded.length - 1];
  assert.deepEqual(last.map((e) => e.key), ['u2'], 'only the new row is folded');
  assert.ok('saidBelow' in row.dataset, 'Queued is said once, under the last of them');
  assert.ok(!('saidBelow' in rowOf(page, 'u2').dataset));
  const second = rowOf(page, 'u2');
  page.paintQueued(held(['u2']));
  assert.equal(rowOf(page, 'u1'), null);
  assert.strictEqual(rowOf(page, 'u2'), second, 'the row left is the same element');
  assert.ok(page.watched.unobserve.includes(body), 'the row that went is no longer watched');
  assert.ok(!page.queuedOpen.has('u1'), 'nor kept open');
  assert.equal(page.queuedEl.children.length, 1);
});

test('a row whose buttons change keeps its box and has its buttons alone put anew, and Queued moves off a row once the one under it is busy', () => {
  const page = queuePage();
  page.paintQueued(held());
  const first = rowOf(page, 'u1');
  const second = rowOf(page, 'u2');
  const box = second.querySelector('.user-box');
  const remove = actOf(page, 'u2', 'remove');
  remove.click();
  assert.strictEqual(rowOf(page, 'u1'), first, 'the other row is the same element');
  assert.strictEqual(rowOf(page, 'u2'), second, 'the one pressed is the same row');
  assert.strictEqual(second.querySelector('.user-box'), box, 'with the same box');
  assert.equal(second.dataset.busy, 'remove');
  assert.equal(second.querySelector('.queued-state').textContent, 'Removing…', 'saying what it does');
  assert.equal(second.querySelectorAll('.queued-actions').length, 1, 'one group of buttons');
  assert.ok(!remove.isConnected, 'the buttons pressed are put anew');
  assert.ok(!('canChange' in second.dataset));
  assert.ok(!('saidBelow' in first.dataset), 'Queued shows on the row over a busy one');
  assert.ok(!('busy' in first.dataset), 'and that row is not busy');
  page.paintQueued({ ...held(), status: 'waiting' });
  assert.strictEqual(rowOf(page, 'u1'), first, 'a row whose buttons do not change with the status stays');
  page.paintQueued(held(['u1']));
  assert.strictEqual(rowOf(page, 'u1'), first, 'the row left alone is the same element');
  assert.ok(actOf(page, 'u1', 'send'), 'with Send now, now the last of them');
  assert.equal(first.querySelectorAll('.queued-actions').length, 1);
});

test('Send all now says Sending… on every message it sends, once, under the last of them, as the Claude Code panel does, and leaves the other buttons to the agent\'s answer', () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const page = queuePage({ agent });
    page.paintQueued(held(['u1', 'u2', 'u3']));
    const rows = ['u1', 'u2', 'u3'].map((id) => rowOf(page, id));
    assert.equal(actOf(page, 'u3', 'sendAll').getAttribute('aria-label'), 'Send all now', `${agent}: on the last of them`);
    assert.ok(!actOf(page, 'u1', 'sendAll') && !actOf(page, 'u2', 'sendAll'), `${agent}: and on no other`);
    assert.ok(!rows.some((r) => r.querySelector('.queued-act[data-action="send"]')), `${agent}: with no Send now of one alone where the agent sends them all`);
    actOf(page, 'u3', 'sendAll').click();
    assert.deepEqual(rows.map((r) => r.dataset.busy), ['sendAll', 'sendAll', 'sendAll'], `${agent}: every one it sends is busy`);
    assert.deepEqual(rows.map((r) => r.querySelector('.queued-state').textContent), ['Sending…', 'Sending…', 'Sending…']);
    assert.deepEqual(rows.map((r) => 'saidBelow' in r.dataset), [true, true, false], `${agent}: said once, under the last`);
    actOf(page, 'u1', 'remove').click();
    assert.deepEqual(page.posted.filter((m) => m.type === 'heldAction').map((m) => `${m.action}:${m.id}`), ['sendAll:u3'], `${agent}: Remove from queue waits for the agent's answer`);
  }
});

test('where the agent sends one held message alone, each has Send now, which says Sending… on that one alone, and the last has Send all now beside it', () => {
  const page = queuePage({ agent: 'OpenCode' });
  const alone = (ids) => ({ ...held(ids), heldActions: { ids, sendNow: true, sendOne: true } });
  page.paintQueued(alone(['u1', 'u2', 'u3']));
  const rows = ['u1', 'u2', 'u3'].map((id) => rowOf(page, id));
  assert.deepEqual(rows.map((r) => r.querySelectorAll('.queued-act').map((b) => b.dataset.action)),
    [['remove', 'edit', 'send'], ['remove', 'edit', 'send'], ['remove', 'edit', 'send', 'sendAll']]);
  assert.deepEqual([actOf(page, 'u2', 'send').getAttribute('aria-label'), actOf(page, 'u2', 'send').title],
    ['Send now', 'Send now, only this message. OpenCode may stop what it’s doing.']);
  assert.deepEqual([actOf(page, 'u3', 'sendAll').getAttribute('aria-label'), actOf(page, 'u3', 'sendAll').title],
    ['Send all now', 'Send all now, in the order queued. OpenCode may stop what it’s doing.']);
  assert.ok(actOf(page, 'u3', 'sendAll').querySelector('.send-all-mark'), 'its mark the two triangles');
  actOf(page, 'u2', 'send').click();
  assert.deepEqual(rows.map((r) => r.dataset.busy || ''), ['', 'send', ''], 'the one pressed alone');
  assert.deepEqual(rows.map((r) => r.querySelector('.queued-state').textContent), ['Queued', 'Sending…', 'Queued']);
  assert.deepEqual(page.posted.filter((m) => m.type === 'heldAction').map((m) => `${m.action}:${m.id}`), ['send:u2']);
  page.paintQueued(alone(['u1']));
  assert.deepEqual(rowOf(page, 'u1').querySelectorAll('.queued-act').map((b) => b.dataset.action), ['remove', 'edit', 'send'], 'one alone has no Send all now');
});

test('on a Claude Code page a message you typed has Edit between Remove from queue and the send button, as on Claude Code\'s panel; a supervisor\'s has none', () => {
  const page = queuePage({ agent: 'Claude Code' });
  page.paintQueued(held(['u1', 'u2', 'u3']));
  assert.deepEqual(['u1', 'u2', 'u3'].map((id) => rowOf(page, id).querySelectorAll('.queued-act').map((b) => b.dataset.action)),
    [['remove', 'edit'], ['remove', 'edit'], ['remove', 'edit', 'sendAll']], 'Claude Code sends them all at once: no Send now of one, Send all now on the last');
  assert.deepEqual([actOf(page, 'u2', 'edit').getAttribute('aria-label'), actOf(page, 'u2', 'edit').title], ['Edit', 'Edit']);
  actOf(page, 'u2', 'edit').click();
  assert.deepEqual(page.posted.filter((m) => m.type === 'heldAction').map((m) => `${m.action}:${m.id}`), ['edit:u2'], 'Edit acts on its own row');
  assert.deepEqual(['u1', 'u2', 'u3'].map((id) => rowOf(page, id).dataset.busy || ''), ['', 'edit', ''], 'only that row says Moving…');
  assert.equal(rowOf(page, 'u2').querySelector('.queued-state').textContent, 'Moving…');
  const one = held(['u1']);
  page.paintQueued(one);
  assert.deepEqual(rowOf(page, 'u1').querySelectorAll('.queued-act').map((b) => b.dataset.action), ['remove', 'edit', 'send'], 'one alone: Remove from queue, Edit and Send now, in the panel\'s order');
  const theirs = held(['u4']);
  theirs.held[0].typed = false;
  page.paintQueued(theirs);
  assert.deepEqual(rowOf(page, 'u4').querySelectorAll('.queued-act').map((b) => b.dataset.action), ['remove', 'send'], 'a message you did not type has no Edit');
});

/* paintAgentQueue on a page in `look`, as in codex-queue-dock.test.js. */
function codexQueue(look) {
  const doc = new Doc();
  const posted = [];
  const QUEUE_WORDS = { label: 'Queued', remove: 'Delete', edit: 'Edit message', steer: 'Steer', more: 'More', paused: 'Paused', resume: 'Resume' };
  const body = `
    const queuedEl = document.createElement('div');
    document.body.append(queuedEl);
    const T = { QUEUE_WORDS };
    const LOOK = ${JSON.stringify(look)};
    const stamp = (at) => 'at ' + at;
    const imageCache = new Map();
    function askImage() {}
    function drawAttImage() {}
    function openQueueMenu() {}
    const $ = () => null;
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const supKeys = new Set();
    const titleBy = new Map();
    const colorOf = () => '';
    const slotOf = () => 2;
    const supLang = () => 'en';
    const relayLang = () => 'en';
    function queuedBox() { throw new Error('a box of the log'); }
    ${constLine('supervises')}${constLine('senderTitle')}${constLine('CX_QUEUED_PICTURES')}
    ${constLine('queuedDrawing')}${constLine('queuedCardsKept')}
    function keepQueuedLast() {}
    const queuedOpen = new Set();
    const queuedFolds = { next: [], shown: [] };
    const foldOf = new Map();
    const foldWatch = { observe() {}, unobserve() {} };
    function paintFolds() {}
    function foldButton(entry, cls, text) { const b = el('button', cls, text); b.hidden = true; return b; }
    ${constLine('queuedShown')}${cut('queuedRowKey', false)}
    ${constLine('saidBelow')}${cut('showQueue')}${cut('queuedFold')}
    ${cut('el')}${cut('icon')}${cut('metaRow')}${cut('markSender')}${cut('codexQueuedThumbs')}${cut('queueGlyph')}${cut('queueDrag')}${cut('cxQueuedRow')}${cut('nameQueueHandles')}${cut('placeSendAll')}${cut('sendAllGlyph')}${cut('paintAgentQueue')}
    const hook = (name) => (name === 'codexQueuedThumbs' ? codexQueuedThumbs : null);
    return { paintAgentQueue, queuedEl };`;
  const page = new Function('document', 'P', 'api', 'QUEUE_WORDS', 'CXP', body)(doc, P, { postMessage: (m) => posted.push(m) }, QUEUE_WORDS, require('../../media/codex-chat.js'));
  return { ...page, posted };
}

test("a message joining Codex's queue leaves the rows already there as they were", () => {
  for (const look of ['codex', 'panel']) {
    const page = codexQueue(look);
    page.paintAgentQueue({ paused: false, items: [{ id: 'q1', text: 'Then the docs.', mine: true }] });
    const row = page.queuedEl.children.find((r) => r.dataset.queue === 'q1');
    const del = row.querySelectorAll('.queued-act').find((b) => b.dataset.action === 'remove');
    page.paintAgentQueue({ paused: false, items: [{ id: 'q1', text: 'Then the docs.', mine: true }, { id: 'q2', text: 'And the tests.', mine: true }] });
    assert.strictEqual(page.queuedEl.children.find((r) => r.dataset.queue === 'q1'), row, `${look}: the row there before is the same element`);
    assert.ok(del.isConnected, `${look}: with its buttons`);
    assert.deepEqual(page.queuedEl.children.map((r) => r.dataset.queue), ['q1', 'q2']);
    page.paintAgentQueue({ paused: true, items: [{ id: 'q1', text: 'Then the docs.', mine: true }, { id: 'q2', text: 'And the tests.', mine: true }] });
    assert.strictEqual(page.queuedEl.children.find((r) => r.dataset.queue === 'q1'), row, `${look}: the line saying the queue waits comes over it`);
    assert.ok(page.queuedEl.children[0].classList.contains('queue-paused'));
  }
});

test('Switch now and Open here anyway, turned off as they are pressed, can be pressed again once the agent answers without the wait changing', () => {
  const waits = [
    { w: { reason: 'stale', waitsFor: 'turn', canSwitch: true, where: '' }, sel: '.send-wait-switch', type: 'switchNow' },
    { w: { reason: 'elsewhere', where: 'a terminal', openHere: true }, sel: '.send-wait-open', type: 'openHereAnyway' },
  ];
  for (const { w, sel, type } of waits) {
    const page = queuePage({ wait: true });
    const h = () => ({ ...held(['u1']), sendWait: { ...w } });
    page.paintQueued(h());
    const b = page.queuedEl.querySelector(sel);
    assert.ok(b && !b.disabled, `${type}: the button is there to press`);
    b.click();
    assert.deepEqual(page.posted.filter((m) => m.type === type).length, 1);
    page.paintQueued(h());
    assert.equal(page.queuedEl.querySelector(sel).disabled, true, `${type}: until the agent answers, the button stays pressed`);
    /* The agent answers that it did not do it (chat-panel.js sendWaitSettled), and the wait stays as it was. */
    if (page.answered) page.answered();
    page.paintQueued(h());
    const again = page.queuedEl.querySelector(sel);
    assert.ok(again && again.disabled === false, `${type}: once the agent has answered, the button can be pressed again`);
    again.click();
    assert.equal(page.posted.filter((m) => m.type === type).length, 2, `${type}: and pressing it asks again`);
  }
});
