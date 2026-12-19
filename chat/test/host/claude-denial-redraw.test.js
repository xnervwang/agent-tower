// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat panel's part in three things a Claude Code page does as Claude Code's panel does:
 *  - a denial given with Esc says so to the conversation (byEscape), through the window's wrapper of the conversation,
 *    the conversation host's client and the host, as Claude Code's card tells its program;
 *  - a call stopped while its request waited is declined once the conversation is drawn again from its saved events
 *    (src/host/claude-drawn-again.js), as the panel reads it from the transcript, however the page got those events;
 *  - a request's diff in front of the active group that closes as the request is answered on the page gives the focus
 *    back to the page and its message box (ChatPanel.focusAfterDiff()).
 * The ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');
const { withModelChoice, allowExtras } = require('../../src/host/model-choice');
const { drawnAgain, stoppedBeforeRun } = require('../../src/host/claude-drawn-again');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const drain = () => new Promise((r) => setImmediate(r));
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), 'utf8');

/* A page of a conversation of `engine`, its answers recorded. */
function pageOf(engine, more = {}) {
  const panel = more.panel || createFakePanel();
  const asked = [];
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode: more.vscode || createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation,
    listModels: async () => [], respond: (...a) => { asked.push(a); }, now: () => 1000 });
  return { chat, panel, asked };
}

test('a deny given with Esc on a Claude Code page says so, and on any other page does not', async () => {
  const c = pageOf('claude');
  try {
    c.panel.fromPage({ type: 'ready' });
    c.panel.fromPage({ type: 'permission', requestId: 'req-e1', decision: 'deny', byEscape: true });
    c.panel.fromPage({ type: 'permission', requestId: 'req-e2', decision: 'deny' });
    c.panel.fromPage({ type: 'permission', requestId: 'req-e3', decision: 'allowOnce', byEscape: true });
    await drain();
    assert.deepEqual(c.asked, [['req-e1', 'deny', { byEscape: true }], ['req-e2', 'deny'], ['req-e3', 'allowOnce']], 'only a deny carries it');
  } finally { c.panel.dispose(); }
  const o = pageOf('opencode');
  try {
    o.panel.fromPage({ type: 'ready' });
    o.panel.fromPage({ type: 'permission', requestId: 'req-e4', decision: 'deny', byEscape: true });
    await drain();
    assert.deepEqual(o.asked, [['req-e4', 'deny']], 'an OpenCode page answers as before');
  } finally { o.panel.dispose(); }
});

test('the wrapper, the host client and the host hand byEscape on to the conversation', () => {
  assert.deepEqual(allowExtras({ byEscape: true }), { byEscape: true });
  assert.equal(allowExtras({ byEscape: 'yes' }), null);
  const answered = [];
  const inner = { on: () => () => {}, respondPermission: (...a) => { answered.push(a); return true; } };
  const f = withModelChoice(inner, { needsChoice: false, choose: async () => null, tell() {} });
  f.respond('req-w1', 'deny', { byEscape: true });
  f.respond('req-w2', 'deny', { message: 'Comments on the plan:\n[Re: "a"] b', byEscape: true });
  assert.deepEqual(answered, [['req-w1', 'deny', { byEscape: true }], ['req-w2', 'deny', { message: 'Comments on the plan:\n[Re: "a"] b', byEscape: true }]]);
  assert.match(read('src', 'agent-host', 'remote.js'), /const esc = message && typeof message === 'object' && message\.byEscape === true \? \{ byEscape: true \} : \{\};\n\s+giveAnswer\(requestId, 'respondPermission', \{ requestId, decision, \.\.\.words, \.\.\.input, \.\.\.place, \.\.\.read, \.\.\.esc \}\)/,
    'the client of the conversation host asks with it');
  assert.match(read('src', 'agent-host', 'remote.js'), /function giveAnswer\(requestId, method, params\) \{\n\s+answers\.set\(requestId, \{ method, params, sending: true \}\);\n\s+p\.ask\(method, params\)/,
    'and gives the host the answer as it is');
  assert.match(read('src', 'agent-host', 'host.js'), /const esc = p\.byEscape === true;\n\s+const more = input \|\| destination \|\| read \|\| esc \? \[\{[^\]]*\.\.\.\(esc \? \{ byEscape: true \} : \{\}\) \}\]/,
    'and the host answers the conversation with it');
  assert.match(read('chat', 'src', 'host', 'host-let-go.js'), /respondPermission: \['requestId', 'decision', 'message', 'input', 'destination', 'readToEnd', 'byEscape'\]/,
    'as does a tab that waits for the host to let go of the conversation');
  assert.match(read('chat', 'src', 'host', 'held-page.js'), /\.\.\.\(o\.byEscape === true \? \{ byEscape: true \} : \{\}\) \}\);/, 'and a page the host holds');
});

test('a call stopped while its request waited is declined once the conversation is drawn again', () => {
  const stopped = { type: 'toolResult', id: 'tu-s1', content: 'No.', isError: true, outcome: 'interrupted', beforeRun: true, at: 5 };
  const running = { type: 'toolResult', id: 'tu-s2', content: 'No.', isError: true, outcome: 'interrupted', at: 6 };
  const said = { type: 'toolResult', id: 'tu-s3', content: 'No.', isError: true, outcome: 'declined', reason: 'Use t2.', at: 7 };
  const list = [{ type: 'turnStart', turnId: 't1' }, stopped, running, said];
  assert.equal(stoppedBeforeRun(stopped), true);
  assert.equal(stoppedBeforeRun(running), false);
  const again = drawnAgain(list);
  assert.deepEqual(again[1], { type: 'toolResult', id: 'tu-s1', content: 'No.', isError: true, outcome: 'declined', at: 5 }, 'declined, without beforeRun');
  assert.equal(again[2], running, 'a call stopped while it ran stays stopped');
  assert.equal(again[3], said);
  assert.equal(stopped.outcome, 'interrupted', 'the saved event is left as it was');
  const plain = [running, said];
  assert.equal(drawnAgain(plain), plain, 'a list without one is the same list');
  assert.deepEqual(drawnAgain(null), []);
});

test('a Claude Code page draws such a call declined from its saved events; an OpenCode page as they are', () => {
  const events = [
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'tu-r1', name: 'Bash', input: { command: 'mkdir -p notes/h1' }, at: 2 },
    { type: 'toolResult', id: 'tu-r1', content: 'No.', isError: true, outcome: 'interrupted', beforeRun: true, at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 4 },
  ];
  const outcomeOf = (chat) => { const it = chat.state.items.find((x) => x.kind === 'tool' && x.toolId === 'tu-r1'); return it ? [it.outcome, it.beforeRun === true] : null; };
  const c = pageOf('claude');
  try {
    c.chat.replay(events);
    assert.deepEqual(outcomeOf(c.chat), ['declined', false], 'a tab opened again says Declined');
    c.chat.replaceHistory(events);
    assert.deepEqual(outcomeOf(c.chat), ['declined', false], 'and so does a page the host gives the events anew');
  } finally { c.panel.dispose(); }
  const live = pageOf('claude');
  try {
    for (const ev of events) live.chat.dispatch(ev);
    assert.deepEqual(outcomeOf(live.chat), ['interrupted', true], 'the page that saw the turn stopped says Interrupted');
  } finally { live.panel.dispose(); }
  const o = pageOf('opencode');
  try {
    o.chat.replay(events);
    assert.deepEqual(outcomeOf(o.chat), ['interrupted', true], 'an OpenCode page draws its events as they are');
  } finally { o.panel.dispose(); }
});

/* A vscode with tab groups: `groups` [{ viewColumn, isActive, tabs: [{ chat?, diff?, isActive }] }]. */
function withGroups(groups) {
  const vscode = createFakeVscode();
  class TabInputCustom { constructor(viewType) { this.viewType = viewType; } }
  vscode.TabInputCustom = TabInputCustom;
  const all = groups.map((g) => ({ ...g, tabs: g.tabs.map((t) => ({ ...t, input: t.chat ? new TabInputCustom('agentTower.chat.chat') : { kind: 'text' } })) }));
  for (const g of all) { g.activeTab = g.tabs.find((t) => t.isActive) || null; for (const t of g.tabs) t.group = g; }
  vscode.window.tabGroups = { all, get activeTabGroup() { return all.find((g) => g.isActive) || null; } };
  return vscode;
}
function panelAt(viewColumn) {
  const panel = createFakePanel();
  panel.viewColumn = viewColumn;
  panel.revealed = [];
  panel.reveal = (column, preserveFocus) => { panel.revealed.push([column, preserveFocus]); };
  return panel;
}

test('a request diff in front that closes gives the focus back to the Claude Code page in front of the active group', () => {
  const focusAt = (engine, groups, column = 1) => {
    const panel = panelAt(column);
    const { chat } = pageOf(engine, { vscode: withGroups(groups), panel });
    try {
      panel.fromPage({ type: 'ready' });
      panel.posted.length = 0;
      chat.focusAfterDiff();
      return { revealed: panel.revealed, focus: panel.posted.filter((m) => m.type === 'focus').length };
    } finally { panel.dispose(); }
  };
  const chatInFront = [{ viewColumn: 1, isActive: true, tabs: [{ chat: true, isActive: true }] }];
  assert.deepEqual(focusAt('claude', chatInFront), { revealed: [[1, false]], focus: 1 }, 'the page takes the focus, into its message box');
  assert.deepEqual(focusAt('claude', [{ viewColumn: 1, isActive: true, tabs: [{ chat: true }, { isActive: true }] }]), { revealed: [], focus: 0 }, 'not with another tab in front of its group');
  assert.deepEqual(focusAt('claude', [{ viewColumn: 1, isActive: false, tabs: [{ chat: true, isActive: true }] }, { viewColumn: 2, isActive: true, tabs: [{ isActive: true }] }]),
    { revealed: [], focus: 0 }, 'nor while another group is the active one');
  assert.deepEqual(focusAt('opencode', chatInFront), { revealed: [], focus: 0 }, 'an OpenCode page leaves the focus where it is');
  const src = read('chat', 'src', 'ui', 'chat-panel.js');
  assert.match(src, /const inFront = !!panel && tabs\.some\(\(t\) => t\.isActive && t\.group && t\.group\.isActive\);\n\s+Promise\.resolve\(vscode\.window\.tabGroups\.close\(tabs, true\)\)\.then\(\(\) => \{ if \(inFront\) panel\.focusAfterDiff\(\); \}\)/,
    'the focus goes back only from a diff in front of the active group, once it has closed');
  assert.match(src, /if \(ev && ev\.type === 'permissionSettled'\) forgetDiffs\(this, ev\.requestId, undefined, true\);/, 'when its request is answered');
  assert.match(src, /if \(ev && ev\.type === 'turnEnd'\) forgetDiffs\(this, undefined, this\.state\.pending, true\);/, 'or its turn ends');
  assert.match(src, /if \(open && !openDiffs\.has\(right\.path\)\) \{ closeDiffTabs\(\[right\.path\], this\); return; \}/, 'and when it was answered while its tab opened');
  assert.match(src, /answeredInDiff\.add\(key\);/, 'not when it was answered in the diff\'s own title bar');
});
