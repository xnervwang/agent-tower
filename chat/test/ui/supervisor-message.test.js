// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's message: the view model reads the supervisor from its first line, the page marks the sentences the
 * supervisor added of its own and picks the badge's language, and the chat panel shows a delivered message queued while
 * a turn runs and opens the supervisor's conversation from the badge.
 */
const test = require('node:test');
const CSS_TEXT = require('./page-text').style();
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation, streamText } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const SUP = 'fa4efa4e-0000-4000-8000-000000000014';
const LINE = `Sent by the supervisor "Fleet lead" (${SUP}) for the user:`;
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

function run(events) {
  let s = vm.initialState();
  let t = 1000;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}

test('supervisorOf reads the supervisor and the words after the first line, in the current and the old wording', () => {
  const claude = { sourceId: 'claude-code', sessionId: SUP, key: SUP };
  assert.deepEqual(vm.supervisorOf(`${LINE}\nThe build is green.\nRun the tests.`), { ...claude, title: 'Fleet lead', body: 'The build is green.\nRun the tests.' });
  assert.deepEqual(vm.supervisorOf(`  Sent by the steward (${SUP}) for the user:\r\nhi`), { ...claude, title: '', body: 'hi' });
  assert.deepEqual(vm.supervisorOf(`Sent by the supervisor "Has "quotes" in it" (${SUP}) for the user:`), { ...claude, title: 'Has "quotes" in it', body: '' });
  assert.equal(vm.supervisorOf(`Hello\n${LINE}\nhi`), null, 'only a first line counts');
  assert.equal(vm.supervisorOf(`Sent by the supervisor "x" (${SUP}) for you:\nhi`), null);
  assert.equal(vm.supervisorOf('Sent by the supervisor "x" (../etc) for the user:\nhi'), null, 'the id must look like a session id');
  assert.equal(vm.supervisorOf(''), null);
});

test("a supervisor's message becomes a user item that names the supervisor and drops the first line; other messages keep their text", () => {
  const s = run([
    { type: 'turnStart', turnId: 't1' },
    { type: 'userMessage', text: `${LINE}\nThe build is green.`, messageId: 'm1' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn' },
    { type: 'turnStart', turnId: 't2' },
    { type: 'userMessage', text: 'Sent by me, not a supervisor' },
  ]);
  const users = s.items.filter((i) => i.kind === 'user');
  assert.deepEqual(users[0].supervisor, { sourceId: 'claude-code', sessionId: SUP, title: 'Fleet lead' });
  assert.equal(users[0].text, 'The build is green.');
  assert.equal(users[0].messageId, 'm1');
  assert.equal(users[1].supervisor, undefined);
  assert.equal(users[1].text, 'Sent by me, not a supervisor');
});

test("a saved conversation's supervisor message is drawn the same way once the window opens it again", () => {
  const s = vm.fromRecords([
    { kind: 'message', at: 10, message: { role: 'user', content: [{ type: 'text', text: `${LINE}\nRun the tests.` }] } },
    { kind: 'message', at: 11, message: { role: 'assistant', content: [{ type: 'text', text: 'Running them.' }] } },
  ]);
  const user = s.items.find((i) => i.kind === 'user');
  assert.deepEqual(user.supervisor, { sourceId: 'claude-code', sessionId: SUP, title: 'Fleet lead' });
  assert.equal(user.text, 'Run the tests.');
});

test("a supervisor's message queued during a turn shows its words and supervisor, and leaves the queue when its userMessage comes", () => {
  let s = run([{ type: 'turnStart', turnId: 't1' }, { type: 'userMessage', text: 'go' }]);
  s = vm.reduce(s, { type: 'ui.queued', text: `${LINE}\nNext, the docs.` }, 9000);
  assert.deepEqual(s.queued.map((q) => [q.text, q.supervisor]), [['Next, the docs.', { sourceId: 'claude-code', sessionId: SUP, title: 'Fleet lead' }]]);
  assert.deepEqual(vm.head(s).queued, s.queued);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' }, 9100);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2' }, 9200);
  s = vm.reduce(s, { type: 'userMessage', text: `${LINE}\nNext, the docs.` }, 9300);
  assert.deepEqual(s.queued, []);
  assert.equal(C.queuedText({ text: 'Next, the docs.' }), 'Next, the docs.');
});

test("supervisorParts cuts out each sentence the supervisor marked as its own, in Chinese and in English", () => {
  const zh = P.supervisorParts('夜里的构建挂了一次，测试没跑完。先看日志找出原因，再重跑一遍。（主管的安排）遇到审批我来点。');
  assert.deepEqual(zh, [
    { text: '夜里的构建挂了一次，测试没跑完。', own: false },
    { text: '先看日志找出原因，再重跑一遍。（主管的安排）', own: true },
    { text: '遇到审批我来点。', own: false },
  ]);
  assert.deepEqual(P.supervisorParts("The build is green. Run the tests next. (the supervisor's arrangement) Then stop."), [
    { text: 'The build is green. ', own: false },
    { text: "Run the tests next. (the supervisor's arrangement)", own: true },
    { text: ' Then stop.', own: false },
  ]);
  assert.deepEqual(P.supervisorParts('第一行\n日志里有三次超时。(主管查到的)\n第三行'), [
    { text: '第一行\n', own: false },
    { text: '日志里有三次超时。(主管查到的)', own: true },
    { text: '\n第三行', own: false },
  ]);
  assert.deepEqual(P.supervisorParts('Two of mine. First one (supervisor’s finding). Second one (what the supervisor found)').filter((p) => p.own).map((p) => p.text),
    ['First one (supervisor’s finding)', 'Second one (what the supervisor found)']);
  assert.deepEqual(P.supervisorParts('No marks here.'), [{ text: 'No marks here.', own: false }]);
  assert.deepEqual(P.supervisorParts(''), [{ text: '', own: false }]);
  const joined = '先查日志。（主管的安排）再改代码。（主管的安排）';
  assert.equal(P.supervisorParts(joined).map((p) => p.text).join(''), joined, 'nothing is lost or repeated');
});

test("a supervisor's tool call's row names the conversation it is about by title, then what it passes on", () => {
  const to = 'opencode:ses_0a1b2c3d4e5f6a7b';
  assert.equal(vm.summarizeInput('supervise_relay', { to, text: 'Run the docs build.\nReply with only the word built.' }, 'opencode'),
    `${to} \u00b7 Run the docs build. Reply with only the word built.`);
  assert.equal(vm.summarizeInput('work_plan_supervise_take_lead', { key: SUP, ask: true }, 'codex'), SUP);
  assert.equal(vm.summarizeInput('supervise_manage', { op: 'take', key: to }, 'opencode'), `${to} \u00b7 take`);
  assert.equal(vm.summarizeInput('supervise_archive', { ids: `${to}  ${SUP}` }, 'opencode'), `${to} ${SUP}`);
  assert.equal(vm.summarizeInput('supervise_list', {}, 'opencode'), '');
  const titles = new Map([['opencode-plus:ses_0a1b2c3d4e5f6a7b', 'Docs pass'], [`claude-code:${SUP}`, 'Fleet lead']]);
  assert.equal(P.superviseWords('supervise_relay', `${to} \u00b7 Tell ${SUP} nothing.`, titles), `"Docs pass" \u00b7 Tell ${SUP} nothing.`,
    'the key takes its title under either of OpenCode\'s source ids, and the words passed on stay as written');
  assert.equal(P.superviseWords('supervise_archive', `${to} ${SUP} codex:unknown1`, titles), '"Docs pass" "Fleet lead" codex:unknown1',
    'each conversation named gets its title, and one the page has no title for keeps its key');
  assert.equal(P.superviseWords('bash', `${to} \u00b7 x`, titles), `${to} \u00b7 x`, 'any other call is left as it is');
});

test("in Codex's queue, a supervisor's message for the user and another conversation's message keep only their words, and say who sent them", () => {
  let s = vm.initialState('codex');
  const peer = 'Message from "Docs pass" (opencode:ses_0a1b2c3d4e5f), not from the user:\nRun the docs build.';
  s = vm.reduce(s, { type: 'queue', items: [{ id: 'a', text: peer }, { id: 'b', text: `${LINE}\nRun the unit tests next.` }] }, 1000);
  const [fromPeer, passed] = vm.head(s).agentQueue.items;
  assert.deepEqual([fromPeer.text, fromPeer.sender && fromPeer.sender.title], ['Run the docs build.', 'Docs pass']);
  assert.deepEqual([passed.text, passed.supervisor], ['Run the unit tests next.', { sourceId: 'claude-code', sessionId: SUP, title: 'Fleet lead' }],
    "the supervisor's first line, with its key, is not among the words");
});

test("ownTip says on the hover of a supervisor's own sentence that the supervisor wrote it, as a task of its own or a fact it found", () => {
  const own = (text) => P.supervisorParts(text).filter((p) => p.own).map((p) => p.text);
  const [added] = own("Run the tests next. (the supervisor's arrangement)");
  const [found] = own('Two failed last night (what the supervisor found)');
  assert.deepEqual([P.ownTip('en', added), P.ownTip('en', found)],
    ['Added by the supervisor itself, not your words', 'Found by the supervisor itself, not your words']);
  assert.deepEqual([P.ownTip('zh', own('先看日志。（主管的安排）')[0]), P.ownTip('zh', own('日志里有三次超时。(主管查到的)')[0]), P.ownTip('zh-tw', own('先看日志。（主管的安排）')[0])],
    ['主管自己加的，不是你的原话', '主管自己查到的，不是你的原话', '主管自己加的，不是你的原話']);
  assert.equal(P.ownTip('fr', added), 'Added by the supervisor itself, not your words', 'a language it has no words for gets English');
});

test("the badge's language: the setting, and with auto VS Code's display language", () => {
  assert.equal(P.badgeLanguage('chinese', 'en'), 'zh');
  assert.equal(P.badgeLanguage('english', 'zh-cn'), 'en');
  assert.equal(P.badgeLanguage('auto', 'zh-cn'), 'zh');
  assert.equal(P.badgeLanguage('auto', 'zh-tw'), 'zh');
  assert.equal(P.badgeLanguage('auto', 'en-us'), 'en');
  assert.equal(P.badgeLanguage('auto', 'ja'), 'en');
  assert.equal(P.badgeLanguage(undefined, ''), 'en');
});

test("the plan bar gets VS Code's display language when it is Chinese, and 'zh' or 'en' from the setting otherwise", () => {
  assert.equal(P.planLanguage('auto', 'zh-tw'), 'zh-tw');
  assert.equal(P.planLanguage('auto', 'zh-cn'), 'zh-cn');
  assert.equal(P.planLanguage('chinese', 'en'), 'zh');
  assert.equal(P.planLanguage('chinese', 'zh-hk'), 'zh-hk');
  assert.equal(P.planLanguage('english', 'zh-tw'), 'en');
  assert.equal(P.planLanguage('auto', 'en-us'), 'en');
});

test("the words under a message a supervisor passed on name the supervisor as written, in the badge's language with Traditional Chinese apart", () => {
  assert.deepEqual(P.relayWords('zh', '构建主管'), { pre: '由 ', name: '构建主管', post: ' 发来', full: '由 构建主管 发来', tip: '点击打开主管的对话' });
  assert.deepEqual(P.relayWords('zh-tw', '建置主管'), { pre: '由 ', name: '建置主管', post: ' 發來', full: '由 建置主管 發來', tip: '點擊打開主管的對話' });
  assert.deepEqual(P.relayWords('en', 'Fleet  lead'), { pre: 'Sent by ', name: 'Fleet lead', post: '', full: 'Sent by Fleet lead', tip: "Click to open the supervisor's conversation." });
  assert.deepEqual([P.relayWords('en', '').full, P.relayWords('en', '').name, P.relayWords('zh', '').full], ['Sent by the supervisor', '', '由主管发来']);
  assert.deepEqual([P.relayLanguage('auto', 'en'), P.relayLanguage('auto', 'zh-cn'), P.relayLanguage('auto', 'zh-tw'), P.relayLanguage('auto', 'zh-hk'),
    P.relayLanguage('chinese', 'en'), P.relayLanguage('chinese', 'zh-tw'), P.relayLanguage('english', 'zh-tw')], ['en', 'zh', 'zh-tw', 'zh-tw', 'zh', 'zh-tw', 'en']);
});

test("the outline flags a supervisor's message", () => {
  const rows = C.outlineRows([{ id: 'i1', kind: 'user', text: 'Mine', at: 1 }, { id: 'i2', kind: 'user', text: 'Run the tests.', at: 2, supervisor: { sessionId: SUP, title: 'Fleet lead' } }]);
  assert.deepEqual(rows.map((r) => [r.label, !!r.supervisor]), [['Mine', false], ['Run the tests.', true]]);
});

function setup(opts = {}) {
  const vscode = createFakeVscode();
  vscode.env.language = opts.language || 'en';
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: opts.turns || [[{ wait: 150 }, ...streamText('done', 8)]] });
  conversation.id = 'ses_target0001';
  const opened = [];
  const supervisor = {
    badge: () => ({ mode: opts.mode || 'auto' }),
    open: async (...a) => { opened.push(a); return opts.openResult || 'agentTower'; },
  };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, supervisor });
  return { vscode, panel, conversation, chat, opened };
}

test("the page gets the badge's setting and VS Code's display language when it loads, and again when the setting changes", async () => {
  const { panel, chat } = setup({ mode: 'chinese', language: 'zh-cn' });
  try {
    panel.fromPage({ type: 'ready' });
    await settle(5);
    const sent = panel.posted.filter((m) => m.type === 'supervisorBadge');
    assert.deepEqual(sent.map((m) => [m.mode, m.ui]), [['chinese', 'zh-cn']]);
    chat.postSupervisorBadge();
    assert.equal(panel.posted.filter((m) => m.type === 'supervisorBadge').length, 2);
  } finally { chat.dispose(); }
});

test('a delivered message during a turn is queued like one sent from the box, and the message box is left alone', async () => {
  const { panel, conversation, chat } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'send', text: 'start' });
    await settle(20);
    assert.equal(chat.state.status, 'working');
    const text = `${LINE}\nNext, the docs.`;
    chat.delivered(text);
    conversation.send(text);
    assert.deepEqual(chat.state.queued.map((q) => [q.text, q.supervisor && q.supervisor.title]), [['Next, the docs.', 'Fleet lead']]);
    await conversation.idle();
    await settle(30);
    assert.deepEqual(chat.state.queued, []);
    const users = chat.state.items.filter((i) => i.kind === 'user');
    assert.deepEqual(users.map((u) => [u.text, !!u.supervisor]), [['start', false], ['Next, the docs.', true]]);
    assert.deepEqual(conversation.sent, ['start', text], 'the model gets the first line too');
    assert.ok(!panel.posted.some((m) => ['compose', 'prefill', 'draft'].includes(m.type)), 'the message box is left alone');
    chat.delivered(`${LINE}\nWhile idle.`);
    assert.deepEqual(chat.state.queued, [], 'nothing is queued while no turn runs');
  } finally { chat.dispose(); }
});

test("a click on the badge opens the supervisor's conversation, and an error says when it is not found", async () => {
  const shown = setup();
  try {
    shown.panel.fromPage({ type: 'openSupervisor', sessionId: SUP, title: 'Fleet lead' });
    await settle(5);
    assert.deepEqual(shown.opened, [[SUP, 'Fleet lead', 'ses_target0001', '']], 'a page of an older build names no agent');
    shown.panel.fromPage({ type: 'openSupervisor', sourceId: 'opencode-plus', sessionId: 'ses_lead0001', title: 'Lead' });
    shown.panel.fromPage({ type: 'openSupervisor', sourceId: '../x', sessionId: 'ses_lead0002', title: 'Lead' });
    await settle(5);
    assert.deepEqual(shown.opened.slice(1), [['ses_lead0001', 'Lead', 'ses_target0001', 'opencode-plus'], ['ses_lead0002', 'Lead', 'ses_target0001', '']],
      "the supervisor's agent from its key, and none that is not a source id");
    shown.panel.fromPage({ type: 'openSupervisor', sessionId: '' });
    await settle(5);
    assert.equal(shown.opened.length, 3);
  } finally { shown.chat.dispose(); }
  const lost = setup({ openResult: 'nowhere' });
  try {
    lost.panel.fromPage({ type: 'openSupervisor', sessionId: SUP, title: 'Fleet lead' });
    await settle(10);
    /* Said in an information box. */
    assert.deepEqual([lost.vscode.rec.infos, lost.vscode.rec.errors],
      [["The supervisor's conversation that sent this message is not among the conversations Agent Tower knows of."], []]);
  } finally { lost.chat.dispose(); }
});

test("a message a supervisor passed on is drawn in the user's own box, with small grey words under it whose name opens the supervisor", () => {
  const CSS = chatText.style();
  const PAGE = chatText.script();
  assert.doesNotMatch(CSS, /\.msg\.user\.supervisor \.user-box/, 'no box of its own: the user\'s');
  assert.match(CSS, /\.relay-by \{\n\s*margin: 3px 2px 0;\n\s*font-size: var\(--small\);[^}]*color: var\(--vscode-descriptionForeground\);/);
  assert.match(PAGE, /const box = el\('div', 'relay-by'\);[\s\S]{0,200}entry\.box\.after\(box\);/, 'under the box');
  assert.match(PAGE, /const relay = target\.closest\('a\.relay-name'\);[\s\S]{0,80}openRelay\(relay\);/);
  assert.match(PAGE, /function openRelay\(name\) \{\n\s*const m = P\.relayOpens\(name\.dataset\);\n\s*if \(m\) api\.postMessage\(m\);/);
  const P = require('../../media/chat.js');
  assert.equal(P.relayOpens({ source: 'claude-code', session: 's1', title: 'Fleet lead' }).type, 'openSupervisor');
});
