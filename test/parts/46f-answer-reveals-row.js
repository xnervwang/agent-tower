// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a question in the Answer view selects that question's row in the Conversations tree beside it and moves the
 * tree's focus to it, then gives the Answer view the focus, whichever way the question was opened: a click on its row,
 * or agentTower.answerQuestionOf from a plan bar, which would otherwise leave the tree's selection and focus on whatever
 * was clicked last. The tree gives each row's parent for that (getParent), a stopped conversation's being the Stopped group. A
 * question of a conversation the tree does not list selects nothing.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9 } });
  const ws = tmp('ws');
  b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(ws) }];
  const plans = tmp('plans');
  const write = (id, nodes) => fs.writeFileSync(path.join(plans, id + '.json'), JSON.stringify({ nodes }));
  const ask = (title, question) => ({ title, state: 'waiting', waitingOn: 'user', question });
  write('run', [{ title: 'Build', state: 'doing' }, ask('Branch', 'Main or hotfix?'), ask('Tag', 'Tag it 2.4?')]);
  write('idle', [ask('Format', 'CSV or JSON?')]);
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', planPath: (id) => path.join(plans, id + '.json'), planDir: () => plans,
    listConversations: async () => [{ sessionId: 'run', title: 'Running one', cwd: ws, state: 'idle', running: true },
      { sessionId: 'idle', title: 'Stopped one', cwd: ws, state: 'idle', running: false }] });
  await wait(120);
  const h = b.control.state.handlers;
  const tree = b.control.state.views['agentTower.conversations'];
  const conv = tree.provider;
  const parent = (el) => (typeof conv.getParent === 'function' ? conv.getParent(el) : undefined);
  /* What was revealed last: the row's label, its id against the id of the row the tree draws, the options, and the kinds of
     its parents up to the top. */
  const said = () => {
    const [el, how] = tree.revealed.slice(-1)[0] || [];
    if (!el) return null;
    const kinds = [];
    for (let p = parent(el); p && kinds.length < 5; p = parent(p)) kinds.push(p.kind);
    return { label: conv.getTreeItem(el).label, id: conv.getTreeItem(el).id, select: how && how.select, focus: how && how.focus, kinds };
  };
  const drawn = (title, row) => {
    const top = conv.getChildren();
    const all = top.concat(...top.filter((e) => e.kind === 'stopped').map((e) => conv.getChildren(e)));
    const c = all.find((e) => e.kind === 'conversation' && e.c.title === title);
    const q = c && conv.getChildren(c).find((e) => e.kind === 'question' && e.q.row === row);
    return q ? conv.getTreeItem(q).id : '';
  };

  /* What the Answer view's page is sent, each with the command run last when it was sent. */
  const answer = b.control.state.webviews['agentTower.answer'];
  const posted = [];
  answer.resolveWebviewView({ webview: { options: {}, html: '', onDidReceiveMessage() {},
    postMessage: (m) => { posted.push([m, (b.control.state.commands.slice(-1)[0] || [])[0]]); return Promise.resolve(true); } }, onDidDispose() {} });
  await h['agentTower.answerQuestionOf']({ sourceId: 'codex', sessionId: 'run' });
  const caret = posted.filter(([m]) => m.type === 'focus');
  eq([caret.length, caret[0] && caret[0][0].key === answer.current.key, caret[0] && caret[0][1]], [1, true, 'agentTower.answer.focus'],
    'once the Answer view has the focus, its page is told to put the caret in the box: one focused while the focus was on its way does not keep it');
  const first = said();
  eq([first && first.label, first && first.id === drawn('Running one', '2'), first && first.select, first && first.focus, first && first.kinds],
    ['2. Main or hotfix?', true, true, true, ['conversation']],
    'agentTower.answerQuestionOf selects the question\'s row in the tree, the row the tree draws, under its conversation, and moves the tree\'s focus to it');
  eq(b.control.state.commands.slice(-1)[0] && b.control.state.commands.slice(-1)[0][0], 'agentTower.answer.focus', 'and then the Answer view takes the focus');

  await h['agentTower.answerQuestionOf']({ sourceId: 'codex', sessionId: 'run', row: '3' });
  eq((said() || {}).label, '3. Tag it 2.4?', 'with a row it selects that row');

  await h['agentTower.answerQuestionOf']({ sourceId: 'codex', sessionId: 'idle' });
  const stopped = said();
  eq([stopped && stopped.label, stopped && stopped.id === drawn('Stopped one', '1'), stopped && stopped.kinds], ['1. CSV or JSON?', true, ['conversation', 'stopped']],
    'a stopped conversation\'s question is found under the Stopped group');

  const run = conv.getChildren().find((e) => e.kind === 'conversation' && e.c.title === 'Running one');
  const clicked = conv.getTreeItem(conv.getChildren(run).find((e) => e.kind === 'question' && e.q.row === '2')).command;
  const before = tree.revealed.length;
  await h[clicked.command](...clicked.arguments);
  eq([tree.revealed.length - before, (said() || {}).label], [1, '2. Main or hotfix?'], 'a click on a question\'s row selects that row too');

  const none = tree.revealed.length;
  await h['agentTower.answerQuestion']({ sourceId: 'codex', sessionId: 'unlisted', row: '1', rowTitle: 'Elsewhere', question: 'Which one?', since: 1,
    conversation: 'Not in the tree', running: false });
  eq([tree.revealed.length - none, b.control.state.webviews['agentTower.answer'].current.question], [0, 'Which one?'],
    'a question of a conversation the tree does not list is shown and selects nothing');
  b.close();
};
