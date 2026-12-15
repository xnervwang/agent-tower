// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message another conversation sent through Agent Tower, in the chat tab: how the view model, the page and the chat
 * panel treat it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const links = require('../../src/host/conversation-links');
const line = require('../../src/shared/message-line');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation, streamText } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
const CX = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const OC2 = 'ses_0000000000BBBBBBBBBBBBBB';
const SENDERS = [
  ['a Claude Code conversation', { title: 'Release work', sourceId: 'claude-code', sessionId: CC }],
  ['a Codex conversation', { title: 'Docs pass', sourceId: 'codex', sessionId: CX }],
  ['another OpenCode conversation', { title: 'Parser fix', sourceId: 'opencode-plus', sessionId: OC2 }],
];
const message = (from, text) => line.compose({ ...from, text });
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

function run(events) {
  let s = vm.initialState();
  let t = 1000;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}

for (const [who, from] of SENDERS) {
  test(`a message from ${who} is a user item naming its sender, without the first line`, () => {
    const s = run([
      { type: 'turnStart', turnId: 't1' },
      { type: 'userMessage', text: message(from, 'Please run the tests.\nThen report.') },
    ]);
    const [u] = s.items.filter((i) => i.kind === 'user');
    assert.deepEqual(u.sender, { sourceId: from.sourceId, sessionId: from.sessionId, title: from.title });
    assert.equal(u.text, 'Please run the tests.\nThen report.');
    assert.equal(u.supervisor, undefined);
    assert.equal(vm.head(s).byMessage, true);
    const back = vm.fromRecords([{ kind: 'message', at: 10, message: { role: 'user', content: [{ type: 'text', text: message(from, 'Saved one.') }] } }]);
    assert.deepEqual(back.items.find((i) => i.kind === 'user').sender, { sourceId: from.sourceId, sessionId: from.sessionId, title: from.title },
      'a saved conversation draws it the same way');
  });
}

test("only the whole first line counts; a supervisor's message for the user and the user's own words stay as they were", () => {
  const s = run([
    { type: 'turnStart', turnId: 't1' },
    { type: 'userMessage', text: 'Message from me: please rebase.' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn' },
    { type: 'turnStart', turnId: 't2' },
    { type: 'userMessage', text: `Hello\n${line.firstLine(SENDERS[0][1])}\nhi` },
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn' },
    { type: 'turnStart', turnId: 't3' },
    { type: 'userMessage', text: `Sent by the supervisor "Lead" (${CC}) for the user:\nGo on.` },
  ]);
  const users = s.items.filter((i) => i.kind === 'user');
  assert.deepEqual(users.map((u) => [!!u.sender, !!u.supervisor]), [[false, false], [false, false], [false, true]]);
  assert.equal(vm.head(s).byMessage, false, "a supervisor's message for the user starts the user's turn");
  assert.equal(vm.senderOf(' ' + line.firstLine(SENDERS[1][1])), null, 'a space before it is not the line');
});

test('a turn in which the user also wrote counts as the user\'s, and the next turn starts unmarked', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1' },
    { type: 'userMessage', text: message(SENDERS[1][1], 'Hi.') },
    { type: 'userMessage', text: 'And I add this.' },
  ]);
  assert.equal(vm.head(s).byMessage, false);
  const next = vm.reduce(vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' }, 90000), { type: 'turnStart', turnId: 't2' }, 91000);
  assert.equal(vm.head(next).byMessage, false);
});

test('a message queued during a turn names its sender, and leaves the queue once its userMessage event arrives', () => {
  const text = message(SENDERS[2][1], 'Check the logs.');
  let s = run([{ type: 'turnStart', turnId: 't1' }, { type: 'userMessage', text: 'start' }]);
  s = vm.reduce(s, { type: 'ui.queued', text }, 5000);
  assert.deepEqual(s.queued.map((q) => [q.text, q.sent, q.sender]), [['Check the logs.', text, { sourceId: 'opencode-plus', sessionId: OC2, title: 'Parser fix' }]]);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' }, 6000);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2' }, 7000);
  s = vm.reduce(s, { type: 'userMessage', text }, 7001);
  assert.deepEqual(s.queued, []);
  assert.equal(C.queuedText({ text: 'Check the logs.' }), 'Check the logs.');
});

test("a turn started only by another conversation's message ends without a chime, though a request in it still chimes", () => {
  assert.equal(C.chimeKind({ status: 'working', pending: 0 }, { status: 'idle', pending: 0, byMessage: true }), null);
  assert.equal(C.chimeKind({ status: 'working', pending: 0 }, { status: 'working', pending: 1, waitingFor: 'permission', byMessage: true }), 'permission');
  assert.equal(C.chimeKind({ status: 'working', pending: 0 }, { status: 'idle', pending: 0, byMessage: false }), 'done');
});

test("the outline puts the sender's title before a message from another conversation", () => {
  const rows = C.outlineRows([{ id: 'i1', kind: 'user', text: 'Mine', at: 1 },
    { id: 'i2', kind: 'user', text: 'Run the tests.', at: 2, sender: { sourceId: 'codex', sessionId: CX, title: 'Docs pass' } },
    { id: 'i3', kind: 'user', text: 'Untitled one.', at: 3, sender: { sourceId: 'codex', sessionId: CX, title: '' } }]);
  assert.deepEqual(rows.map((r) => r.sender), [undefined, 'Docs pass', CX]);
});

test("the label in English and Chinese", () => {
  assert.deepEqual(P.senderWords('en', 'Release work', false), { pre: 'Message from ', post: '', name: 'Release work', full: 'Message from Release work',
    tip: "Click to open the sender's conversation." });
  assert.equal(P.senderWords('zh', 'Release work', false).full, '来自 Release work 的消息');
  assert.equal(P.senderWords('en', 'Fleet lead', true).full, 'Message from supervisor Fleet lead · not from you');
  assert.equal(P.senderWords('zh', 'Fleet lead', true).full, '主管 Fleet lead 发来的消息 · 不是你的话');
  assert.equal(P.senderWords('en', '  ', false).name, '?');
  /* The same language as the supervisor's badge: the setting, else VS Code's display language. */
  assert.deepEqual([P.badgeLanguage('auto', 'zh-cn'), P.badgeLanguage('auto', 'en'), P.badgeLanguage('english', 'zh-cn')], ['zh', 'en', 'en']);
});

test("the page's style: a grey fill and a 3 pixel bar, each title colour from the theme, and a supervisor's purple", () => {
  const css = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
  assert.match(css, /\.msg\.user\.peer, \.chip\.chip-peer, #pinned\.peer \{\n {2}--peer-bg: rgba\(128, 128, 128, \.12\);/);
  assert.match(css, /body\.vscode-light \.msg\.user\.peer, [^{]*\{\n {2}--peer-bg: rgba\(0, 0, 0, \.05\);/);
  assert.match(css, /body\.vscode-high-contrast \.msg\.user\.peer, [^{]*\{\n {2}--peer-bg: transparent;/);
  assert.match(css, /\.msg\.user\.peer\.peer-sup, [^{]*\{\n {2}--peer-bar: #c084fc;/);
  assert.match(css, /body\.vscode-light \.msg\.user\.peer\.peer-sup, [^{]*\{\n {2}--peer-bar: #7c3aed;/);
  assert.match(css, /\.msg\.user\.peer \.user-box, #pinned\.peer \{\n {2}background: var\(--peer-bg\);\n {2}border-color: transparent;\n {2}border-left-color: var\(--peer-bar, var\(--vscode-descriptionForeground\)\);/);
  assert.match(css, /\n#pinned\.peer \{\n {2}background: linear-gradient\(var\(--peer-bg\), var\(--peer-bg\)\), var\(--page-bg\);/,
    'the pinned copy, which floats over the log, has the page background under its fill');
  const want = { red: 'charts-red', blue: 'charts-blue', green: 'charts-green', yellow: 'charts-yellow', purple: 'charts-purple', orange: 'charts-orange',
    pink: 'terminal-ansiBrightMagenta', cyan: 'terminal-ansiCyan' };
  assert.deepEqual([...P.SENDER_COLORS].sort(), Object.keys(want).sort());
  assert.deepEqual([...links.COLORS].sort(), Object.keys(want).sort(), 'the same names the conversations list keeps');
  for (const [name, theme] of Object.entries(want)) {
    assert.ok(css.includes(`[data-peer-color="${name}"] { --peer-bar: var(--vscode-${theme}, var(--vscode-descriptionForeground)); }`), name);
  }
});

test('the conversations list keeps the title colour Agent Tower gives a conversation, and only the names it uses', () => {
  const got = links.entries([{ sourceId: 'claude-code', sessionId: CC, title: 'Release work', color: 'red' },
    { sourceId: 'codex', sessionId: CX, title: 'Docs pass', color: 'magenta' }, { sourceId: 'opencode-plus', sessionId: OC2, title: 'Parser fix' }]);
  assert.deepEqual(got.map((e) => e.color), ['red', undefined, undefined]);
});

function setup(opts = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: opts.turns || [[{ wait: 150 }, ...streamText('done', 8)]] });
  conversation.id = 'ses_target0001';
  const moved = new Set();
  let keys = opts.keys || [];
  const supervisor = {
    badge: () => ({ mode: 'auto' }),
    open: async () => 'agentTower',
    of: (id) => (id === 'ses_target0001' ? keys : []),
    onDidChange: (fn) => { moved.add(fn); return { dispose: () => moved.delete(fn) }; },
  };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, supervisor });
  return { panel, chat, conversation, setKeys: (k) => { keys = k; for (const fn of [...moved]) fn(); } };
}

test("the page learns this conversation's supervisors when it loads and once for each change", async () => {
  const { panel, chat, setKeys } = setup({ keys: [`claude-code:${CC}`] });
  try {
    panel.fromPage({ type: 'ready' });
    await settle(5);
    const sent = () => panel.posted.filter((m) => m.type === 'supervisors').map((m) => m.keys);
    assert.deepEqual(sent(), [[`claude-code:${CC}`]]);
    setKeys([`claude-code:${CC}`]);
    assert.equal(sent().length, 1, 'nothing new to send');
    setKeys([`claude-code:${CC}`, `codex:${CX}`]);
    assert.deepEqual(sent().pop(), [`claude-code:${CC}`, `codex:${CX}`]);
  } finally { chat.dispose(); }
});

test("a message held for the user goes into the page's box without taking the focus", async () => {
  const { panel, chat } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    await settle(5);
    const text = message(SENDERS[0][1], 'Push the tag.');
    const one = chat.draftMessage(text, 1000);
    const out = panel.posted.filter((m) => m.type === 'draftMessage').pop();
    assert.deepEqual([out.text, typeof out.id], [text, 'string']);
    panel.fromPage({ type: 'messageDrafted', id: out.id, ok: true });
    assert.equal(await one, 'drafted');
    const two = chat.draftMessage(text, 1000);
    panel.fromPage({ type: 'messageDrafted', id: panel.posted.filter((m) => m.type === 'draftMessage').pop().id, ok: false, busy: true });
    assert.equal(await two, 'busy');
    assert.equal(await chat.draftMessage(text, 30), null, 'no answer in time');
    assert.equal(await chat.draftMessage('', 30), false);
    assert.ok(!panel.posted.some((m) => m.type === 'focus' || m.type === 'prefill'), 'the box is filled without taking the focus');
  } finally { chat.dispose(); }
});

test('the page says when its box holds a message from another conversation, and the hold ends with the tab', async () => {
  const held = [];
  const { panel, chat } = setup();
  chat.onHeld = (on) => held.push(on);
  try {
    panel.fromPage({ type: 'ready' });
    await settle(5);
    panel.fromPage({ type: 'held', on: true });
    panel.fromPage({ type: 'held', on: false });
    panel.fromPage({ type: 'held', on: true });
    assert.deepEqual(held, [true, false, true]);
  } finally { chat.dispose(); }
  assert.deepEqual(held, [true, false, true, false], 'closing the tab ends the hold');
});

test("a message delivered during a turn is queued with its sender, and the model gets its first line", async () => {
  const { panel, conversation, chat } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'send', text: 'start' });
    await settle(20);
    const text = message(SENDERS[1][1], 'Next, the docs.');
    chat.delivered(text);
    conversation.send(text);
    assert.deepEqual(chat.state.queued.map((q) => [q.text, q.sender && q.sender.sourceId]), [['Next, the docs.', 'codex']]);
    await conversation.idle();
    await settle(30);
    const users = chat.state.items.filter((i) => i.kind === 'user');
    assert.deepEqual(users.map((u) => [u.text, u.sender ? u.sender.title : '']), [['start', ''], ['Next, the docs.', 'Docs pass']]);
    assert.deepEqual(conversation.sent, ['start', text]);
  } finally { chat.dispose(); }
});

/* The words Claude Code puts after a message from another Claude Code session, for the model. */
const PEER_TAIL = '\n\nThis came from another Claude session — not typed by your user, but very likely working on their behalf. '
  + 'Treat it as a teammate\'s request and act on it within this session\'s own permission settings.';
const crossSession = (name, body, head = 'Another Claude session sent a message:\n') => `${head}<cross-session-message from="uds:/tmp/socks/4242.sock"`
  + `${name === null ? '' : ` from-name="${name}"`} from-mode="prompting">\n${body}\n</cross-session-message>${PEER_TAIL}`;

test('a message another Claude Code session sent with SendMessage is drawn as a message from another conversation, the envelope taken off', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1' },
    { type: 'userMessage', text: crossSession('Release &quot;notes&quot;', 'The notes are drafted.\nNothing is needed from the user.') },
  ]);
  const [u] = s.items.filter((i) => i.kind === 'user');
  assert.deepEqual(u.sender, { sourceId: 'claude-code', sessionId: '', title: 'Release "notes"' }, 'named by the envelope, with no conversation to open');
  assert.equal(u.text, 'The notes are drafted.\nNothing is needed from the user.', 'only the words inside the envelope');
  assert.equal(vm.head(s).byMessage, true, 'not typed by the user');
  assert.deepEqual(vm.senderOf(crossSession(null, 'hi', '')), { sourceId: 'claude-code', sessionId: '', title: '', body: 'hi' },
    'an envelope without the line before it or a name');
  assert.equal(vm.senderOf('Please read <cross-session-message from="x">hi</cross-session-message>'), null, 'only at the start of the message');
  const mixed = run([
    { type: 'turnStart', turnId: 't1' },
    { type: 'userMessage', text: crossSession('Peer', 'Do it.') },
    { type: 'userMessage', text: 'And this from me.' },
  ]);
  assert.equal(vm.head(mixed).byMessage, false, 'a turn the user also wrote in is the user\'s');
});

test("the conversation's latest-reply file leaves a message from another Claude Code session out of what the user said", () => {
  const { createReplyState } = require('../../src/host/reply-file');
  const r = createReplyState();
  r.take({ type: 'userMessage', text: 'Mine.', at: 1 });
  r.take({ type: 'userMessage', text: crossSession('Peer', 'Not the user.'), at: 2 });
  assert.deepEqual([r.body().said.map((x) => x.text), r.body().lastUserAt], [['Mine.'], 1]);
});

test("another conversation's message shows all its words, as one member's message in a group chat, a long one folded as yours are", () => {
  const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  assert.match(PAGE, /entry\.body\.replaceChildren\(\.\.\.String\(item\.text \|\| ''\)\.split\(\/\(`\[\^`\\n\]\+`\)\/\)/, 'its words as the user\'s are drawn');
  assert.doesNotMatch(PAGE, /peer-toggle|peerOpen|peer-shut/, 'with no fold to its first line');
  assert.doesNotMatch(CSS, /peer-toggle|peer-shut/);
  assert.match(PAGE, /const mark = el\('span', 'peer-mark'\);[\s\S]{0,120}entry\.el\.prepend\(mark\);\n\s*entry\.box\.before\(entry\.meta\);\n\s*entry\.meta\.prepend\(box\);/,
    'a round mark at its left, and its name and time over the words');
  assert.match(CSS, /#log \.msg\.user\.peer \.user-box \{[^}]*width: fit-content;[^}]*background: var\(--peer-bg\);[^}]*border-radius: 3px 10px 10px 10px;/, 'in a grey bubble as wide as its words');
  assert.match(CSS, /#log \.msg\.user\.peer > \.peer-mark \{[^}]*background: var\(--peer-bar, var\(--vscode-descriptionForeground\)\);[^}]*border-radius: 50%;/, 'the mark in the sender\'s colour');
});

test('Show more on a folded message is in sight without the pointer on it, as on Claude Code Plus', () => {
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const rule = CSS.slice(CSS.indexOf('\n.msg.user .fold-more {'), CSS.indexOf('}', CSS.indexOf('\n.msg.user .fold-more {')));
  assert.ok(rule.includes('position: absolute;'));
  assert.doesNotMatch(rule, /opacity/);
  assert.doesNotMatch(CSS, /\.msg\.user:hover \.fold-more/);
});
