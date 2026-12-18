// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command the user changed on a Claude Code request card before allowing it (chat/media/claude-command-edit.js): the
 * chat panel hands the changed command to the conversation as the call's input, for a Bash or PowerShell request of a
 * Claude Code conversation only, and Claude Code's conversation runs the call with it (updatedInput). The program
 * then says the call ran with input other than its own (tool_result_meta's input_changed, a transcript's
 * executedInput), which the engine passes on as `inputChanged` and the view model puts on the call's row. The program's
 * output is shaped like Claude Code 2.1.347 run with stream-json; the ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const ENGINES = path.join(ROOT, '..', 'src', 'engines', 'claude');
const M = require(path.join(ENGINES, 'mapper.js'));
const H = require(path.join(ENGINES, 'history.js'));
const drain = () => new Promise((r) => setImmediate(r));

/* A chat panel of a conversation of `engine` with request `requestId` waiting for `tool`. */
function panelWith(engine, requests) {
  const panel = createFakePanel();
  const asked = [];
  const conv = createFakeConversation({ turns: [] });
  conv.engine = engine;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv,
    listModels: async () => [], respond: (...a) => { asked.push(a); }, now: () => 1000 });
  panel.fromPage({ type: 'ready' });
  chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1 });
  for (const [requestId, tool, command] of requests) {
    chat.dispatch({ type: 'permission', requestId, request: { kind: 'command', tool, summary: 'Run it', command }, at: 2 });
  }
  return { panel, chat, asked };
}

test('an allow of a changed command hands the conversation the command as the call\'s input', async () => {
  const { panel, chat, asked } = panelWith('claude', [['req-c1', 'Bash', 'ls'], ['req-c2', 'PowerShell', 'Get-Item a'], ['req-c3', 'Bash', 'ls'], ['req-c4', 'Bash', 'ls']]);
  try {
    assert.equal(chat.requestTool('req-c1'), 'Bash');
    panel.fromPage({ type: 'permission', requestId: 'req-c1', decision: 'allowOnce', command: 'ls -la' });
    panel.fromPage({ type: 'permission', requestId: 'req-c2', decision: 'allowSession', command: 'Get-Item b', destination: 'session' });
    panel.fromPage({ type: 'permission', requestId: 'req-c3', decision: 'deny', command: 'rm -rf x', message: 'No.' });
    panel.fromPage({ type: 'permission', requestId: 'req-c4', decision: 'allowOnce', command: '' });
    await drain();
    assert.deepEqual(asked, [
      ['req-c1', 'allowOnce', { input: { command: 'ls -la' } }],
      ['req-c2', 'allowSession', { input: { command: 'Get-Item b' }, destination: 'session' }],
      ['req-c3', 'deny', { message: 'No.' }],
      ['req-c4', 'allowOnce', { input: { command: '' } }],
    ], 'a denial takes no command; an empty one is the user\'s too');
  } finally { panel.dispose(); }
});

test('a command for another tool, from another agent\'s page or not a string is not taken', async () => {
  const { panel, asked } = panelWith('claude', [['req-d1', 'Write', ''], ['req-d2', 'Bash', 'ls']]);
  const other = panelWith('codex', [['req-d3', 'Bash', 'ls']]);
  try {
    panel.fromPage({ type: 'permission', requestId: 'req-d1', decision: 'allowOnce', command: 'echo x > a' });
    panel.fromPage({ type: 'permission', requestId: 'req-d2', decision: 'allowOnce', command: ['ls'] });
    other.panel.fromPage({ type: 'permission', requestId: 'req-d3', decision: 'allowOnce', command: 'ls -la' });
    await drain();
    assert.deepEqual(asked, [['req-d1', 'allowOnce'], ['req-d2', 'allowOnce']]);
    assert.deepEqual(other.asked, [['req-d3', 'allowOnce']]);
  } finally { panel.dispose(); other.panel.dispose(); }
});

test('Claude Code\'s conversation runs the call with the changed command over its own input', () => {
  const src = fs.readFileSync(path.join(ENGINES, 'conversation.js'), 'utf8');
  assert.match(src, /const edited = opts && typeof opts === 'object' && opts\.input && typeof opts\.input === 'object' && !Array\.isArray\(opts\.input\) \? opts\.input : null;\n\s+const input = \{ \.\.\.\(ask\.req\.input \|\| \{\}\), \.\.\.\(edited \|\| \{\}\) \};/);
  assert.match(src, /if \(decision === 'allowOnce'\) return settle\(requestId, decision, \{ behavior: 'allow', updatedInput: input, \.\.\.approved \}\);/);
});

test('a call the program ran with changed input says so, while it runs and once replayed, and its row carries it', async () => {
  const S = '7b6a5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
  let clock = Date.parse('2026-12-15T10:00:00.000Z');
  const m = M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '' });
  m.startTurn('t1');
  const feed = (x) => { clock += 100; return m.feed({ session_id: S, ...x }); };
  const call = (id, command) => ({ type: 'assistant', parent_tool_use_id: null,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
  const result = (id, content, meta) => ({ type: 'user', parent_tool_use_id: null, ...(meta ? { tool_result_meta: [{ id, ...meta }] } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: false }] } });
  const evs = [call('tu-a', 'ls'), result('tu-a', 'a.txt\nb.txt', { input_changed: true }), call('tu-b', 'ls'), result('tu-b', 'a.txt')].flatMap(feed)
    .filter((e) => e.type === 'toolResult');
  assert.deepEqual(evs.map((e) => [e.id, e.inputChanged === true]), [['tu-a', true], ['tu-b', false]]);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmd-edit-'));
  try {
    const R = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    const file = path.join(dir, `${R}.jsonl`);
    const at = (s) => `2026-12-02T08:00:${String(s).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/w', ...o });
    fs.writeFileSync(file, [
      rec({ type: 'user', uuid: 'u1', timestamp: at(0), message: { role: 'user', content: [{ type: 'text', text: 'List it.' }] } }),
      rec({ type: 'assistant', uuid: 'a1', timestamp: at(1), message: { id: 'm1', model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-r', name: 'Bash', input: { command: 'ls' } }],
        stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } }),
      rec({ type: 'user', uuid: 'u2', timestamp: at(2), executedInput: { sources: ['permission-answer'] },
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-r', content: 'total 0', is_error: false }] } }),
      rec({ type: 'assistant', uuid: 'a2', timestamp: at(3), message: { id: 'm2', model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Listed.' }], stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 1 } } }),
    ].join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    assert.deepEqual(replayed.map((e) => [e.id, e.inputChanged === true]), [['tu-r', true]]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  let s = vm.reduce(undefined, { type: 'ui.agent', engine: 'claude' }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1' }, 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'tu-1', name: 'Bash', input: { command: 'ls' } }, 2);
  s = vm.reduce(s, { type: 'toolCall', id: 'tu-2', name: 'Bash', input: { command: 'ls' } }, 3);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-1', content: 'total 0', isError: false, inputChanged: true }, 4);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-2', content: 'total 0', isError: false }, 5);
  assert.deepEqual(s.items.filter((it) => it.kind === 'tool').map((it) => [it.toolId, it.inputChanged === true]), [['tu-1', true], ['tu-2', false]]);
});
