// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Answer view lists the answers sent to the question on screen, between the question and the box, oldest first,
 * each with when it was sent and what became of it. They come from the record of the answers sent from the Answer view
 * of every window on this machine (src/answer-log.js): a file per answer in the shared answer-log folder, written only
 * by the window that sent it, in a format a newer build's files are kept apart by, and held to limits. The view reads
 * no conversation's own record: a message that reached a conversation any other way is not listed, and a conversation
 * of any agent, Antigravity's too, has its answers listed.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const L = require(path.join(root, 'src', 'answer-log.js'));
  const { AnswerView } = require(path.join(root, 'src', 'answer-view.js'));
  const { TEXT } = require(path.join(root, 'src', 'conversations-text.js'));
  const en = TEXT.en, zh = TEXT['zh-cn'];
  /* A part that throws, as one does against code without the record, fails on its own and the next one still runs. */
  const part = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name}: threw ${(e && e.stack) || e}`); } };
  const files = (dir) => { try { return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort(); } catch (_) { return []; } };
  const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const Q = 'Main or hotfix?';
  const where = { sourceId: 'codex', sessionId: 'S', row: '1', question: Q };

  /* ── The record between two windows ── */
  await part('the record', () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 1000000;
    const A = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    const B = new L.AnswerLog({ windowId: 'win-b', now: () => clock });
    A.open(dir);
    B.open(dir);
    const id = A.add(Object.assign({}, where, { since: 900000, text: 'From main.', kind: 'waiting' }));
    const one = files(dir);
    const saved = one.length === 1 ? readJson(path.join(dir, one[0])) : null;
    eq([one, saved && [saved.format, saved.window, saved.sourceId, saved.sessionId, saved.row, saved.question, saved.text, saved.at, saved.kind, saved.done]],
      [[id + '.json'], [1, 'win-a', 'codex', 'S', '1', Q, 'From main.', 1000000, 'waiting', 0]],
      'an answer sent is a file of its own in the folder, with its format, window, conversation, row, question, text, time and state');
    if (process.platform !== 'win32') {
      eq([fs.statSync(dir).mode & 0o777, fs.statSync(path.join(dir, id + '.json')).mode & 0o777], [0o700, 0o600], 'readable by this user alone');
    }
    eq([B.read(), B.answersOf(Object.assign({}, where, { since: 900000 })).map((a) => [a.text, a.kind])], [true, [['From main.', 'waiting']]],
      'another window reads it and lists it, on its way');
    clock += 3000;
    A.update(id, { kind: 'submitted' });
    eq([readJson(path.join(dir, id + '.json')).kind, readJson(path.join(dir, id + '.json')).done, B.read(), B.answersOf(Object.assign({}, where, { since: 900000 }))[0].kind],
      ['submitted', 1003000, true, 'submitted'], 'its state follows the outcome, in the file and in the other window');
    const before = fs.readFileSync(path.join(dir, id + '.json'), 'utf8');
    B.add(Object.assign({}, where, { since: 900000, text: 'And tag it.', kind: 'waiting' }));
    B.sweep(null, true);
    B.close();
    eq([fs.readFileSync(path.join(dir, id + '.json'), 'utf8') === before, files(dir).length, B.read()], [true, 2, false],
      'a window writes only its own answers: the other window\'s file is as it wrote it');
    eq([A.read(), A.answersOf(Object.assign({}, where, { since: 900000 })).map((a) => [a.text, a.kind])],
      [true, [['From main.', 'submitted'], ['And tag it.', 'withdrawn']]],
      'both are listed, oldest first; one still on its way when its window closed is not sent');
    eq(A.answersOf(Object.assign({}, where, { since: 900000, question: 'Squash first?' })), [], 'an answer belongs to the words it answered');
    eq(A.answersOf(Object.assign({}, where, { since: 900000, row: '2' })), [], 'and to its row');
    eq(A.answersOf(Object.assign({}, where, { since: 900000, sourceId: 'antigravity' })), [], 'and to its conversation');
  });

  /* ── Asked again, and an answer whose window stopped ── */
  await part('askings', () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 2000000;
    const A = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    const B = new L.AnswerLog({ windowId: 'win-b', now: () => clock });
    A.open(dir);
    const early = A.add(Object.assign({}, where, { since: 1000000, text: 'Before.', kind: 'waiting' }));
    A.update(early, { kind: 'submitted' });
    clock += 5000;
    const going = A.add(Object.assign({}, where, { since: 1000000, text: 'Still going.', kind: 'waiting' }));
    B.open(dir);
    const again = Object.assign({}, where, { since: clock + 1000 });
    eq(B.answersOf(again).map((a) => a.text), ['Still going.'], 'the same words asked again later: only an answer still on its way to them is listed');
    clock += 2000;
    A.update(going, { kind: 'submitted' });
    B.read();
    eq(B.answersOf(again).map((a) => [a.text, a.kind]), [['Still going.', 'submitted']], 'and it stays with its outcome');
    clock += 1000;
    const opening = A.add(Object.assign({}, where, { since: 1000000, text: 'Opening.', kind: 'opening' }));
    clock += 1;
    const waiting = A.add(Object.assign({}, where, { since: 1000000, text: 'Waiting.', kind: 'waiting' }));
    B.read();
    clock += L.STALE_MS + 1000;
    const shown = B.answersOf(Object.assign({}, where, { since: 1000000 })).filter((a) => a.id === opening || a.id === waiting).map((a) => [a.text, a.kind]);
    eq(shown, [['Opening.', 'withdrawn'], ['Waiting.', 'lost']],
      'another window\'s answer that stays on its way long after it was sent: one waiting for its conversation to open was not sent, one handed over is not known');
    eq(A.answersOf(Object.assign({}, where, { since: 1000000 })).filter((a) => a.id === waiting).map((a) => a.kind), ['waiting'],
      'the window that sent it still says where it is');
  });

  /* ── A newer format ── */
  await part('format', () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    fs.mkdirSync(dir, { recursive: true });
    const name = 'kz0abc12-0123abcd.json';
    fs.writeFileSync(path.join(dir, name), JSON.stringify(Object.assign({ format: 2, id: 'kz0abc12-0123abcd', window: 'win-new', since: 1, text: 'From a newer build.', at: 5000, kind: 'submitted', done: 5000 }, where)));
    const old = new Date(Date.now() - L.KEEP_MS * 2);
    fs.utimesSync(path.join(dir, name), old, old);
    const A = new L.AnswerLog({ windowId: 'win-a' });
    A.open(dir);
    A.sweep(null, true);
    eq([A.read(), A.answersOf(Object.assign({}, where, { since: 1 })), fs.existsSync(path.join(dir, name))], [false, [], true],
      'a file in a newer format is not read, and is left for the build that wrote it');
  });

  /* ── Limits ── */
  await part('limits', () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 50 * 86400e3;
    const A = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    A.open(dir);
    const B = new L.AnswerLog({ windowId: 'win-b', now: () => clock });
    for (let i = 0; i < L.PER_QUESTION + 5; i++) { clock += 1000; A.update(A.add(Object.assign({}, where, { since: 1, text: `Answer ${i}.`, kind: 'waiting' })), { kind: 'submitted' }); }
    B.open(dir);
    const list = B.answersOf(Object.assign({}, where, { since: 1 }));
    eq([list.length, list[0].text, list.slice(-1)[0].text], [L.PER_QUESTION, 'Answer 5.', `Answer ${L.PER_QUESTION + 4}.`], 'a question lists its latest hundred answers');
    eq(files(dir).length, L.PER_QUESTION, 'and the older ones go from the folder');
    for (let i = 0; i < L.QUESTIONS; i++) { clock += 1000; A.add(Object.assign({}, where, { since: 1, question: `Question ${i}?`, text: 'Yes.', kind: 'submitted' })); }
    B.sweep(null, true);
    B.read();
    eq([B.answersOf(Object.assign({}, where, { since: 1 })).length, B.answersOf(Object.assign({}, where, { since: 1, question: 'Question 0?' })).length,
      new Set(B.entries().map((e) => e.question)).size], [0, 1, L.QUESTIONS], 'past two hundred questions, the one answered longest ago goes');
    clock += L.KEEP_MS + 1000;
    const fresh = A.add(Object.assign({}, where, { since: 1, question: 'Fresh?', text: 'Now.', kind: 'submitted' }));
    B.sweep(null, true);
    eq([files(dir), A.entries().map((e) => e.id)], [[fresh + '.json'], [fresh]], 'an answer older than thirty days goes, from the folder and from memory');
    const gone = { question: 'Gone?' }, kept = { question: 'Kept?' };
    clock += 1000;
    const g = A.add(Object.assign({}, where, gone, { since: 1, text: 'Done.', kind: 'submitted' }));
    const k = A.add(Object.assign({}, where, kept, { since: 1, text: 'Done.', kind: 'submitted' }));
    const asked = (t) => t.question !== 'Gone?';
    B.sweep(asked, true);
    eq([fs.existsSync(path.join(dir, g + '.json')), fs.existsSync(path.join(dir, k + '.json'))], [true, true], 'a question no row asks any more keeps its answers for a day');
    clock += L.GONE_MS + 1000;
    B.sweep(asked, true);
    eq([fs.existsSync(path.join(dir, g + '.json')), fs.existsSync(path.join(dir, k + '.json'))], [false, true], 'and loses them after that; one still asked keeps them');
    const tmpFile = path.join(dir, `${k}.json.123.abcd0123.tmp`);
    fs.writeFileSync(tmpFile, '{');
    const old = new Date(clock - 2 * 3600e3);
    fs.utimesSync(tmpFile, old, old);
    B.sweep(null, true);
    eq(fs.existsSync(tmpFile), false, 'a temporary file a writer left behind goes too');
  });

  /* ── The view ── */
  await part('the view', () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 100000;
    const mine = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    const other = new L.AnswerLog({ windowId: 'win-b', now: () => clock });
    mine.open(dir);
    other.open(dir);
    const posted = [];
    const v = new AnswerView({ send() {}, open() {}, age: () => '1m', clock: (ms) => `t${Math.round(ms / 1000)}`, log: mine });
    v.setLanguage('en');
    v.resolveWebviewView({ webview: { options: {}, html: '', postMessage: (m) => posted.push(m), onDidReceiveMessage() {} }, onDidDispose() {} });
    const last = () => posted.filter((m) => m.type === 'show').slice(-1)[0];
    const logOf = () => last().log || { items: [] };
    const listed = () => logOf().items.map((a) => [a.when, a.text, a.failed]);
    const q = { sourceId: 'codex', sessionId: 'S', row: '1', rowTitle: 'Pick the branch', question: Q, since: 50000, running: true };
    v.show(q);
    const key = v.current.key;
    eq([logOf().items, logOf().head], [[], 'Your answers'], 'with no answer the list is empty');
    const send = (text, outcome) => {
      v.receive({ type: 'send', key, text });
      const ticket = v.begin(key);
      if (outcome) v.setState(key, outcome, ticket);
      return ticket;
    };
    clock = 120000;
    send('From main.', { kind: 'submitted' });
    clock = 180000;
    send('Into the box.', { kind: 'drafted' });
    clock = 200000;
    send('Not taken.', { kind: 'notReceived', reason: 'nobody' });
    clock = 210000;
    const going = send('Still going.');
    eq(listed(), [['t120 · Sent', 'From main.', false], ['t180 · In the conversation\'s input box, not sent', 'Into the box.', false],
      ['t200 · Not sent; copied to the clipboard', 'Not taken.', true], ['t210 · Sending...', 'Still going.', false]],
    'each answer sent here is listed with when it was sent and what became of it');
    eq(files(dir).map((n) => readJson(path.join(dir, n))).map((e) => [e.text, e.kind]),
      [['From main.', 'submitted'], ['Into the box.', 'drafted'], ['Not taken.', 'notReceived'], ['Still going.', 'waiting']], 'and is in the record, with its state');
    v.record(going, { kind: 'notReceived', reason: 'this window closed before any window took it', copied: false });
    eq(listed().slice(-1), [['t210 · Not sent', 'Still going.', true]], 'one taken back without going to the clipboard is not sent, and says nothing of the clipboard');

    clock = 220000;
    other.add(Object.assign({}, where, { since: 50000, text: 'From the other window.', kind: 'submitted' }));
    const painted = posted.length;
    v.logChanged();
    eq(posted.length, painted, 'a change in the folder not yet read does not repaint');
    mine.read();
    v.logChanged();
    eq([posted.length > painted, listed().slice(-1)], [true, [['t220 · Sent', 'From the other window.', false]]], 'once read, another window\'s answer is listed in its place');
    const after = posted.length;
    v.logChanged();
    eq(posted.length, after, 'a read that changes nothing on screen does not repaint');
    v.setLanguage('zh-cn');
    eq([logOf().head, listed().map((a) => a[0])], ['你的回答', ['t120 · 已发出', 't180 · 放进了对话的输入框，没发出', 't200 · 没发出，已复制到剪贴板', 't210 · 没发出', 't220 · 已发出']],
      'in Chinese for a window in Chinese');
    eq([zh.answerLogState('lost', 't1'), en.answerLogState('lost', 't1')], ['t1 · 不知道发出没有：发送它的窗口已经停了', 't1 · Not known whether it was sent; the window sending it stopped'],
      'and one whose window stopped says it is not known');
    v.setLanguage('en');

    const before = listed();
    v.revise(() => null);
    eq([logOf().gone, listed(), last().gone], [en.answerGone, before, en.answerGone], 'once the row stops asking, the list stays, headed by the line saying it no longer asks this');
    v.revise((k) => Object.assign({}, q, { key: k, since: 900000 }));
    eq([logOf().items, logOf().gone], [[], ''], 'the same words asked again later start with an empty list');
    v.revise((k) => Object.assign({}, q, { key: k, question: 'Squash first?' }));
    eq(logOf().items, [], 'other words are another question, with an empty list');

    const html = v.html();
    eq([/#logitems \{[^}]*max-height: min\(calc\(6 \* 1\.4em\), 30vh\)[^}]*overflow-y: auto/.test(html), /#log \{ flex: none;/.test(html),
      html.indexOf('id="question"') < html.indexOf('id="log"') && html.indexOf('id="log"') < html.indexOf('id="text"'),
      html.indexOf('id="loggone"') < html.indexOf('id="loghead"')],
    [true, true, true, true], 'the list sits between the question and the box, keeps its height, scrolls past about six lines, and the line that the row stopped asking goes above it');
    eq(/history|userMessages|recheck/.test(fs.readFileSync(path.join(root, 'src', 'answer-view.js'), 'utf8')), false, 'the view reads no conversation\'s own record');
  });

  /* ── Through the views: what the window records and lists ── */
  const asked = Date.now() - 60e3;
  const say = (text) => `My answer to row 1 ("Merge it?"):\n${text}`;
  const writePlan = (plans, id) => fs.writeFileSync(path.join(plans, id + '.json'), JSON.stringify({ nodes: [{ title: 'row', state: 'waiting', waitingOn: 'user',
    question: 'Merge it?', asked: new Date(asked).toISOString(), since: new Date(asked).toISOString() }] }));
  const questionIn = (control) => {
    const conv = control.state.views['agentTower.conversations'].provider;
    const row = conv.getChildren().find((e) => e.kind === 'conversation');
    return row ? conv.getTreeItem(conv.getChildren(row)[0]).command.arguments[0] : null;
  };
  /* Another window's answer, as that window writes it: written here by hand, so that the check stands apart from the
     module that writes this window's. */
  const otherWrites = (dir, e) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const full = Object.assign({ format: 1, window: 'win-other', reason: '', done: 0 }, e);
    fs.writeFileSync(path.join(dir, `${e.id}.tmp-other`), JSON.stringify(full));
    fs.renameSync(path.join(dir, `${e.id}.tmp-other`), path.join(dir, `${e.id}.json`));
  };
  await part('the window', async () => {
    const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9 } });
    try {
      const { vscode, control } = b;
      const ws = tmp('ws');
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const plans = tmp('plans');
      writePlan(plans, 'G');
      const reads = [];
      const delivered = [];
      /* An Antigravity conversation, whose source also offers the conversation's own messages: one of them answers the
         row, as if typed straight into the conversation, and is not listed. */
      b.api.registerSource({ protocol: 1, id: 'antigravity', label: 'Antigravity', features: ['userMessages'], planPath: (id) => path.join(plans, id + '.json'), planDir: () => plans,
        listConversations: async () => [{ sessionId: 'G', title: 'Task', cwd: ws, state: 'idle' }],
        userMessages: async (id) => { reads.push(id); return [{ text: say('Typed in the conversation.'), at: asked + 1000 }]; },
        canDeliver: () => true, deliverAnswer: async (id, text) => { delivered.push(text); return { outcome: 'submitted' }; } });
      await wait(120);
      const question = questionIn(control);
      eq(!!question && question.sourceId, 'antigravity', 'the Antigravity conversation\'s question is in the tree');
      if (!question) return;
      await control.state.handlers['agentTower.answerQuestion'](question);
      await wait(60);
      const view = control.state.webviews['agentTower.answer'];
      const shownNow = () => view.answersShown(view.current, TEXT.en).items.map((a) => [a.when.replace(/^\d\d:\d\d · /, ''), a.text]);
      const dir = path.join(b.home, 'answer-log');
      eq(shownNow(), [], 'a message that reached the conversation any other way than the Answer view is not listed');

      /* Another window sends an answer to it. */
      const theirs = { id: `${Date.now().toString(36)}-0badc0de`, sourceId: 'antigravity', sessionId: 'G', row: '1', question: 'Merge it?', since: question.since,
        text: 'Yes, from the other window.', at: Date.now(), kind: 'waiting' };
      otherWrites(dir, theirs);
      const t0 = Date.now();
      let seen = null;
      while (!seen && Date.now() - t0 < 5000) { await wait(50); seen = shownNow().find((a) => a[1] === 'Yes, from the other window.'); }
      eq([seen, Date.now() - t0 < 4000], [['Sending...', 'Yes, from the other window.'], true], 'an answer another window sends to it is listed within seconds, on its way');
      otherWrites(dir, Object.assign({}, theirs, { kind: 'submitted', done: Date.now() }));
      const t1 = Date.now();
      let sent = null;
      while (!sent && Date.now() - t1 < 5000) { await wait(50); sent = shownNow().find((a) => a[1] === 'Yes, from the other window.' && a[0] === 'Sent'); }
      eq(!!sent && Date.now() - t1 < 4000, true, 'and as sent once that window has its outcome');

      /* This window sends one. */
      view.receive({ type: 'send', key: view.current.key, text: 'Merge it now.' });
      const t2 = Date.now();
      let mineSent = null;
      while (!mineSent && Date.now() - t2 < 8000) { await wait(50); mineSent = shownNow().find((a) => a[1] === 'Merge it now.' && a[0] === 'Sent'); }
      const recorded = files(dir).map((n) => readJson(path.join(dir, n))).filter((e) => e.text === 'Merge it now.');
      eq([!!mineSent, delivered, recorded.map((e) => [e.sourceId, e.sessionId, e.row, e.question, e.kind, e.window !== 'win-other'])],
        [true, [say('Merge it now.')], [['antigravity', 'G', '1', 'Merge it?', 'submitted', true]]],
        'one sent from this window is delivered, listed as sent, and recorded with its conversation, row, question and outcome');
      eq(shownNow().map((a) => a[1]), ['Yes, from the other window.', 'Merge it now.'], 'both listed, oldest first, each once');
      eq(reads, [], 'no source is asked for a conversation\'s own messages');
      eq(control.state.log.filter((l) => /answer record/.test(l)), [], 'and nothing went wrong with the record');
    } finally { b.close(); }
  });

  await part('restricted', async () => {
    const home = tmp('shared-restricted');
    const dir = path.join(home, 'answer-log');
    otherWrites(dir, { id: `${Date.now().toString(36)}-0badc0df`, sourceId: 'codex', sessionId: 'R', row: '1', question: 'Merge it?', since: asked,
      text: 'From another window.', at: Date.now(), kind: 'submitted', done: Date.now() });
    const b = boot(root, tmp, { trusted: false, home, viewOptions: { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9 } });
    try {
      const { vscode, control } = b;
      const ws = tmp('ws');
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const plans = tmp('plans');
      writePlan(plans, 'R');
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', planPath: (id) => path.join(plans, id + '.json'), planDir: () => plans,
        listConversations: async () => [{ sessionId: 'R', title: 'Task', cwd: ws, state: 'idle' }], canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) });
      await wait(120);
      const question = questionIn(control);
      if (question) await control.state.handlers['agentTower.answerQuestion'](question);
      await wait(2500);
      const view = control.state.webviews['agentTower.answer'];
      eq([!!question, view && view.current ? view.answersShown(view.current, TEXT.en).items : null, files(dir).length], [true, [], 1],
        'in Restricted Mode the record is not read, and nothing is written to it');
    } finally { b.close(); }
  });
};
