// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The running core (src/views.js) in a Traditional Chinese VS Code: the Work plan view's waiting words and its dialog's
 * button, the Conversations view's name and the status bar entry are in Traditional Chinese, as the plan bar over the
 * chat is; a Simplified Chinese VS Code keeps its Simplified words and any other language English.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const S = 'aaaaaaaa-0000-4000-8000-0000000000e1', N = 'bbbbbbbb-0000-4000-8000-0000000000e2';

module.exports = async ({ eq, tmp, root, wait }) => {
  const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, debounceMs: 20 }, config: { 'agentTower.notifications.enabled': false } });
  const ws = tmp('ws'), dir = tmp('plans');
  b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(ws) }];
  fs.writeFileSync(path.join(dir, S + '.json'), JSON.stringify({ nodes: [
    { title: 'Build it', state: 'dropped' },
    { title: 'Wait for the build', state: 'waiting', waitingOn: 'other', awaits: { row: '1' } },
    { title: 'Wait for a row not there', state: 'waiting', waitingOn: 'other', awaits: { row: '9' } },
  ] }));
  fs.writeFileSync(path.join(dir, N + '.json'), JSON.stringify({ nodes: [{ title: 'Other work', state: 'doing' }] }));
  const changed = new b.vscode.EventEmitter();
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', planPath: (id) => path.join(dir, id + '.json'), planDir: () => dir,
    listConversations: async () => [{ sessionId: S, title: 'Ship the release', cwd: ws, state: 'idle', running: true },
      { sessionId: N, title: 'Something else', cwd: ws, state: 'idle', running: true }],
    onDidChangeConversations: changed.event, open: async () => 'tab' });
  await wait(150);
  const h = b.control.state.handlers;
  await h['agentTower.showWorkPlanOf']({ sourceId: 'codex', sessionId: S });
  await wait(40);
  const tree = b.control.state.views['agentTower.workPlan'].provider;
  const item = (num) => tree.getTreeItem(tree.elementAt(num));
  b.control.answer('', () => undefined);
  const entry = () => b.control.state.status.find((i) => i.id === 'agentTower.conversations');
  const conversations = b.control.state.views['agentTower.conversations'];

  /* What the views say in `language`, once the list has been read again in it. */
  const inLanguage = async (language, count) => {
    b.vscode.env.language = language;
    changed.fire();
    for (let t = 0; t < 5000 && entry().text !== `$(comment-discussion) ${count}`; t += 50) await wait(50);
    tree.refresh();
    b.control.state.said.length = 0;
    await h['agentTower.showWorkPlanDetail'](item('2').command.arguments[0]);
    return { rows: [item('2').description, item('3').description], button: b.control.state.said.map((m) => m.buttons[0])[0],
      view: conversations.title, entry: entry().text };
  };

  eq(await inLanguage('zh-tw', '對話 2'),
    { rows: ['在等第 1 行「Build it」（已放棄）', '在等第 9 行（沒有這一行）'], button: '打開第 1 行', view: '對話', entry: '$(comment-discussion) 對話 2' },
    'in a Traditional Chinese VS Code the Work plan view waits in the plan bar\'s Traditional words, its dialog\'s button and the Conversations view and entry are Traditional too');
  eq(await inLanguage('zh-hk', '對話 2'),
    { rows: ['在等第 1 行「Build it」（已放棄）', '在等第 9 行（沒有這一行）'], button: '打開第 1 行', view: '對話', entry: '$(comment-discussion) 對話 2' },
    'and so for Hong Kong\'s Traditional Chinese');
  eq(await inLanguage('zh-cn', '对话 2'),
    { rows: ['在等第 1 行「Build it」（已放弃）', '在等第 9 行（没有这一行）'], button: '打开第 1 行', view: '对话', entry: '$(comment-discussion) 对话 2' },
    'a Simplified Chinese VS Code keeps its Simplified words');
  eq(await inLanguage('ja', 'Conversations 2'),
    { rows: ['waiting for row 1 "Build it" (dropped)', 'waiting for row 9 (no such row)'], button: 'Open row 1', view: 'Conversations', entry: '$(comment-discussion) Conversations 2' },
    'and any other language gets English');
  b.vscode.env.language = 'en';
  b.close();
};
