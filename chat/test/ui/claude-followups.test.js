// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code follow-ups on the window's and the page's side:
 *   - claudeCode.environmentVariables read as Claude Code's extension reads it: the user's and the remote machine's value
 *     only, and not at all in a remote window without that extension (src/host/official-env.js);
 *   - a background command's output file kept in the session manager's snapshot and the page's 'taskOutput' answered
 *     from it (src/host/session-manager.js, src/ui/chat-panel.js);
 *   - a subagent that handed back and waits on a command of its own (`parked`) kept in the snapshot and not counted as
 *     at work in the pill's hover (src/host/session-manager.js, media/composer.js);
 * The ids and paths are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { officialEnv, overOfficialEnv } = require('../../src/host/official-env');
const { createSessionManager } = require('../../src/host/session-manager');
const { createLocks } = require('../../src/host/locks');
const { ChatPanel } = require('../../src/ui/chat-panel');
const agentMap = require('../../src/host/agent-map');
const C = require('../../media/composer');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const SID = '7d1c0000-0000-4000-8000-00000000a0b1';
const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-followups-')); dirs.push(d); return d; };
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

const VARS = [{ name: 'CLAUDE_CODE_USE_BEDROCK', value: '1' }, { name: 'AWS_REGION', value: 'us-west-2' }];

/* A vscode whose claudeCode.environmentVariables has `levels` ({ globalValue, workspaceValue, workspaceFolderValue }),
   with Claude Code's extension in the window or not (withOfficial()). */
function fakeVscode({ levels = {}, remoteName } = {}) {
  const listeners = { config: new Set(), extensions: new Set() };
  const merged = () => (levels.workspaceFolderValue !== undefined ? levels.workspaceFolderValue : levels.workspaceValue !== undefined ? levels.workspaceValue : levels.globalValue);
  return withOfficial({
    listeners,
    env: remoteName ? { remoteName } : {},
    extensions: { onDidChange: (fn) => { listeners.extensions.add(fn); return { dispose: () => listeners.extensions.delete(fn) }; } },
    workspace: {
      getConfiguration: (section) => ({
        get: (name, d) => (section === 'claudeCode' && name === 'environmentVariables' && merged() !== undefined ? merged() : d),
        inspect: (name) => (section === 'claudeCode' && name === 'environmentVariables' ? { key: 'claudeCode.environmentVariables', defaultValue: [], ...levels } : undefined),
      }),
      onDidChangeConfiguration: (fn) => { listeners.config.add(fn); return { dispose: () => listeners.config.delete(fn) }; },
    },
  }, false);
}

function withOfficial(vscode, on) {
  vscode.extensions.getExtension = (id) => (id === 'anthropic.claude-code' && on ? { extensionPath: '/ext/anthropic.claude-code' } : undefined);
  return vscode;
}

test('claudeCode.environmentVariables counts from the user\'s settings, not from a workspace\'s', () => {
  assert.deepEqual(officialEnv(fakeVscode({ levels: { globalValue: VARS } })), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' });
  assert.deepEqual(officialEnv(fakeVscode({ levels: { workspaceValue: [{ name: 'ANTHROPIC_BASE_URL', value: 'https://example.invalid' }] } })), {},
    'a workspace\'s .vscode/settings.json gives the program no variables');
  assert.deepEqual(officialEnv(fakeVscode({ levels: { workspaceFolderValue: [{ name: 'ANTHROPIC_BASE_URL', value: 'https://example.invalid' }] } })), {},
    'nor does a folder\'s');
  assert.deepEqual(officialEnv(fakeVscode({ levels: { globalValue: VARS, workspaceValue: [{ name: 'AWS_REGION', value: 'eu-west-1' }] } })),
    { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' }, 'the user\'s value stands even where a workspace sets another');
  assert.deepEqual(officialEnv(fakeVscode({})), {}, 'nothing set');
});

test('in a remote window it is read only while Claude Code\'s extension is there, which makes it a machine setting', () => {
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), false)), {},
    'without the extension the value would be the local machine\'s, so none');
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), true)), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' },
    'with it, the remote machine\'s value');
  assert.deepEqual(officialEnv(withOfficial(fakeVscode({ levels: { globalValue: VARS } }), false)), { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' },
    'a local window reads it without the extension');
});

test('an extension installed or removed is a change of the channels', () => {
  const vscode = withOfficial(fakeVscode({ levels: { globalValue: VARS }, remoteName: 'ssh-remote' }), false);
  const ch = overOfficialEnv(vscode, { channels: () => [{ name: 'Claude Code', env: { X: '1' } }], onDidChangeChannels: () => ({ dispose() {} }) });
  assert.deepEqual(ch.channels()[0].env, { X: '1' });
  let heard = 0;
  const sub = ch.onDidChangeChannels(() => { heard += 1; });
  withOfficial(vscode, true);
  for (const fn of [...vscode.listeners.extensions]) fn();
  assert.equal(heard, 1);
  assert.deepEqual(ch.channels()[0].env, { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2', X: '1' });
  sub.dispose();
  assert.equal(vscode.listeners.extensions.size + vscode.listeners.config.size, 0, 'disposing stops the watches');
});

function fakeConversation() {
  const listeners = new Set();
  return {
    id: SID, engine: 'claude', sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {}, options: () => [],
    attachments: () => ({ images: true, files: false, selection: false }),
    dispose() {},
  };
}

async function managed() {
  const dir = tmpDir();
  const made = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => true }),
    info: async (id) => ({ id, cwd: '/w', status: 'idle', title: 'Checker' }),
    makeConversation: async () => { const c = fakeConversation(); made.push(c); return c; },
    isLooking: () => true,
    now: () => 5000,
  });
  await manager.open(SID);
  return { manager, c: made[0] };
}

test('a background command keeps the file of its output in the snapshot, and the agent map names it', async () => {
  const { manager, c } = await managed();
  const file = '/made-up/tasks/b1.output';
  c.fire({ type: 'background', id: 'tu1', kind: 'shell', title: 'Sleep then echo', status: 'running', taskId: 'b1', command: 'sleep 400' });
  assert.equal('output' in manager.snapshot(SID).background[0], false, 'none before the engine names it');
  c.fire({ type: 'background', id: 'tu1', kind: 'shell', title: 'Sleep then echo', status: 'running', taskId: 'b1', command: 'sleep 400', output: file });
  assert.equal(manager.snapshot(SID).background[0].output, file);
  c.fire({ type: 'background', id: 'tu1', kind: 'shell', title: 'Sleep then echo', status: 'running', taskId: 'b1', command: 'sleep 400' });
  assert.equal(manager.snapshot(SID).background[0].output, file, 'a later event without it keeps it');
  assert.equal(agentMap.mapOf(manager.snapshot(SID), []).background[0].outputFile, file);
});

test('a subagent waiting on its own command is parked in the snapshot until it works again', async () => {
  const { manager, c } = await managed();
  let changes = 0;
  manager.onDidChange(() => { changes += 1; });
  const sub = (o = {}) => ({ type: 'subagent', childId: 'ag1', title: 'Background checker', status: 'running', toolId: 'ag1', ...o });
  c.fire(sub());
  const entry = () => manager.snapshot(SID).background.find((b) => b.kind === 'subagent');
  assert.equal(entry().parked, undefined);
  const before = changes;
  c.fire(sub({ parked: true }));
  assert.deepEqual([entry().parked, changes > before], [true, true], 'being parked is a change');
  const parkedAt = changes;
  c.fire(sub({ parked: true }));
  assert.equal(changes, parkedAt, 'the same again is not');
  c.fire(sub());
  assert.equal(entry().parked, undefined, 'started again it is not parked');
  assert.equal(agentMap.mapOf(manager.snapshot(SID), []).subagents[0].parked, undefined);
  c.fire(sub({ parked: true }));
  assert.equal(agentMap.mapOf(manager.snapshot(SID), []).subagents[0].parked, true, 'the agent map passes it on');
});

test("the pill's hover does not count a parked subagent as at work", () => {
  const map = (o) => ({ shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
  const sub = (o = {}) => ({ key: 'subagent:0:ag1', kind: 'subagent', id: 'ag1', title: 'Checker', startMs: 1000, ...o });
  const task = { key: 'command:0:tb', kind: 'command', id: 'tb', pid: 0, command: 'sleep 30', startMs: 1000, stop: 'engine' };
  assert.equal(C.claudePillTip(map({ subagents: [sub({ parked: true })], background: [task] })), 'A background task is running · Click to open the agent map');
  assert.equal(C.claudePillTip(map({ subagents: [sub()], background: [task] })), 'Agents are working · Click to open the agent map');
});

test("the page's 'taskOutput' gets the end of the file the agent map names for that command, and nothing for another", async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'b1.output');
  fs.writeFileSync(file, 'first line\nbg-done\n');
  const snap = { sessionId: SID, title: 'Checker', activity: 'stopped', background: [{ kind: 'command', id: 'tu1', title: 'Sleep then echo', pid: 0, since: 1000, command: 'sleep 400', output: file }] };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: fakeConversation(), listModels: async () => [], respond() {}, snapshot: () => snap });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const key = chat.map.background[0].key;
    panel.fromPage({ type: 'taskOutput', key });
    const got = { ...panel.posted.filter((m) => m.type === 'taskOutput').pop() };
    delete got.now;
    assert.deepEqual(got, { type: 'taskOutput', key, output: 'first line\nbg-done\n', totalBytes: 19, truncated: false });
    panel.fromPage({ type: 'taskOutput', key: 'command:0:other' });
    assert.equal(panel.posted.filter((m) => m.type === 'taskOutput').pop().error, true, 'a key the map does not have reads nothing');
  } finally {
    chat.dispose();
  }
});
