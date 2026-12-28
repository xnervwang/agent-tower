// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Answer view lists the answers sent to the question on screen, between the question and the box, oldest first,
 * each with when it was sent and what became of it: sent, left in the conversation's input box, or not sent and copied
 * to the clipboard. The conversation's record, through its source's userMessages(), adds the answers other windows and
 * supervisors sent; one this window sent that the record has is listed once. The list stays, under a line saying so,
 * once the row stops asking, and starts again when the row asks anew.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const log = require(path.join(root, 'src', 'answer-log.js'));
  const { AnswerView } = require(path.join(root, 'src', 'answer-view.js'));
  const { TEXT } = require(path.join(root, 'src', 'conversations-text.js'));
  const settle = () => new Promise((r) => setImmediate(r));
  const en = TEXT.en, zh = TEXT['zh-cn'];
  const Q = 'Main or hotfix?';

  /* What the record holds, as a source gives it. */
  const msg = (text, at) => ({ text, at });
  const answer = (row, question, text, t = en) => t.answerMessage(row, question, text);
  const record = [
    msg('Please look at the parser too.', 1500),
    msg(answer('1', Q, 'Main.'), 2000),
    msg(answer('2', Q, 'For row two.'), 2100),
    msg(answer('1', 'Squash first?', 'Other words.'), 2200),
    msg(answer('1', '先合哪个？', '先合主线。', zh), 2300),
    msg('Message from "Release supervisor" (codex:SUP), not from the user:\n' + answer('1', Q, 'Hotfix, the user says.'), 2400),
    msg(answer('1', Q, 'Windows line ends.').replace(/\n/g, '\r\n'), 2500),
  ];
  eq(log.answersIn(log.messagesOf(record), '1', Q), [
    { text: 'Main.', at: 2000, via: '' },
    { text: 'Hotfix, the user says.', at: 2400, via: 'Release supervisor' },
    { text: 'Windows line ends.', at: 2500, via: '' },
  ], 'the answers to a row are the messages whose first line names that row and the question as asked, also when a supervisor passed one on');
  eq(log.answersIn(log.messagesOf(record), '1', '先合哪个？'), [{ text: '先合主线。', at: 2300, via: '' }],
    'a question in Chinese is answered under the Chinese first line');
  eq([log.messagesOf(null), log.messagesOf([{ text: 3 }, null, { text: 'x', at: 'soon' }])], [null, [{ text: 'x', at: 0 }]],
    'what a source gives is read only as a list of texts, a time it cannot say being 0');

  const merged = log.merge([{ text: 'Main.', at: 2000, via: '' }, { text: 'From elsewhere.', at: 1800, via: '' }, { text: 'Old.', at: 500, via: '' }],
    [{ text: 'Main.', at: 1990, kind: 'submitted' }, { text: 'Main.', at: 1980, kind: 'notReceived', reason: 'nobody' }, { text: 'Later.', at: 3000, kind: 'drafted' }], 1000);
  eq(merged.map((a) => [a.text, a.at, a.kind]), [['From elsewhere.', 1800, 'submitted'], ['Main.', 1980, 'notReceived'], ['Main.', 2000, 'submitted'], ['Later.', 3000, 'drafted']],
    'an answer sent here that the record has is listed once, at the record\'s time; one that did not get there is not taken for it; one from before the question was asked is left out');
  eq(log.merge([{ text: 'From the box.', at: 3000 + 30 * 60e3, via: '' }, { text: 'Sent long after.', at: 4000 + 30 * 60e3, via: '' }],
    [{ text: 'From the box.', at: 3000, kind: 'drafted' }, { text: 'Sent long after.', at: 4000, kind: 'submitted' }], 1000).map((a) => [a.text, a.kind]),
  [['Sent long after.', 'submitted'], ['From the box.', 'submitted'], ['Sent long after.', 'submitted']],
  'one left in the input box is the record\'s however much later it was sent from there; one handed over is the record\'s only within ten minutes');

  /* The view itself. */
  let reads = 0;
  let recorded = [];
  let clock = 100000;
  const timers = [];
  const later = (fn, ms) => { timers.push({ at: clock + ms, fn, live: true }); return timers.length; };
  const cancel = (n) => { if (timers[n - 1]) timers[n - 1].live = false; };
  const advance = (ms) => { clock += ms; for (const t of timers) if (t.live && t.at <= clock) { t.live = false; t.fn(); } };
  const posted = [];
  const v = new AnswerView({ send() {}, open() {}, age: () => '1m', clock: (ms) => `t${Math.round(ms / 1000)}`,
    history: async () => { reads++; return recorded.slice(); }, now: () => clock, later, cancel });
  v.setLanguage('en');
  v.resolveWebviewView({ webview: { options: {}, html: '', postMessage: (m) => posted.push(m), onDidReceiveMessage() {} }, onDidDispose() {} });
  const last = () => posted.filter((m) => m.type === 'show').slice(-1)[0];
  /* A view without the list gives none, so that each check below fails on its own. */
  const logOf = () => last().log || { items: [], head: undefined, gone: undefined };
  const listed = () => logOf().items.map((a) => [a.when, a.text, a.failed]);
  const q = { sourceId: 'codex', sessionId: 'S', row: '1', rowTitle: 'Pick the branch', question: Q, since: 50000, running: true, userAt: 1 };
  v.show(q);
  const key = v.current.key;
  await settle();
  eq([reads, logOf().items, logOf().head], [1, [], 'Your answers'], 'shown, the question\'s record is read, and with no answer the list is empty');

  const send = (text, outcome) => {
    v.receive({ type: 'send', key, text });
    const ticket = v.tickets.get(key);
    if (outcome) v.setState(key, outcome, ticket);
    return ticket;
  };
  v.send = () => v.begin(key);
  clock = 120000;
  send('From main.', { kind: 'submitted' });
  eq(listed(), [['t120 · Sent', 'From main.', false]], 'an answer sent is listed with when it was sent and that it was sent');
  clock = 180000;
  send('And tag it.', { kind: 'submitted' });
  eq(listed(), [['t120 · Sent', 'From main.', false], ['t180 · Sent', 'And tag it.', false]], 'a second answer joins the first, after it');
  clock = 200000;
  send('Into the box.', { kind: 'drafted' });
  clock = 210000;
  send('Not taken.', { kind: 'notReceived', reason: 'nobody' });
  clock = 215000;
  const onItsWay = send('Still going.');
  eq(listed().slice(2), [['t200 · In the conversation\'s input box, not sent', 'Into the box.', false], ['t210 · Not sent; copied to the clipboard', 'Not taken.', true],
    ['t215 · Sending...', 'Still going.', false]], 'each says what became of it: put in the conversation\'s input box, not sent and copied, or on its way');
  v.setState(key, { kind: 'error' }, onItsWay);
  eq(listed().slice(-1), [['t215 · Not sent; copied to the clipboard', 'Still going.', true]], 'one that could not be handed over is not sent and copied as well');
  v.setLanguage('zh-cn');
  eq(listed().map((a) => a[0]), ['t120 · 已发出', 't180 · 已发出', 't200 · 放进了对话的输入框，没发出', 't210 · 没发出，已复制到剪贴板', 't215 · 没发出，已复制到剪贴板'],
    'and says so in Chinese for a window in Chinese');
  eq(logOf().head, '你的回答', 'under a heading of its own');
  v.setLanguage('en');

  /* What the record adds: answers from another window or a supervisor, and those sent here, once. */
  await settle();
  recorded = [msg(answer('1', Q, 'From the other window.'), 110000), msg(answer('1', Q, 'From main.'), 121000),
    msg('Message from "Release supervisor" (codex:SUP), not from the user:\n' + answer('1', Q, 'The user says hotfix.'), 190000)];
  const readBefore = reads;
  clock += 1000;
  v.revise((k) => Object.assign({}, q, { key: k, userAt: 2 }));
  await settle();
  eq([reads - readBefore, listed().slice(0, 4)], [0, [['t120 · Sent', 'From main.', false], ['t180 · Sent', 'And tag it.', false], ['t200 · In the conversation\'s input box, not sent', 'Into the box.', false],
    ['t210 · Not sent; copied to the clipboard', 'Not taken.', true]]], 'the record is not read again sooner than five seconds after the last read');
  advance(10000);
  await settle();
  eq(listed().slice(0, 4), [['t110 · Sent', 'From the other window.', false], ['t121 · Sent', 'From main.', false], ['t180 · Sent', 'And tag it.', false],
    ['t190 · Sent, passed on by "Release supervisor"', 'The user says hotfix.', false]],
  'it is read once that time is up: an answer from another window is listed in its place, one sent here and recorded is listed once, and one a supervisor passed on says who did');

  /* A conversation that only goes on working has nothing new for the list: its record is not read again. */
  const quiet = reads;
  clock += 10000;
  v.revise((k) => Object.assign({}, q, { key: k, userAt: 2, running: false }));
  advance(10000);
  await settle();
  eq(reads, quiet, 'with no new message from the user and no activity, its record is not read again');

  /* One that goes on working is read again at most once a minute. */
  clock += 10000;
  v.show(Object.assign({}, q, { userAt: 2, activeAt: 200 }));
  await settle();
  const busy = reads;
  for (let i = 1; i <= 11; i++) {
    clock += 5000;
    v.revise((k) => Object.assign({}, q, { key: k, userAt: 2, activeAt: 200 + i }));
    advance(0);
    await settle();
  }
  const meanwhile = reads - busy;
  advance(5000);
  await settle();
  eq([meanwhile, reads - busy], [0, 1], 'a conversation active eleven times in a minute, with no new message from the user, has its record read once, a minute after the last read');

  /* The row stops asking. */
  const before = listed();
  v.revise(() => null);
  await settle();
  eq([logOf().gone, listed(), last().gone], [en.answerGone, before, en.answerGone], 'once the row stops asking, the list stays, headed by the line saying it no longer asks this');

  /* Asked again: a new question. */
  v.revise((k) => Object.assign({}, q, { key: k, since: 900000, userAt: 3 }));
  advance(10000);
  await settle();
  eq([logOf().items, logOf().gone], [[], ''], 'the same words asked again later start with an empty list: the answers to the earlier asking are older than it');
  clock = 950000;
  const going = send('For the new asking.');
  v.revise((k) => Object.assign({}, q, { key: k, since: 960000, userAt: 3 }));
  eq(listed(), [['t950 · Sending...', 'For the new asking.', false]], 'an answer on its way when the same words are asked again stays listed');
  v.setState(key, { kind: 'submitted' }, going);
  v.revise((k) => Object.assign({}, q, { key: k, question: 'Squash first?', userAt: 3 }));
  eq(logOf().items, [], 'other words are another question, with an empty list');

  /* Restricted Mode reads nothing. */
  await settle();
  const r0 = reads;
  v.setRestricted(true);
  advance(10000);
  v.show(Object.assign({}, q, { row: '7' }));
  await settle();
  eq(reads, r0, 'in Restricted Mode the record is not read');
  v.setRestricted(false);

  /* The page keeps the list to about six lines, scrolling past that, and draws it between the question and the box. */
  const html = v.html();
  eq([/#logitems \{[^}]*max-height: min\(calc\(6 \* 1\.4em\), 30vh\)[^}]*overflow-y: auto/.test(html), /#log \{ flex: none;/.test(html),
    html.indexOf('id="question"') < html.indexOf('id="log"') && html.indexOf('id="log"') < html.indexOf('id="text"'),
    html.indexOf('id="loggone"') < html.indexOf('id="loghead"')],
  [true, true, true, true], 'the list sits between the question and the box, keeps its height, scrolls past about six lines (fewer in a low view), and the line that the row stopped asking goes above it');

  /* Through the views: a source's userMessages() is what the list reads. */
  const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9 } });
  const { vscode, control } = b;
  const ws = tmp('ws');
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
  const plans = tmp('plans');
  const asked = Date.now() - 60e3;
  fs.writeFileSync(path.join(plans, 'S.json'), JSON.stringify({ nodes: [{ title: 'row', state: 'waiting', waitingOn: 'user', question: 'Merge it?', asked: new Date(asked).toISOString() }] }));
  const asks = [];
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['userMessages'], planPath: (id) => path.join(plans, id + '.json'), planDir: () => plans,
    listConversations: async () => [{ sessionId: 'S', title: 'Task', cwd: ws, state: 'idle' }],
    userMessages: async (id) => { asks.push(id); return [msg('Hello.', asked - 1000), msg(answer('1', 'Merge it?', 'Yes, from the other window.'), asked + 5000)]; },
    canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) });
  await wait(80);
  const conv = control.state.views['agentTower.conversations'].provider;
  const row = conv.getChildren().find((e) => e.kind === 'conversation');
  const question = conv.getTreeItem(conv.getChildren(row)[0]).command.arguments[0];
  await control.state.handlers['agentTower.answerQuestion'](question);
  await wait(60);
  const view = control.state.webviews['agentTower.answer'];
  const shown = typeof view.answersShown === 'function' ? view.answersShown(view.current, TEXT.en) : { items: [] };
  eq([asks, shown.items.map((a) => [/ · Sent$/.test(a.when), a.text])], [['S'], [[true, 'Yes, from the other window.']]],
    'the window reads the conversation\'s messages through its source and lists the answer another window sent');
  b.close();
};
