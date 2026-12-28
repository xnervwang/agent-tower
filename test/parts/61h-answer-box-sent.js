// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An answer the Answer view left in a conversation's input box ('drafted'), sent later from that box: the chat page
 * that sends it writes a file of its own beside the record of answers (src/answer-log.js markSent), naming the answer,
 * its conversation and when it went, and every window lists that answer as sent from the box. The answer's own file,
 * which only the window that sent it writes, is not touched. A message is that answer when it is the message the
 * Answer view put in the box; one whose first line, naming the row and its question, is as it was and whose answer was
 * changed is that answer changed there; any other is not that answer. Of two such answers the latest goes, and only
 * one still in the box (drafted). These files are held to the record's limits.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const L = require(path.join(root, 'src', 'answer-log.js'));
  const { AnswerView } = require(path.join(root, 'src', 'answer-view.js'));
  const { TEXT } = require(path.join(root, 'src', 'conversations-text.js'));
  const part = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name}: threw ${(e && e.stack) || e}`); } };
  const names = (dir) => { try { return fs.readdirSync(dir).sort(); } catch (_) { return []; } };
  const marksIn = (dir) => names(dir).filter((n) => n.endsWith('.sent.json')).map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  const Q = 'Main or hotfix?';
  const where = { sourceId: 'claude', sessionId: 'S', row: '1', question: Q };
  const message = (text) => `My answer to row 1 ("${Q}"):\n${text}`;
  const bytes = (dir, id) => fs.readFileSync(path.join(dir, id + '.json'), 'utf8');
  /* A chat page's word that an answer went from its box, as another window writes it: written here by hand, so that the
     check of the reading side stands apart from the module that writes it. */
  const pageWrites = (dir, m) => {
    const full = Object.assign({ format: 1, window: 'page-window', edited: false }, m);
    fs.writeFileSync(path.join(dir, `${m.id}.sent.part`), JSON.stringify(full));
    fs.renameSync(path.join(dir, `${m.id}.sent.part`), path.join(dir, `${m.id}.sent.json`));
  };
  const en = (a) => TEXT.en.answerLogState(a.kind, '14:05');
  const drafted = (log, text, since = 900000) => { const id = log.add(Object.assign({}, where, { since, text, kind: 'waiting' })); log.update(id, { kind: 'drafted' }); return id; };

  /* ── Read: another window's page sent it ── */
  await part('read', () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 1000000;
    const A = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    const B = new L.AnswerLog({ windowId: 'win-b', now: () => clock });
    A.open(dir);
    B.open(dir);
    const id = drafted(A, 'From main.');
    const before = bytes(dir, id);
    clock += 60e3;
    pageWrites(dir, { id: `${clock.toString(36)}-0a0b0c0d`, entry: id, sourceId: 'claude', sessionId: 'S', at: clock });
    const q = Object.assign({}, where, { since: 900000 });
    eq([A.read(), A.answersOf(q).map((a) => a.kind), B.read(), B.answersOf(q).map((a) => a.kind)], [true, ['sentFromBox'], true, ['sentFromBox']],
      'an answer left in the input box that a chat page says it sent is listed as sent from the box, by the window that sent it and by any other');
    eq(bytes(dir, id), before, 'and the answer\'s own file is as the window that sent it wrote it');
    eq(en(A.answersOf(q)[0]), '14:05 · Sent from the conversation\'s input box', 'its line says so');
    clock += 1000;
    const other = drafted(A, 'Squash first.');
    pageWrites(dir, { id: `${clock.toString(36)}-0a0b0c0e`, entry: other, sourceId: 'codex', sessionId: 'S', at: clock });
    A.read();
    eq(A.answersOf(q).find((a) => a.id === other).kind, 'drafted', 'a page\'s word about another conversation does not count');
    const newer = `${clock.toString(36)}-0a0b0c0f`;
    fs.writeFileSync(path.join(dir, `${newer}.sent.json`), JSON.stringify({ format: 2, id: newer, entry: other, sourceId: 'claude', sessionId: 'S', at: clock }));
    A.read();
    eq(A.answersOf(q).find((a) => a.id === other).kind, 'drafted', 'nor does one in a newer format');
  });

  /* ── Write: the page that sends it ── */
  await part('write', async () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 2000000;
    const A = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    A.open(dir);
    const old = drafted(A, 'From main.');
    clock += 1000;
    const latest = drafted(A, 'From main.');
    clock += 1000;
    const sent = A.add(Object.assign({}, where, { row: '2', question: 'Tag it?', since: 900000, text: 'Yes.', kind: 'submitted' }));
    const kept = [old, latest, sent].map((id) => bytes(dir, id));
    const ok = (s) => s === 'claude';
    eq([L.looksLikeAnswer(message('x')), L.looksLikeAnswer('第 3 行的问题「发布？」，我的回答：\n下周'), L.looksLikeAnswer('Merge it now.')], [true, true, false],
      'a message is told as one the Answer view writes by its first line, in either language');
    eq(await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: 'Merge it now.', window: 'page-1', now: clock }), null, 'any other message marks nothing');
    eq(await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: 'My answer to row 2 ("Tag it?"):\nYes.', window: 'page-1', now: clock }), null,
      'nor does one whose answer is not in the box any more');
    eq(await L.markSent(dir, { sessionId: 'T', sourceOk: ok, text: message('From main.'), window: 'page-1', now: clock }), null, 'nor one sent in another conversation');
    eq(await L.markSent(dir, { sessionId: 'S', sourceOk: (s) => s === 'codex', text: message('From main.'), window: 'page-1', now: clock }), null, 'or of another source');
    clock += 5000;
    const m = await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: message('From main.'), window: 'page-1', now: clock });
    const files = marksIn(dir);
    eq([!!m && m.entry, files.map((f) => [f.format, f.entry, f.sourceId, f.sessionId, f.at, f.edited, f.window])],
      [latest, [[1, latest, 'claude', 'S', clock, false, 'page-1']]],
      'the message the Answer view put in the box marks that answer, the latest of two with the same words: a file of its own with the answer, conversation, time and window');
    if (process.platform !== 'win32') eq(fs.statSync(path.join(dir, `${m.id}.sent.json`)).mode & 0o777, 0o600, 'readable by this user alone');
    eq([old, latest, sent].map((id) => bytes(dir, id)), kept, 'no answer\'s own file changes');
    A.read();
    const q = Object.assign({}, where, { since: 900000 });
    eq([A.answersOf(q).map((a) => [a.id === old ? 'old' : a.id === latest ? 'latest' : 'other', a.kind]),
      A.answersOf(Object.assign({}, where, { row: '2', question: 'Tag it?', since: 900000 })).map((a) => a.kind)],
    [[['old', 'drafted'], ['latest', 'sentFromBox']], ['submitted']], 'and it is listed as sent from the box; the older stays in the box');
    clock += 1000;
    const second = await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: message('From main.') + '\n', window: 'page-1', now: clock });
    eq(second && second.entry, old, 'the same words sent again mark the one still in the box');
    clock += 1000;
    eq(await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: message('From main.'), window: 'page-1', now: clock }), null, 'and with none left, nothing');
    clock += 1000;
    const changed = drafted(A, 'Hotfix, then main.');
    const e = await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: message('Hotfix first, then main.'), window: 'page-1', now: clock });
    A.read();
    eq([e && e.entry, e && e.edited, A.answersOf(q).find((a) => a.id === changed).kind], [changed, true, 'editedInBox'],
      'an answer changed in the box under its first line counts as that answer, changed there');
    eq(en({ kind: 'editedInBox' }), '14:05 · Sent from the conversation\'s input box, changed there', 'and its line says so');
    clock += 1000;
    const reworded = drafted(A, 'Main.');
    eq(await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: `My answer to row 1 ("Main or hotfix, really?"):\nMain.`, window: 'page-1', now: clock }), null,
      'one whose first line was changed is not that answer');
    clock += 1000;
    const back = await L.markSent(dir, { sessionId: 'S', sourceOk: ok, text: message('Main.'), window: 'page-1', now: clock });
    L.unmark(dir, back);
    A.read();
    eq([A.answersOf(q).find((a) => a.id === reworded).kind, fs.existsSync(path.join(dir, `${back.id}.sent.json`))], ['drafted', false],
      'a page whose message came back unsent takes its word back');
  });

  /* ── Limits ── */
  await part('limits', async () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 50 * 86400e3;
    const A = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    A.open(dir);
    const B = new L.AnswerLog({ windowId: 'win-b', now: () => clock });
    const gone = drafted(A, 'Soon gone.');
    const stays = drafted(A, 'Stays.', 900001);
    const mg = await L.markSent(dir, { sessionId: 'S', sourceOk: () => true, text: message('Soon gone.'), now: clock });
    const ms = await L.markSent(dir, { sessionId: 'S', sourceOk: () => true, text: message('Stays.'), now: clock });
    const orphan = `${clock.toString(36)}-0d0d0d0d`;
    pageWrites(dir, { id: orphan, entry: `${(clock - 5).toString(36)}-0e0e0e0e`, sourceId: 'claude', sessionId: 'S', at: clock });
    const newer = `${clock.toString(36)}-0f0f0f0f`;
    fs.writeFileSync(path.join(dir, `${newer}.sent.json`), JSON.stringify({ format: 2, id: newer, entry: stays, at: 1 }));
    fs.unlinkSync(path.join(dir, gone + '.json'));
    B.open(dir);
    B.sweep(null, true);
    eq([fs.existsSync(path.join(dir, `${mg.id}.sent.json`)), fs.existsSync(path.join(dir, `${orphan}.sent.json`)), fs.existsSync(path.join(dir, `${ms.id}.sent.json`)),
      fs.existsSync(path.join(dir, `${newer}.sent.json`))], [false, false, true, true],
    'a word about an answer no longer in the record goes with it; one about an answer kept stays; one in a newer format is left alone');
    clock += L.KEEP_MS + 1000;
    A.add(Object.assign({}, where, { since: 1, question: 'Fresh?', text: 'Now.', kind: 'submitted' }));
    B.sweep(null, true);
    eq([fs.existsSync(path.join(dir, stays + '.json')), fs.existsSync(path.join(dir, `${ms.id}.sent.json`))], [false, false],
      'past thirty days it goes with its answer');
    const tmpFile = path.join(dir, `${ms.id}.sent.json.123.abcd0123.tmp`);
    fs.writeFileSync(tmpFile, '{');
    const old = new Date(clock - 2 * 3600e3);
    fs.utimesSync(tmpFile, old, old);
    B.sweep(null, true);
    eq(fs.existsSync(tmpFile), false, 'and a temporary file a page left behind goes too');
  });

  /* ── The view: list and status line ── */
  await part('the view', () => {
    const dir = path.join(tmp('shared'), 'answer-log');
    let clock = 100000;
    const mine = new L.AnswerLog({ windowId: 'win-a', now: () => clock });
    mine.open(dir);
    const posted = [];
    const v = new AnswerView({ send() {}, open() {}, age: () => '1m', clock: (ms) => `t${Math.round(ms / 1000)}`, log: mine });
    v.setLanguage('en');
    v.resolveWebviewView({ webview: { options: {}, html: '', postMessage: (m) => posted.push(m), onDidReceiveMessage() {} }, onDidDispose() {} });
    const last = () => posted.filter((m) => m.type === 'show').slice(-1)[0];
    v.show({ sourceId: 'claude', sessionId: 'S', row: '1', rowTitle: 'Pick', question: Q, since: 50000, running: true });
    const key = v.current.key;
    clock = 120000;
    v.receive({ type: 'send', key, text: 'Into the box.' });
    const ticket = v.begin(key);
    v.setState(key, { kind: 'drafted' }, ticket);
    eq(/^Put in the conversation's input box at t\d+, not sent\. Press Enter there to send it\.$/.test(last().status), true, 'left in the input box, the status line says so');
    const id = v.entries.get(ticket);
    clock = 180000;
    pageWrites(dir, { id: `${clock.toString(36)}-01020304`, entry: id, sourceId: 'claude', sessionId: 'S', at: clock });
    mine.read();
    v.logChanged();
    eq([last().status, last().failed, last().log.items.map((a) => a.when)],
      ['Sent from the conversation\'s input box at t180.', false, ['t120 · Sent from the conversation\'s input box']],
      'once its page sent it from there, the status line and the list say it was sent from the input box, and when');
    eq([v.drafts.get(key), last().draft, posted.some((m) => m.type === 'clear' && m.key === key && m.text === 'Into the box.')], ['', '', true],
      'and the box, which still held what was sent, is cleared, as for an answer the conversation took');
    v.setLanguage('zh-cn');
    eq([last().status, last().log.items.map((a) => a.when)], ['t180 已从对话的输入框发出。', ['t120 · 放进了对话的输入框，从那里发出了']], 'in Chinese for a window in Chinese');
    eq([TEXT['zh-cn'].answerState('editedInBox', 't1'), TEXT['zh-cn'].answerLogState('editedInBox', 't1'), TEXT.en.answerState('editedInBox', 't1')],
      ['在对话的输入框里改过，t1 从那里发出。', 't1 · 放进了对话的输入框，在那里改过后发出了', 'Changed in the conversation\'s input box and sent from there at t1.'],
      'and one changed there says so in both languages');
    /* A second answer left in the box, then typed over in the Answer view before its page sent it: what was typed stays. */
    v.setLanguage('en');
    clock = 200000;
    v.receive({ type: 'send', key, text: 'Second one.' });
    const second = v.begin(key);
    v.setState(key, { kind: 'drafted' }, second);
    v.receive({ type: 'draft', key, text: 'Something new.' });
    clock = 220000;
    pageWrites(dir, { id: `${clock.toString(36)}-05060708`, entry: v.entries.get(second), sourceId: 'claude', sessionId: 'S', at: clock });
    mine.read();
    v.logChanged();
    eq([v.drafts.get(key), last().status], ['Something new.', 'Sent from the conversation\'s input box at t220.'],
      'one typed over after sending keeps what was typed once its page sends the first');
  });

  /* ── Through the window: another window's page sends it ── */
  await part('the window', async () => {
    const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9 } });
    try {
      const { vscode, control } = b;
      const ws = tmp('ws');
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const plans = tmp('plans');
      const asked = Date.now() - 60e3;
      fs.writeFileSync(path.join(plans, 'D.json'), JSON.stringify({ nodes: [{ title: 'row', state: 'waiting', waitingOn: 'user', question: 'Merge it?',
        asked: new Date(asked).toISOString(), since: new Date(asked).toISOString() }] }));
      b.api.registerSource({ protocol: 1, id: 'claude', label: 'Claude Code', planPath: (id) => path.join(plans, id + '.json'), planDir: () => plans,
        listConversations: async () => [{ sessionId: 'D', title: 'Task', cwd: ws, state: 'idle' }],
        canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'drafted' }) });
      await wait(120);
      const conv = control.state.views['agentTower.conversations'].provider;
      const row = conv.getChildren().find((e) => e.kind === 'conversation');
      const question = row ? conv.getTreeItem(conv.getChildren(row)[0]).command.arguments[0] : null;
      if (!question) { bad('the question is not in the tree'); return; }
      await control.state.handlers['agentTower.answerQuestion'](question);
      await wait(60);
      const view = control.state.webviews['agentTower.answer'];
      const shownNow = () => view.answersShown(view.current, TEXT.en).items.map((a) => a.when.replace(/^\d\d:\d\d · /, ''));
      view.receive({ type: 'send', key: view.current.key, text: 'Merge it now.' });
      const dir = path.join(b.home, 'answer-log');
      const t0 = Date.now();
      let left = null;
      while (!left && Date.now() - t0 < 8000) { await wait(50); left = shownNow()[0] === 'In the conversation\'s input box, not sent'; }
      const entry = names(dir).filter((n) => /^[0-9a-z]+-[0-9a-f]{8}\.json$/.test(n)).map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')))[0];
      eq([left, entry && entry.kind], [true, 'drafted'], 'the answer is left in the conversation\'s input box, and recorded so');
      if (!entry) return;
      const before = bytes(dir, entry.id);
      pageWrites(dir, { id: `${Date.now().toString(36)}-0c0c0c0c`, entry: entry.id, sourceId: 'claude', sessionId: 'D', at: Date.now() });
      const t1 = Date.now();
      let sent = null;
      while (!sent && Date.now() - t1 < 5000) { await wait(50); sent = shownNow()[0] === 'Sent from the conversation\'s input box'; }
      eq([sent, Date.now() - t1 < 4000, bytes(dir, entry.id) === before], [true, true, true],
        'another window\'s page sending it from the box is listed within seconds, and the answer\'s own file is unchanged');
    } finally { b.close(); }
  });
};
