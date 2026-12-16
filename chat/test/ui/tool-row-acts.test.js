// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for two buttons on a call's row, as Claude Code's panel has them: Copy command on a command's row, and Run in
 * background on a command or subagent that has run in the foreground for a few seconds (a `foreground` event), which
 * the panel passes to the conversation's runInBackground().
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const T = 1700000000000;
const settle = () => new Promise((r) => setTimeout(r, 30));

test('a call that has run in the foreground for a while can be moved to the background until it ends', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'npm test' }, at: T + 1 }], s, T + 1);
  const call = () => s.items.find((i) => i.kind === 'tool');
  assert.equal(call().movable, undefined);
  s = vm.reduce(s, { type: 'foreground', toolId: 'c1', at: T + 5 }, T + 5);
  assert.equal(call().movable, true);
  s = vm.reduce(s, { type: 'toolResult', id: 'c1', content: 'ok', isError: false, at: T + 9 }, T + 9);
  assert.equal(call().state, 'done', 'once it ends the button goes, as the page shows it only while the call runs');
  assert.equal(vm.reduce(s, { type: 'foreground', toolId: 'gone', at: T + 10 }, T + 10), s, 'a call it does not know changes nothing');
});

test("Run in background reaches the conversation, and the conversation's answer for the call goes back to the page", async () => {
  const conversation = createFakeConversation({ turns: [] });
  const asked = [];
  let answer = 'moved';
  conversation.runInBackground = async (toolId) => { asked.push(toolId); return answer; };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'runInBackground', toolId: 'c1', from: 'card' });
    await settle();
    assert.deepEqual(asked, ['c1']);
    answer = 'notFound';
    panel.fromPage({ type: 'runInBackground', toolId: 'c1', from: 'card' });
    await settle();
    assert.deepEqual(panel.posted.filter((m) => m.type === 'runInBackground').map((m) => [m.toolId, m.outcome]), [['c1', 'moved'], ['c1', 'notFound']]);
    assert.equal(panel.posted.filter((m) => m.type === 'note').length, 0, 'the card says why itself, with no note');
  } finally { chat.dispose(); }
});

test('the row has Copy command on a command and Run in background while it can be moved', () => {
  assert.equal(P.commandOf(JSON.stringify({ command: 'npm test -- --watch' })), 'npm test -- --watch');
  assert.equal(P.commandOf(JSON.stringify({ file_path: '/w/a.js' })), '');
  assert.equal(P.commandOf('not json'), '');
  assert.match(PAGE, /entry\.copyCmd\.title = 'Copy command';/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'copy', text: command \}\);/);
  assert.match(PAGE, /if \(entry\.copyCmd\) entry\.copyCmd\.hidden = !\(P\.isShell\(item\.name\) && P\.commandOf\(item\.input\)\);/);
  assert.match(PAGE, /const can = it\.movable === true && it\.state === 'running' && !!it\.toolId;/);
  assert.match(PAGE, /const gone = !can \|\| /);
  assert.match(PAGE, /entry\.bgBtn\.hidden = gone;/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'runInBackground', toolId: it\.toolId, from: 'card' \}\);/);
});
