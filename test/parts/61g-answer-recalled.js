// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An answer taken back because its row stopped asking before any window took it (src/answers.js Courier.recall()),
 * which the window does not put on the clipboard (src/views.js finish): the Answer view's status line says it was not
 * sent, that it is not on the clipboard and why, in English and in Chinese; the box keeps it and the list says not sent.
 * One that did go to the clipboard still says so.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const L = require(path.join(root, 'src', 'answer-log.js'));
  const { AnswerView } = require(path.join(root, 'src', 'answer-view.js'));
  const posted = [];
  const v = new AnswerView({ send() {}, open() {}, age: () => '1m', clock: () => '14:05', log: new L.AnswerLog() });
  v.resolveWebviewView({ webview: { options: {}, html: '', postMessage: (m) => posted.push(m), onDidReceiveMessage() {} }, onDidDispose() {} });
  const last = () => posted.filter((m) => m.type === 'show').slice(-1)[0];
  v.setLanguage('en');
  v.show({ sourceId: 'codex', sessionId: 'S', row: '1', question: 'Main or hotfix?', since: 1000, running: true });
  const key = v.current.key;
  v.receive({ type: 'send', key, text: 'From main.' });
  const ticket = v.begin(key);
  /* As the window reports one it took back: not received, with the courier's reason, and not copied. */
  v.setState(key, { kind: 'notReceived', reason: 'its question changed before a window took it', copied: false }, ticket);
  const said = last();
  eq([said.status, said.failed, said.draft, said.log.items.map((a) => a.when)],
    ['Not sent, and not copied to the clipboard: the row stopped asking this before any window took it.', true, 'From main.', ['14:05 · Not sent']],
    'an answer taken back before any window took it: the status line says it was not sent, is not on the clipboard and why; the box keeps it');
  v.setLanguage('zh-cn');
  eq(last().status, '没发出，也没复制到剪贴板：还没有窗口接收，这一行就不再问这个了。', 'and in Chinese for a window in Chinese');
  v.setLanguage('en');

  v.receive({ type: 'send', key, text: 'From the hotfix branch.' });
  const again = v.begin(key);
  v.setState(key, { kind: 'notReceived', reason: 'nobody' }, again);
  eq(last().status, 'Not sent: no VS Code window with this conversation open took it. Copied to the clipboard.',
    'one that was copied to the clipboard still says so');
};
