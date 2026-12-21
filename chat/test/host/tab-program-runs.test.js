// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat tab's icon says whether the conversation's own program runs, not whether a tab is open
 * (src/host/program-runs.js, chat/index.js iconFor): the same open tab has the filled icon while its program runs and the
 * framed one once it has stopped, as Claude Code's program leaves a conversation idle for a while, and the filled one
 * again when it starts; a turn that runs keeps it filled. The engines' conversations say it with runsNow()
 * (src/engines/contract.js), each among its remoteFields so that a conversation run in the conversation host says it too.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { uriOf } = require('../../src/host/agenttower-source');
const { programRunsOf, tabStateOf } = require('../../src/host/program-runs');
const { dotOf } = require('../../src/host/plan-asks');

const ID = '0a1b0000-0000-4000-8000-00000000000f';
const ROOT = path.join(__dirname, '..', '..');

test('the same open tab: filled while its program runs, framed once it stops, filled again when it starts', async () => {
  const program = { runs: true };
  const conv = { on: () => () => {}, send() {}, abort() {}, dispose() {}, runsNow: () => program.runs };
  const manager = createSessionManager({ info: async (id) => ({ id, title: 'Idle one', cwd: '/w', status: 'idle' }), makeConversation: async () => conv });
  const looks = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => ({ panel, entry, dispose() {} }),
    focus: () => {},
    busy: async () => false,
    engineOf: () => 'claude',
    iconFor: (activity, s) => tabStateOf(dotOf(activity, false), { running: s && s.running, programRuns: s && s.sessionId ? programRunsOf(manager, s.sessionId) : null }),
    onDidChangeLook: (fn) => { looks.push(fn); return { dispose() {} }; },
  });
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uriOf(ID)), panel);
  assert.strictEqual(panel.iconPath, 'stopped', 'open and its program running: the filled icon');
  program.runs = false;
  for (const fn of looks) fn();
  assert.strictEqual(panel.iconPath, 'closed', 'the same tab still open, its program stopped: the framed icon');
  program.runs = true;
  for (const fn of looks) fn();
  assert.strictEqual(panel.iconPath, 'stopped', 'its program started again: filled again');
  assert.deepStrictEqual([tabStateOf('waiting', { programRuns: false }), tabStateOf('working', { programRuns: true }), tabStateOf('stopped', { programRuns: null }),
    tabStateOf('stopped', { running: false })], ['closedWaiting', 'working', 'stopped', 'closed'],
  'framed with its dot once its program stopped; filled while it runs or nothing says; framed for a conversation that did not open');
});

test('a running turn counts as its program running; a conversation that does not say, or none, is not known', () => {
  const snap = { activity: 'working' };
  const m = (c, s = snap) => ({ get: () => (c ? { conversation: c } : null), snapshot: () => s });
  assert.deepStrictEqual([programRunsOf(m({ runsNow: () => false }), 'x'), programRunsOf(m({ runsNow: () => false }, { activity: 'stopped' }), 'x'),
    programRunsOf(m({}), 'x'), programRunsOf(m(null), 'x'), programRunsOf(m({ runsNow: () => { throw new Error('gone'); } }, { activity: 'stopped' }), 'x')],
  [true, false, null, null, null]);
});

test('every engine\'s conversation says whether its program runs, among the fields the conversation host passes on', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, '..', f), 'utf8');
  assert.match(read('src/engines/claude/index.js'), /c\.runsNow = \(\) => c\.running\(\);[\s\S]{0,200}c\.remoteFields = \[[^\n]*'runsNow'\]/);
  assert.match(read('src/engines/codex/index.js'), /const REMOTE_FIELDS = Object\.freeze\(\['runsNow',/);
  assert.match(read('src/engines/codex/index.js'), /conv\.runsNow = \(\) => !!conv\._server && !conv\._server\.exited;/);
  for (const f of ['chat/src/opencode/index.js', 'chat/src/antigravity/handle.js']) {
    const src = read(f);
    assert.match(src, /remoteFields: \[[^\]]*'runsNow'\]/, `${f}: among its remoteFields`);
    assert.match(src, /runsNow\(\) \{ const p = proc; return !h\.disposed && !!p && !p\.conn\.closed && h\.loadedGen === p\.gen; \}/, `${f}: loaded on the program that runs`);
  }
  /* The window's wrapper of a conversation, which the session manager holds, passes it on. */
  const { withModelChoice } = require('../../src/host/model-choice');
  const program = { runs: true };
  const wrapped = withModelChoice({ on: () => () => {}, runsNow: () => program.runs }, { needsChoice: false, choose: async () => null, tell: () => {} });
  const seen = [wrapped.runsNow()];
  program.runs = false;
  seen.push(wrapped.runsNow());
  assert.deepStrictEqual(seen, [true, false], 'the wrapper the session manager holds answers runsNow() as its conversation does');
  const index = read('chat/index.js');
  assert.match(index, /const programRunsHere = \(id\) => programRunsOf\(manager, id\);/);
  assert.match(index, /const state = tabStateOf\(dotOf\(activity, planAsks\.asks\(s\)\), \{ running: s && s\.running, programRuns: id \? programRunsHere\(id\) : null \}\);/);
  assert.match(index, /const program = backend\.onDidChangeSessions\(\(e\) => \{ if \(!id \|\| !e \|\| !e\.sessionId \|\| e\.sessionId === id\) fn\(\); \}\);/,
    'the tab is drawn again as its engine tells of a change, its program starting or stopping among them');
});
