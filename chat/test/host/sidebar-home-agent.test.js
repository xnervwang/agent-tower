// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which agent the sidebar's home page is for, as the page shows it (src/host/chat-sidebar.js): Chats starts each row
 * with its agent's letter icon once another agent's conversation is among them, as a new conversation's Recent
 * sessions does (media/chat.js paintRecent), and a screen reader is told the agent of another agent's row; another
 * agent's message box says whom it asks in the words that agent's conversation page uses (src/ui/agent-marks.js
 * askWords), where Codex's home page keeps Codex's own. The page gets both without loading the chat page's code.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const sidebarMod = require('../../src/host/chat-sidebar');
const marksMod = require('../../src/ui/agent-marks');
const { Doc, parse } = require('../ui/home-dom.js');

const SOURCES = [{ id: 'codex', label: 'Codex' }, { id: 'claude-code', label: 'Claude Code' }, { id: 'opencode', label: 'OpenCode' }];
const row = (key, s, o = {}) => ({ key, s, id: key, title: 'T ' + key, time: '2m', hover: 'H ' + key, ...o });

test('each row of Chats names its agent by its source, and the rows are marked once another agent\'s is among them', () => {
  const mixed = sidebarMod.homeChats({ rows: [row('o1', 'opencode'), row('a1', 'claude-code'), row('o2', 'opencode')], sources: SOURCES, total: 3 },
    { codex: false, recent: 3, agent: 'OpenCode' });
  assert.deepEqual(mixed.rows.map((r) => [r.key, r.agent, r.other]), [['o1', 'OpenCode', false], ['a1', 'Claude Code', true], ['o2', 'OpenCode', false]]);
  assert.equal(mixed.mixed, true);
  const own = sidebarMod.homeChats({ rows: [row('o1', 'opencode'), row('o2', 'opencode')], sources: SOURCES }, { codex: false, recent: 3, agent: 'OpenCode' });
  assert.equal(own.mixed, false, 'all the home agent\'s: no marks');
  assert.deepEqual(own.rows.map((r) => r.other), [false, false]);
  const codex = sidebarMod.homeChats({ rows: [row('c1', 'codex', { createdAt: 1 }), row('a1', 'claude-code')], sources: SOURCES }, { codex: true, recent: 3, agent: 'Codex' });
  assert.deepEqual(codex.rows.map((r) => [r.key, r.agent]), [['c1', 'Codex']]);
  assert.equal(codex.mixed, false, 'Codex\'s Chats lists Codex\'s alone');
});

test('the home page holds the letter icons a new conversation\'s Recent sessions starts its rows with, for every agent', () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  const t = /<template id="agentMarks">([\s\S]*?)<\/template>/.exec(html);
  assert.ok(t, 'a template of marks');
  assert.equal(t[1], marksMod.rowMarkSet(), 'the marks of a new conversation page\'s rows');
  for (const name of ['Claude Code', 'Codex', 'OpenCode', 'Antigravity']) assert.ok(t[1].includes(`data-agent="${name}"`), name);
  assert.match(html, /#rows \.recent-mark \{ flex: none; width: 14px; height: 14px; align-self: center; \}/, 'drawn 14px, centred on the row');
  assert.match(html, /body\.vscode-dark \.mark-light, body\.vscode-high-contrast:not\(\.vscode-high-contrast-light\) \.mark-light,\s*body:not\(\.vscode-dark\):not\(\.vscode-high-contrast\) \.mark-dark, body\.vscode-high-contrast-light \.mark-dark \{ display: none; \}/,
    'a mark with a drawing for each theme shows the theme\'s');
  assert.ok(html.includes(`const homeRow = ${sidebarMod.homeRow.toString()};`), 'rows drawn by homeRow, embedded by its source');
});

test('a row of Chats starts with its agent\'s mark where one is given, and names another agent\'s for a screen reader', () => {
  const doc = new Doc();
  const mark = () => parse(doc, '<svg data-agent="Claude Code" class="recent-mark"></svg>')[0];
  const other = sidebarMod.homeRow(doc, { key: 'a1', title: 'Fix it', hover: 'Fix it', time: '2m', mark: '', agent: 'Claude Code', other: true }, mark());
  assert.deepEqual(other.children.map((c) => c.getAttribute('class')), ['recent-mark', 'home-title', 'home-time']);
  assert.equal(other.getAttribute('aria-label'), 'Fix it, Claude Code, 2m');
  assert.equal(other.getAttribute('data-agent'), 'Claude Code', 'the row says its agent');
  const mine = sidebarMod.homeRow(doc, { key: 'o1', title: 'Plan', hover: 'Plan', time: '', mark: 'running', agent: 'OpenCode', other: false }, mark());
  assert.equal(mine.getAttribute('aria-label'), 'Plan, Running');
  const bare = sidebarMod.homeRow(doc, { key: 'o2', title: 'Plan', hover: 'Plan', time: '3m', mark: '', agent: 'OpenCode', other: false }, null);
  assert.deepEqual(bare.children.map((c) => c.getAttribute('class')), ['home-title', 'home-time']);
  assert.equal(bare.getAttribute('aria-label'), null, 'unmarked rows read as before');
});

test('another agent\'s home page asks in the words of that agent\'s conversation page; Codex\'s keeps its own', () => {
  assert.equal(marksMod.askWords('claude', 'Claude Code'), 'Ask Claude');
  assert.equal(marksMod.askWords('opencode', 'OpenCode'), 'Ask OpenCode');
  assert.equal(marksMod.askWords('antigravity', 'Antigravity'), 'Ask Antigravity');
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' }, 0, undefined, null, null, 'Ask OpenCode');
  assert.match(html, /<textarea id="homeInput" rows="3" placeholder="Ask OpenCode" aria-label="Ask OpenCode"><\/textarea>/);
  const plain = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' });
  assert.match(plain, /<textarea id="homeInput" rows="3" placeholder="Do anything" aria-label="Do anything"><\/textarea>/);
});

/* The sidebar with its view resolved, New Conversation starting `engine`, and no Codex home page. */
const settle = () => new Promise((r) => setTimeout(r, 20));
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}
function make(engine) {
  const posts = [];
  const conf = new Emitter();
  const vscode = {
    version: '1.110.0', EventEmitter: Emitter,
    commands: { executeCommand: async () => {} }, env: { openExternal: async () => {} }, Uri: { parse: (s) => s },
    window: { showOpenDialog: async () => [] },
    workspace: { workspaceFolders: [{ uri: { fsPath: '/w' } }], onDidChangeConfiguration: conf.event },
  };
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }) },
    onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null,
    start: () => {}, home: async () => null, standby: { engine: () => engine, start: async () => null },
    history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: () => ({ dispose() {} }) } });
  s.provider.resolveWebviewView(view);
  return { view, posts };
}

test('the home page of the agent New Conversation starts says whom it asks, from its first drawing on', async () => {
  for (const [engine, agent, ask] of [['opencode', 'OpenCode', 'Ask OpenCode'], ['claude', 'Claude Code', 'Ask Claude'], ['codex', 'Codex', 'Do anything']]) {
    const h = make(engine);
    await settle();
    const said = h.posts.filter((m) => m.type === 'homeCodex');
    assert.deepEqual(said[said.length - 1], { type: 'homeCodex', on: false, agent, ask }, engine);
    if (/id="homeInput"/.test(h.view.webview.html)) assert.ok(h.view.webview.html.includes(`placeholder="${ask}" aria-label="${ask}"`), `${engine}: the page drawn with its words`);
  }
});

test('drawing the home page loads none of the chat page\'s code', async () => {
  const h = make('opencode');
  await settle();
  assert.ok(/id="homeInput"/.test(h.view.webview.html), 'the home page is drawn');
  assert.ok(!Object.keys(require.cache).some((f) => f.replace(/\\/g, '/').endsWith('src/ui/chat-panel.js')), 'src/ui/chat-panel.js is not loaded');
});
