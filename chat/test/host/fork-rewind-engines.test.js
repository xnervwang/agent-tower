// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Forking and rewinding Claude Code and Codex conversations from the chat pages: the rewind's confirmation for an
 * engine that rewinds the conversation only (src/host/rewind.js), Fork Conversation on those engines' rows of the
 * session list (src/host/engine-source.js), and /fork with the words typed after it (index.js forkWithWords).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const rewind = require('../../src/host/rewind');
const { registerAll } = require('../../src/host/engine-source');

const CX = '01a30000-0000-7000-8000-0000000f0001';
const CX_CHILD = '01a30000-0000-7000-8000-0000000f0002';
const CC = 'c1a0f000-1111-4222-8333-44445555f001';

test('a rewind of the conversation only says the files stay, with none of OpenCode\'s words', () => {
  const ask = rewind.confirmation({ messageId: 'm1', tracked: false, files: [], conversationOnly: true });
  assert.equal(ask.message, 'Rewind the conversation to before this message?');
  assert.match(ask.detail, /^This message and all messages after it will be removed from the conversation\./);
  assert.match(ask.detail, /Only the conversation is rewound: files changed after this message stay as they are now\./);
  assert.doesNotMatch(ask.detail, /OpenCode|git repository|experimental|snapshots/);
});

test('OpenCode\'s rewind keeps its own words', () => {
  const plain = rewind.confirmation({ messageId: 'm1', tracked: false, files: [] });
  assert.match(plain.detail, /not a git repository, so OpenCode keeps no snapshots/);
  assert.match(plain.detail, /Rewinding is experimental in OpenCode\./);
  const restored = rewind.confirmation({ messageId: 'm1', tracked: true, files: [{ file: 'a.js', status: 'modified', additions: 1, deletions: 2 }] });
  assert.match(restored.detail, /a\.js: changed back \(\+1 -2\)/);
});

function sources(t, { fork, canFork = () => true }) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fork-rows-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const rows = [
    { id: CX, title: 'Parser', cwd: '/w', createdAt: 1, lastActiveAt: 900, status: 'idle', kind: 'user', engine: 'codex' },
    { id: CX_CHILD, title: 'Hubble', cwd: '/w', createdAt: 1, lastActiveAt: 800, status: 'idle', kind: 'subagent', parentId: CX, engine: 'codex' },
    { id: CC, title: 'Claude', cwd: '/w', createdAt: 1, lastActiveAt: 700, status: 'idle', engine: 'claude' },
  ];
  const engines = { [CX]: 'codex', [CX_CHILD]: 'codex', [CC]: 'claude' };
  const backend = { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => engines[id] || '', engine: () => null,
    engines: () => [], canFork };
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {},
    env: {}, home, ...(fork ? { fork } : {}) });
  t.after(() => all.dispose());
  return { codex: regs.find((s) => s.id === 'codex'), claude: regs.find((s) => s.id === 'claude-code') };
}

test('Claude Code and Codex rows offer Fork Conversation, a subagent\'s none, and it forks through the page', async (t) => {
  const forked = [];
  const { codex, claude } = sources(t, { fork: async (id) => { forked.push(id); return true; } });
  assert.deepEqual(codex.sessionActions.own, [{ id: 'fork', title: 'Fork Conversation' }, { id: 'goal.pause', title: 'Pause Goal' },
    { id: 'goal.resume', title: 'Resume Goal' }, { id: 'goal.clear', title: 'Clear Goal' }]);
  assert.deepEqual(claude.sessionActions.own, [{ id: 'fork', title: 'Fork Conversation' }]);
  const cx = (await codex.listSessions({ folders: ['/w'] })).sessions;
  const cc = (await claude.listSessions({ folders: ['/w'] })).sessions;
  assert.deepEqual(cx.map((s) => [s.sessionId, s.actions]), [[CX, ['fork']], [CX_CHILD, undefined]]);
  assert.deepEqual(cc.map((s) => [s.sessionId, s.actions]), [[CC, ['fork']]]);
  assert.deepEqual((await claude.runSessionAction('fork', [CC], {})).results, [{ sessionId: CC, outcome: 'done', reason: '' }]);
  assert.deepEqual((await codex.runSessionAction('fork', [CX], {})).results, [{ sessionId: CX, outcome: 'done', reason: '' }]);
  assert.deepEqual(forked, [CC, CX]);
  assert.equal((await codex.runSessionAction('fork', [CC], {})).results[0].outcome, 'refused', 'another agent\'s conversation is refused');
});

test('without the page\'s fork, or when the engine cannot fork, no row offers it', async (t) => {
  const { codex } = sources(t, {});
  assert.deepEqual(codex.sessionActions.own.map((a) => a.id), ['goal.pause', 'goal.resume', 'goal.clear']);
  assert.equal((await codex.listSessions({ folders: ['/w'] })).sessions[0].actions, undefined);
  const forked = [];
  const { claude } = sources(t, { fork: async (id) => { forked.push(id); return true; }, canFork: () => false });
  assert.equal((await claude.listSessions({ folders: ['/w'] })).sessions[0].actions, undefined);
  assert.deepEqual((await claude.runSessionAction('fork', [CC], {})).results, [{ sessionId: CC, outcome: 'refused', reason: 'Claude Code cannot fork this conversation from here' }]);
  assert.deepEqual(forked, []);
});

test('/fork is offered with words, puts them in the copy\'s box, and the rewind says the conversation alone for Claude Code and Codex', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(src, /list\.push\(\{ name: 'fork', description: 'Continue this session in a copy of it', icon: 'repo-forked', args: true \}\)/);
  assert.match(src, /if \(name === 'fork'\) return forkWithWords\(entry\.id, typeof text === 'string' \? text : '', panel\.inSidebar === true && conv\.engine !== 'codex' \? 'sidebar' : 'tab'\);/);
  const send = src.slice(src.indexOf('async function forkWithWords'), src.indexOf('function engineLabel'));
  assert.match(send, /const f = await forkWhole\(id, where, String\(words \|\| ''\)\.trim\(\)\);/);
  assert.doesNotMatch(send, /deliverHere\(/, 'the words are not sent: Claude Code\'s panel leaves them in the copy\'s box');
  const whole = src.slice(src.indexOf('async function forkWhole'), src.indexOf('const NOTHING_TO_FORK'));
  assert.match(whole, /if \(draft\) drafts\.set\(f\.id, draft\);\n {4}return \{ id: f\.id, opened: \(await openSession\(f\.id, where\)\) === true \};/,
    'set before the copy opens, so its page starts with them in its box');
  /* An engine without rewindModes() rewinds the conversation alone (the router's ['conversation']), and its confirmation
     says so. */
  assert.match(src, /const mode = modes\[0\] \|\| 'conversation';/);
  assert.match(src, /rewinding\.confirmation\(mode === 'conversation' \? \{ \.\.\.staged, conversationOnly: true \} : staged\)/);
});
