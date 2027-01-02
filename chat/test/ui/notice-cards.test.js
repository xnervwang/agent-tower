// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages a conversation receives that the user did not type, drawn as what they are in every state, and the text
 * that goes anywhere left as it came. Agent Tower's notice, to a supervisor or to any conversation, is a card of Agent
 * Tower's: its mark, its title in the page's language and the time, one line of what changed, and once opened a line
 * for each conversation it tells of (that conversation's letter and colour, its title as a link, what happened) with
 * the lines under each indented, without the conversations' keys and without the words meant for the model; one that is
 * long opens to those lines alone first. A message from another conversation and a hand-off are that conversation's
 * message, its mark and name over its words. Each looks so as the page shows it sent, queued, held by the agent, in
 * Codex's own queue and delivered; the opening line of a notice, the [End …] line, "passed on by …" and "What it
 * wrote:" show in none of them. The conversations and their ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const CT = require('../../media/codex-timeline.js');
const NA = require('../../src/notices.js');
const ML = require('../../../src/message-line');
const table = require('../../../src/supervisors/table.js');
const relay = require('../../../src/supervisors/relay.js');
const exportPage = require('../../media/session-export.js');
const { Doc } = require('./home-dom');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const T = 1700000000000;

const K1 = '00000000-0000-4000-8000-0000000000c1';
const K2 = 'codex:00000000-0000-4000-8000-0000000000c2';
const K3 = 'opencode:ses_0FakeSessionC3';

/* A notice to a supervisor as Agent Tower writes one: two conversations, with the lines under each. */
const SUP = NA.withEnd(table.noticeText([
  { id: K1, what: 'done', title: 'Docs pass', status: { doing: 'writing the README', next: 'tests' } },
  { id: K2, what: 'waiting', title: 'Release notes' },
], {}, { [K2]: { state: 'idle', waitingOn: 'the user', asks: ['Ship it?'] } }));
/* One that tells of more, with the words for a row that waits on the build. */
const LONG = NA.withEnd(table.noticeText([
  { id: K1, what: 'done', title: 'Docs pass', reply: ['Drafted the README.', 'Next the tests.'] },
  { id: K2, what: 'waiting', title: 'Release notes' },
  { id: K3, what: 'question', title: 'Plan review' },
  { id: '00000000-0000-4000-8000-0000000000c4', what: 'unwatched', title: 'Build', since: T - 1800000, now: T, told: 0,
    row: { num: 2, title: 'Wait for CI', waitingOn: 'build', note: 'the nightly run' } },
], {}, {
  [K2]: { state: 'idle', waitingOn: 'the user', asks: ['Ship it?', 'Which date?'] },
  [K3]: { state: 'running', doing: ['reading the plan', 'checking row 4'], held: [{ steward: K1, title: 'Docs pass', text: 'Is row 4 still needed?' }] },
}, { tools: true }));
/* Agent Tower's notice to any conversation: a `claude --bg` session it started finished. */
const AGENT = 'Agent Tower notice, not a message from the user: News of a `claude --bg` session this conversation started.\n'
  + '- "Index the logs" (0a1b2c3d) finished at 2026-12-20 02:31 UTC. Its result: 12 files indexed.\n'
  + '- (0a1b2c3e) was stopped at 2026-12-20 02:40 UTC\n'
  + '`claude logs <id>` shows a session\'s output, and `claude attach <id>` answers one that is waiting.\n'
  + NA.withEnd('').trim();
const FROM = ML.compose({ title: 'Release notes', sourceId: 'codex', sessionId: '00000000-0000-4000-8000-0000000000c2', text: 'The notes are ready.' });
const HANDOFF = NA.withEnd(relay.handoffText(K2, 'Release notes', 'Please ask the user about the date.'));
const OPENING = /not a message from the user|not from the user/i;
const MODEL_WORDS = [table.PEEK_SKILL.trim(), table.PEEK_TOOLS.trim(), 'For each of these: if a command can tell when the wait is over'];

const reduceAll = (events, engine = 'claude') => vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), T);
const running = (engine = 'claude') => reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: 'first', at: T, messageId: 'u0' }], engine);

/* ---------- the page ---------- */

function cut(name, required = true) {
  const m = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE);
  if (!m && required) throw new Error(`chat.js has no function ${name}`);
  return m ? m[0] : '';
}
function constLine(name) {
  const m = new RegExp(`\\n  (?:const|let) ${name} = [^\\n]*\\n`).exec(PAGE);
  return m ? m[0] : '';
}
/* The page's queue, its asides and its Codex queue, on a stand-in DOM in language `lang`. */
function page({ agent = 'Claude Code', lang = 'en' } = {}) {
  const doc = new Doc();
  const posted = [];
  const asked = [];
  const marked = [];
  const body = `
    const log = document.createElement('div');
    const queuedEl = document.createElement('div');
    const statusEl = document.createElement('div');
    log.append(queuedEl, statusEl);
    const caps = { queue: LOOK === 'codex' };
    let agentQueueNow = null;
    let queuedNow = [];
    const stamp = (at) => 'at ' + at;
    function stampIn(target, item) { target.textContent = stamp(item.at); }
    const sentPastes = new WeakMap();
    const imageCache = new Map();
    function askImage(src) { asked.push(src); }
    function drawAttImage() {}
    function openImage() {}
    function openQueueMenu() {}
    function keepQueuedLast() {}
    function sendWaitLine() { return document.createElement('div'); }
    const SENT_PICTURES_KEPT = 4;
    const SENT_PICTURES_FOR = 40;
    const sentPictures = [];
    const sentPicturesOf = new Map();
    let entriesDrawn = 0;
    const titleBy = new Map();
    const supKeys = new Set();
    const supervises = (s) => !!s && supKeys.has(s.sourceId + ':' + String(s.sessionId || '').toLowerCase());
    function markSender(node, s) { marked.push(s); node.dataset.peerSlot = String(marked.length - 1); }
    const relayLang = () => LANG;
    const supLang = () => (LANG === 'en' ? 'en' : 'zh');
    const $ = (id) => (id === 'towerMark' ? { content: { cloneNode: () => document.createElement('svg') } } : null);
    const O = { asideLine: (it) => it.label };
    const T = { QUEUE_WORDS: QW };
    ${constLine('LANG_TAGS')}${constLine('senderTitle')}
    ${constLine('noticesKept')}${constLine('HELD_BUSY')}${constLine('heldBusy')}${constLine('heldSendable')}${constLine('queuedDrawing')}${constLine('queuedCardsKept')}
    ${cut('el')}${cut('icon')}${cut('put')}${cut('metaRow')}${cut('keepSentPictures', false)}${cut('attachmentEl', false)}${cut('numberPictures', false)}${cut('queuedCardEl', false)}
    ${cut('codexQueuedThumbs', false)}${cut('createAside')}${cut('fillAside')}${cut('asideWords')}${cut('paintTowerNotice')}
    ${cut('towerCard', false)}${cut('noticeBody', false)}${cut('noticeRowEl', false)}${cut('queuedNotice', false)}
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const hook = () => null;
    ${constLine('CX_QUEUED_PICTURES')}${cut('queueGlyph')}${cut('queueDrag')}${cut('cxQueuedRow')}
    /* The queue's folds (queuedFold, showQueue), with stand-ins for what measures them and for their buttons. */
    const queuedOpen = new Set();
    const queuedFolds = { next: [], shown: [] };
    const foldOf = new Map();
    const foldWatch = { observe() {}, unobserve() {} };
    function paintFolds() {}
    function foldButton(entry, cls, text) { const b = el('button', cls, text); b.hidden = true; return b; }
    ${constLine('queuedShown')}${cut('queuedRowKey')}${constLine('saidBelow')}${cut('showQueue')}${cut('queuedFold')}
    ${cut('heldRows')}${cut('heldButtons')}${cut('queuedBox')}${cut('paintQueued')}${cut('nameQueueHandles')}${cut('placeSendAll')}${cut('sendAllGlyph')}${cut('paintAgentQueue')}
    function aside(item) { const entry = { item }; createAside(entry); fillAside(entry, item); return entry; }
    return { paintQueued, paintAgentQueue, aside, queuedEl, log, supKeys, titleBy };`;
  const QW = require('../../media/codex-turn.js').QUEUE_WORDS;
  const make = new Function('document', 'P', 'C', 'api', 'AGENT', 'LANG', 'QW', 'asked', 'marked', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n` + body);
  return { ...make(doc, P, C, { postMessage: (m) => posted.push(m) }, agent, lang, QW, asked, marked), doc, posted, asked, marked };
}
const rowsOf = (p) => p.queuedEl.children.filter((r) => r.classList.contains('queued-msg'));
const textOf = (node) => node.textContent;
const noModelWords = (text, what) => {
  for (const w of MODEL_WORDS) assert.ok(!text.includes(w), `${what} leaves out the words meant for the model: ${w.slice(0, 40)}`);
  assert.ok(!text.includes('[End of this Agent Tower notice'), `${what} leaves out the [End …] line`);
  assert.ok(!OPENING.test(text), `${what} leaves out the notice's opening words`);
  for (const k of [K1, K2, K3, 'ses_0FakeSessionC3', '00000000-0000-4000-8000-0000000000c2']) assert.ok(!text.includes(k), `${what} shows no conversation key (${k})`);
};

/* ---------- Agent Tower's notice, queued and held ---------- */

test("a notice to a supervisor queued while a turn runs is Agent Tower's card, still marked Queued, its words as they came kept to match", () => {
  let s = running();
  s = vm.reduce(s, { type: 'ui.queued', text: SUP }, T + 1);
  const q = vm.head(s).queued[0];
  assert.equal(q.sent, SUP, 'the copy keeps the words as sent, to match the message the agent gives back');
  assert.ok(q.notice && q.notice.label === 'Supervisor notice from Agent Tower', 'the copy says it is Agent Tower\'s notice');
  const p = page();
  p.paintQueued({ status: 'running', heldActions: null, held: [], queued: [q] });
  const [row] = rowsOf(p);
  assert.ok(row, 'one queued row');
  const card = row.querySelector('details.tower-notice');
  assert.ok(card, "drawn as Agent Tower's notice, not as your message");
  assert.ok(!row.classList.contains('user'), 'no bubble of yours');
  assert.equal(card.querySelector('.tn-name').textContent, 'Agent Tower notice');
  assert.equal(row.querySelector('.queued-state').textContent, 'Queued');
  assert.equal(card.querySelector('.tn-words').textContent, '"Docs pass" finished its turn · "Release notes" is waiting for the user');
  noModelWords(textOf(row), 'the queued notice');
  s = vm.reduce(s, { type: 'userMessage', text: SUP, at: T + 2 }, T + 2);
  assert.deepEqual(vm.head(s).queued, [], 'the message the agent gives back takes the copy\'s place');
  assert.equal(s.items.filter((it) => it.kind === 'aside').length, 1);
});

test('a notice the agent holds for a turn is the same card, its words as sent kept for the agent', () => {
  let s = running();
  s = vm.reduce(s, { type: 'userMessage', messageId: 'm1', text: SUP, held: true, at: T + 1 }, T + 1);
  assert.equal(s.held[0].full, NA.splitEnd(SUP)[0], 'the words the agent holds are kept as they are');
  const h = vm.head(s);
  assert.ok(h.held[0].notice, 'the held row says it is a notice');
  const p = page();
  p.paintQueued({ status: 'running', heldActions: { ids: ['m1'], sendNow: true }, held: h.held, queued: [] });
  const [row] = rowsOf(p);
  assert.ok(row.querySelector('details.tower-notice'), "drawn as Agent Tower's notice");
  assert.equal(row.dataset.queued, 'm1');
  assert.ok(row.querySelector('.queued-actions'), 'with its buttons, Remove from queue and Send now');
  noModelWords(textOf(row), 'the held notice');
});

test("a notice in Codex's own queue is a line of the list over the message box, Agent Tower's, with the queue's buttons", () => {
  let s = running('codex');
  s = vm.reduce(s, { type: 'queue', items: [{ id: 'cq1', text: SUP }, { id: 'cq2', text: FROM }, { id: 'cq3', text: HANDOFF }] }, T + 1);
  const items = vm.head(s).agentQueue.items;
  assert.ok(items[0].notice, 'the notice');
  assert.deepEqual([items[1].sender && items[1].sender.title, items[1].text], ['Release notes', 'The notes are ready.']);
  assert.deepEqual([items[2].sender && items[2].sender.handoff, items[2].text], [true, 'Please ask the user about the date.']);
  const p = page({ agent: 'Codex' });
  p.paintAgentQueue(vm.head(s).agentQueue);
  const rows = rowsOf(p);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.classList.contains('cx-queued')), 'each a line, as Codex\'s own page lists its queue');
  assert.ok(rows[0].classList.contains('queued-notice'));
  assert.equal(rows[0].querySelector('.cx-queued-from').textContent, P.noticeTitle('en'), 'named as Agent Tower\'s notice');
  assert.equal(rows[0].dataset.queue, 'cq1');
  assert.ok(rows[0].querySelector('.queued-actions'), 'Delete, Edit, Steer and … as on any queued message');
  for (const r of rows.slice(1)) {
    assert.ok(r.classList.contains('peer'), "another conversation's message, in its colour");
    assert.equal(r.querySelector('.cx-queued-from').textContent, 'Release notes');
    assert.equal(r.querySelector('.peer-mark').textContent, 'R');
  }
  for (const r of rows) noModelWords(textOf(r), 'a row of Codex\'s queue');
  assert.ok(!textOf(rows[2]).includes('passed on by') && !textOf(rows[2]).includes('What it wrote:'));
});

/* ---------- Agent Tower's notice, delivered ---------- */

test("a delivered notice opens to a line for each conversation: its letter in its colour, its title as a link, what happened, the lines under it indented", () => {
  const s = reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: SUP, at: T }]);
  const item = s.items.find((it) => it.kind === 'aside');
  const p = page();
  const entry = p.aside(item);
  assert.ok(entry.el.classList.contains('tower-notice'));
  const rows = entry.el.querySelectorAll('.tn-row');
  assert.equal(rows.length, 2, 'one line for each conversation');
  assert.deepEqual(rows.map((r) => r.querySelector('.peer-mark').textContent), ['D', 'R']);
  const names = rows.map((r) => r.querySelector('a.peer-name'));
  assert.deepEqual(names.map((n) => n.textContent), ['Docs pass', 'Release notes']);
  assert.deepEqual(names.map((n) => [n.dataset.source, n.dataset.session]),
    [['claude-code', K1], ['codex', '00000000-0000-4000-8000-0000000000c2']], 'a click opens that conversation, as a sender\'s name does');
  assert.ok(names.every((n) => n.getAttribute('href') === '#'));
  assert.deepEqual(p.marked.map((m) => m.sessionId), [K1, '00000000-0000-4000-8000-0000000000c2'], 'each takes its colour as a sender does');
  assert.deepEqual(rows.map((r) => r.querySelector('.tn-status').textContent), ['finished its turn', 'is waiting for the user']);
  assert.deepEqual(rows[1].querySelectorAll('.tn-sub').map((x) => x.textContent), ['Now: idle', 'Waiting on the user', 'Question for the user: Ship it?']);
  assert.deepEqual(rows[0].querySelectorAll('.tn-sub').map((x) => x.textContent), ['Its plan says: doing: writing the README; next: tests']);
  noModelWords(textOf(entry.el), 'the opened notice');
  assert.match(CSS, /\.tn-sub \{[^}]*padding-left:/, 'the lines under a conversation are indented');
});

test("the notice's title is in the page's language, as the words around a sender are", () => {
  assert.equal(P.noticeTitle('en'), 'Agent Tower notice');
  assert.equal(P.noticeTitle('zh'), 'Agent Tower 通知');
  assert.equal(P.noticeTitle('zh-tw'), 'Agent Tower 通知');
  const s = reduceAll([{ type: 'userMessage', text: SUP, at: T }]);
  const entry = page({ lang: 'zh' }).aside(s.items.find((it) => it.kind === 'aside'));
  assert.equal(entry.el.querySelector('.tn-name').textContent, 'Agent Tower 通知');
  assert.equal(P.runWords(3, 'zh'), '3 条更新');
  assert.equal(P.runWords(1, 'zh-tw'), '1 則更新');
  assert.equal(P.runWords(4), '4 updates');
});

test('a long notice opens to the line of each conversation alone, and Show all opens the rest', () => {
  const s = reduceAll([{ type: 'userMessage', text: LONG, at: T }]);
  const p = page();
  const entry = p.aside(s.items.find((it) => it.kind === 'aside'));
  const rows = () => entry.el.querySelectorAll('.tn-row');
  assert.equal(rows().length, 4);
  assert.equal(entry.el.querySelectorAll('.tn-sub').length, 0, 'folded: no line under any conversation');
  const more = entry.el.querySelector('.tn-all');
  assert.ok(more, 'a button opens the whole notice');
  assert.equal(more.textContent, 'Show all');
  more.click();
  assert.ok(entry.el.querySelectorAll('.tn-sub').length >= 6, 'opened: the lines under each');
  assert.equal(entry.el.querySelector('.tn-all').textContent, 'Show less');
  noModelWords(textOf(entry.el), 'the long notice');
  const short = page().aside(reduceAll([{ type: 'userMessage', text: SUP, at: T }]).items.find((it) => it.kind === 'aside'));
  assert.equal(short.el.querySelector('.tn-all'), null, 'a short one shows all of it at once');
});

test("Agent Tower's notice to any conversation is the same card, opened without its opening line, a session's title showing it on the agent map", () => {
  const s = reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: AGENT, at: T, synthetic: true }]);
  const item = s.items.find((it) => it.kind === 'aside');
  assert.equal(item.label, 'Agent Tower notice');
  assert.ok(P.TOWER_CARD.test(item.label) && P.TOWER_CARD.test('Supervisor notice from Agent Tower'));
  assert.equal(CT.asideFold(item), null, "Codex's page draws it as the card too, not folded to a line");
  const entry = page().aside(item);
  assert.ok(entry.el.classList.contains('tower-notice') && !entry.el.classList.contains('sys-line'));
  const rows = entry.el.querySelectorAll('.tn-row');
  assert.equal(rows.length, 2);
  const name = rows[0].querySelector('a.peer-name');
  assert.deepEqual([name.textContent, name.dataset.kind, name.dataset.job], ['Index the logs', 'job', '0a1b2c3d']);
  /* The time Agent Tower wrote in UTC for the model, in the reader's own time as the rest of the page: this one is of
     another year than today's. */
  const ended = new Date(Date.UTC(2026, 11, 20, 2, 31)), two = (n) => String(n).padStart(2, '0');
  const mine = `${ended.getFullYear() === new Date().getFullYear() ? '' : `${ended.getFullYear()}/`}${two(ended.getMonth() + 1)}/${two(ended.getDate())} `
    + `${two(ended.getHours())}:${two(ended.getMinutes())}`;
  assert.equal(rows[0].querySelector('.tn-status').textContent, `finished at ${mine}. Its result: 12 files indexed`);
  assert.ok(!textOf(entry.el).includes('UTC'), 'no time on the card is in UTC');
  assert.ok(!textOf(entry.el).includes('Agent Tower notice, not a message'));
  assert.ok(textOf(entry.el).includes('News of a `claude --bg` session this conversation started.'), 'its other words stay');
});

test("the one line of a notice of work that stopped starts with what happened, so a narrow log that cuts the line at its end still shows it", async () => {
  const claude = require('../../../src/engines/claude/notices.js');
  const codex = require('../../../src/engines/codex/background.js');
  const opencode = require('../../src/host/detached-ends.js');
  const processStop = require('../../../src/supervisors/process-stop.js');
  const cmd = (pid) => ({ type: 'detached', pid, command: `sleep ${pid}`, startedAt: T - 60000, goneAt: T, endedAt: T });
  const work = [{ id: 'b1', type: 'shell', description: 'Watch the build', command: 'npm run watch' }];
  const sent = [];
  await processStop.tellAbout('button', { key: 'claude-code:00000000-0000-4000-8000-0000000000c9', proc: { pid: 4100 }, windows: [], work,
    send: (k, t) => { sent.push(t); return { outcome: 'submitted' }; } });
  /* A notice of detached commands that ended names them right after what happened, as the one line of the Claude Code
     panel's background command that ended names the command. */
  const GONE = 'No longer running: sleep 101';
  const BOTH = 'No longer running: sleep 101, sleep 102';
  const STOPPED = 'Stopped: another process that was also running this conversation.';
  const cases = [
    ['claude', claude.noticeText([cmd(101)]), GONE], ['claude', claude.noticeText([cmd(101), cmd(102)]), BOTH],
    ['claude', claude.noticeText([{ type: 'stopped', pid: 4100, window: 'deploy', goneAt: T, work }]), STOPPED],
    ['codex', codex.noticeText([cmd(101)]), GONE], ['codex', codex.noticeText([cmd(101), cmd(102)]), BOTH],
    ['opencode', opencode.noticeText([cmd(101)]), GONE], ['opencode', opencode.noticeText([cmd(101), cmd(102)]), BOTH],
    ['claude', sent[0] || '', STOPPED],
  ];
  for (const [engine, text, line] of cases) {
    const s = reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text, at: T, synthetic: true }], engine);
    const item = s.items.find((it) => it.kind === 'aside');
    assert.equal(item && item.label, 'Agent Tower notice', `${engine}: ${text.slice(0, 80)}`);
    const words = page({ agent: engine === 'codex' ? 'Codex' : engine === 'opencode' ? 'OpenCode' : 'Claude Code' }).aside(item).el.querySelector('.tn-words');
    assert.equal(words && words.textContent, line, `${engine}: the card's one line starts with what happened`);
  }
});

/* ---------- messages and hand-offs ---------- */

test("a message from another conversation and a hand-off are that conversation's message queued and held, without their first line", () => {
  let s = running();
  s = vm.reduce(s, { type: 'ui.queued', text: FROM }, T + 1);
  s = vm.reduce(s, { type: 'ui.queued', text: HANDOFF }, T + 2);
  const [qm, qh] = vm.head(s).queued;
  assert.equal(qh.sent, HANDOFF, 'the copy keeps the words as sent');
  assert.deepEqual([qh.text, qh.sender && qh.sender.handoff, qh.sender && qh.sender.sessionId], ['Please ask the user about the date.', true, '00000000-0000-4000-8000-0000000000c2']);
  let held = running();
  held = vm.reduce(held, { type: 'userMessage', messageId: 'm2', text: HANDOFF, held: true, at: T + 3 }, T + 3);
  held = vm.reduce(held, { type: 'userMessage', messageId: 'm3', text: FROM, held: true, at: T + 4 }, T + 4);
  assert.equal(held.held[0].full, NA.splitEnd(HANDOFF)[0], 'the hand-off as the agent holds it');
  assert.equal(held.held[0].typed, false, 'not words the user typed: it offers no Edit, and a withdrawal does not put it in the message box');
  const p = page({ lang: 'zh' });
  p.paintQueued({ status: 'running', heldActions: null, held: vm.head(held).held, queued: [qm, qh] });
  const rows = rowsOf(p);
  assert.equal(rows.length, 4);
  for (const r of rows) {
    assert.ok(r.classList.contains('peer'), "drawn as that conversation's message");
    const name = r.querySelector('a.peer-name');
    assert.deepEqual([name && name.textContent, name && name.dataset.session], ['Release notes', '00000000-0000-4000-8000-0000000000c2'], 'its name opens it');
    assert.equal(r.querySelector('.queued-state').textContent, 'Queued');
    const t = textOf(r);
    assert.ok(!OPENING.test(t) && !t.includes('passed on by') && !t.includes('What it wrote:') && !t.includes('Message from "'), `no first line: ${t.slice(0, 60)}`);
  }
  assert.deepEqual(rows.map((r) => r.querySelector('.peer-tag').textContent), ['转交', '', '', '转交'], 'a hand-off says it is one, as delivered');
});

test("a notice, a message and a hand-off the page shows as it sends them are drawn as they are delivered, and match the message that comes back", () => {
  for (const [text, kind] of [[SUP, 'aside'], [AGENT, 'aside'], [FROM, 'user'], [HANDOFF, 'user']]) {
    let s = reduceAll([]);
    s = vm.reduce(s, { type: 'ui.sending', text }, T);
    const shown = s.items.filter((it) => !it.hidden);
    assert.equal(shown.length, 1);
    assert.equal(shown[0].kind, kind, `${text.slice(0, 30)} shows as it is`);
    if (kind === 'user') assert.ok(shown[0].sender && !OPENING.test(shown[0].text) && !shown[0].text.includes('What it wrote:'));
    else assert.ok(shown[0].system === true && P.TOWER_CARD.test(shown[0].label));
    assert.equal(s.sending[0].text, text, 'the words as sent are what the message that comes back is matched by');
    s = vm.reduce(s, { type: 'userMessage', text, at: T + 1, ...(text === AGENT ? { synthetic: true } : {}) }, T + 1);
    assert.deepEqual(s.sending, [], 'it comes back in that row\'s place');
    const left = s.items.filter((it) => !it.hidden && it.kind !== 'notice');
    assert.ok(!left.some((it) => it.sending), 'the row shown as it was sent gives way');
    assert.ok(!left.some((it) => it.kind === 'user' && OPENING.test(it.text)), 'no bubble of the words as they came');
    /* One for each; a notice that tells of a session's result has that session's message before its card. */
    assert.equal(left.length, text === AGENT ? 2 : 1, `the rows of ${text.slice(0, 30)}`);
  }
});

/* ---------- what goes anywhere is the text as it came ---------- */

test('what the page sends, holds, copies and exports of these messages is the text as it came', () => {
  let s = running();
  for (const text of [SUP, AGENT, FROM, HANDOFF]) s = vm.reduce(s, { type: 'ui.queued', text }, T + 1);
  assert.deepEqual(vm.head(s).queued.map((q) => q.sent || q.text), [SUP, AGENT, FROM, HANDOFF], 'each copy keeps the words as sent');
  const delivered = reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'userMessage', text: SUP, at: T }, { type: 'userMessage', text: FROM, at: T + 1 }]);
  const md = exportPage.exportMarkdown(delivered.items, { title: 'x' });
  assert.ok(md.includes('_Supervisor notice from Agent Tower_') && md.includes('"Docs pass" ('), 'the export writes the notice as before');
  assert.ok(md.includes('_Message from Release notes_') && md.includes('The notes are ready.'));
  const notice = delivered.items.find((it) => it.kind === 'aside');
  assert.ok(notice.raw.startsWith('Supervisor notice from Agent Tower, not a message from the user.'));
});
