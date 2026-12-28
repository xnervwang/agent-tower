// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's words and page attributes that name each of the four agents: the banner of a conversation another
 * program has open, and the agent a chat page is drawn for (its body's data-agent). Each table behind them is made from
 * src/engines/registry.js; these are the values each gave when it was written out by hand.
 *
 * And what the window shows for an engine none of the agents is: no logo or tab icon, and neutral words in place of an
 * agent's name (src/host/agent-words.js), which chat/index.js takes where it names a conversation's agent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fake = require('./fake-vscode');

fake.install(fake.create().vscode);
const { heldText } = require('../../src/host/chat-editor');
const { createHeldPage } = require('../../src/host/held-page');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const FOUR = ['opencode', 'claude', 'codex', 'antigravity'];
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

test("a conversation another program has open is named for its agent's program, and for any program when its agent is not known", () => {
  assert.deepEqual([...FOUR, 'nope', undefined].map((e) => heldText('', e)), ['Open in another OpenCode process.', 'Open in another Claude Code process.',
    'This is open in another app\nClose it there to continue here.', 'Open in another Antigravity process.', 'Open in another program.', 'Open in another program.']);
});

test("a chat page is drawn for its agent, Antigravity's on a page of its own, and for any other on OpenCode's", async () => {
  const got = [];
  for (const engine of [...FOUR, 'nope']) {
    const vscode = createFakeVscode();
    const made = [];
    const engines = Object.fromEntries([...FOUR, 'nope'].map((e) => [e, { readHistory: async () => [] }]));
    const heldPage = createHeldPage({
      backend: { engine: (e) => engines[e] || null, engineOf: () => engine },
      folderOf: () => '/work/proj',
      makePanel: (opts) => { const c = new ChatPanel({ ...opts, vscode, extensionUri: Uri.file(ROOT) }); made.push(c); return c; },
      log: () => {},
    });
    const panel = createFakePanel();
    const view = heldPage(panel, { sessionId: `s-${engine}`, engine, banner: { text: 'held', retry: false }, retry: () => {} });
    await settle();
    got.push([engine, view ? (/<body data-agent="([^"]*)"/.exec(panel.webview.html) || [])[1] : '(no page)']);
    for (const c of made) { try { c.dispose(); } catch (_) { /* gone */ } }
  }
  assert.deepEqual(got, [['opencode', 'OpenCode'], ['claude', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Antigravity'], ['nope', 'OpenCode']]);
});

test("no logo or tab icon is drawn for an engine none of the agents is; OpenCode's when no engine is named, the chat pages' own source's", () => {
  const os = require('os');
  const fs = require('fs');
  const { logoFiles, tabIconSets } = require('../../src/host/logo');
  const base = (f) => (f ? [path.basename(f.light), path.basename(f.dark)] : null);
  assert.deepEqual([base(logoFiles(ROOT)), base(logoFiles(ROOT, 'opencode')), logoFiles(ROOT, ''), logoFiles(ROOT, 'nope')],
    [['opencode-light.svg', 'opencode-dark.svg'], ['opencode-light.svg', 'opencode-dark.svg'], null, null]);
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-engine-icons-'));
  try {
    const iconSetOf = tabIconSets({ extensionPath: ROOT, storageDir: storage, uri: (f) => f });
    assert.deepEqual([iconSetOf(''), iconSetOf('nope'), !!iconSetOf('claude')], [null, null, true]);
  } finally { fs.rmSync(storage, { recursive: true, force: true }); }
});

test("the window's words name the conversation's agent, and are neutral for an engine none of them is", () => {
  const w = require('../../src/host/agent-words');
  const all = [...FOUR, 'nope', undefined, ''];
  assert.deepEqual(all.map(w.agentName), ['OpenCode', 'Claude Code', 'Codex', 'Antigravity', '', '', '']);
  assert.deepEqual(all.map(w.agentOrThis), ['OpenCode', 'Claude Code', 'Codex', 'Antigravity', 'This agent', 'This agent', 'This agent']);
  assert.deepEqual(all.map(w.exportAgent), ['OpenCode', 'Claude Code', 'Codex', 'Antigravity', 'Agent', 'Agent', 'Agent']);
  assert.deepEqual(['claude', 'nope'].map(w.newConversation), ['Start a new Claude Code conversation', 'Start a new conversation']);
  assert.deepEqual(['opencode', 'nope'].map(w.startingConversation), ['Starting a new OpenCode conversation', 'Starting a new conversation']);
  assert.deepEqual(all.map(w.instructionsName), ['AGENTS.md', 'CLAUDE.md', 'AGENTS.md', 'GEMINI.md', 'instructions file', 'instructions file', 'instructions file']);
});

test('chat/index.js takes those words from src/host/agent-words.js where it names a conversation\'s agent', () => {
  const index = require('fs').readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  for (const [where, call] of [
    ['the exported transcript', /PAGE\.conversationMarkdown\(chat\.state\.items, agentWords\.exportAgent\(conv\.engine\)\)/],
    ['the page menu\'s /new', /description: codex \? 'Start a blank chat in the same workspace' : agentWords\.newConversation\(engine\)/],
    ['the instructions entry', /description: `Open this folder's \$\{agentWords\.instructionsName\(engine\)\}, made empty if there is none`/],
    ['the refusals and failures', /function engineLabel\(id\) \{\n\s*return agentWords\.agentOrThis\(backend\.engineOf\(id\)\);/],
    ['the status bar while a conversation starts', /title: agentWords\.startingConversation\(engine\) \}/],
    ['the empty page\'s recent conversations', /agent: agentWords\.agentName\(r\.engine\), at: r\.lastActiveAt \|\| 0,/],
  ]) assert.match(index, call, where);
  assert.doesNotMatch(index, /AGENTS\.opencode|INSTRUCTIONS\.opencode|\|\| 'OpenCode'/, 'and none of them falls back on OpenCode');
});
