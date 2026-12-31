// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An export of a long conversation has every turn of it, the earliest too, though its page keeps only the latest
 * (src/host/turn-pages.js), as Claude Code's panel has its program export the session whole and Codex's panel reads the
 * whole conversation before Copy as Markdown: the chat panel's wholeEvents() and wholeItems() (src/ui/chat-panel.js) put
 * the turns it holds back in front of its view's events, then the engine's earlier turns, from history({ before }) a
 * page at a time or, for Codex, from its engine's readHistory() whole, and change nothing of the view, the turns held or
 * the page's Show older messages; the page's Copy as Markdown of the conversation and every agent's /export and Export
 * session are made from them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pages = require('../../src/host/turn-pages');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { historyFor } = require('../../src/host/history');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const users = (items) => items.filter((i) => i.kind === 'user').map((i) => i.text);
const resets = (panel) => panel.posted.filter((m) => m.type === 'reset');

/* A short turn: its message, a reply and what it cost: three rows. */
function turn(n) {
  const at = 1000000 + n * 100;
  return [
    { type: 'turnStart', turnId: `t${n}`, at },
    { type: 'userMessage', text: `message ${n}`, at },
    { type: 'text', delta: `reply ${n}`, at: at + 1 },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.5, at: at + 2 },
    { type: 'turnEnd', turnId: `t${n}`, reason: 'endTurn', at: at + 3 },
  ];
}
const turns = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(...turn(n)); return out; };
const numbered = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `message ${from + i}`);

/* A panel over a conversation of `engine` given `events` as its tab opens, with history({ before }) from `older` and
   the chat panel's wholeHistory from `whole` when given. */
function setup(events, { engine = 'claude', older = null, whole = null } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const asked = [];
  if (older) conversation.history = async (o) => { asked.push(o && o.before); return older(o && o.before); };
  const wholeRead = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {},
    ...(whole ? { wholeHistory: async () => { wholeRead.push(true); return whole(); } } : {}) });
  chat.replay(historyFor(events).events);
  panel.fromPage({ type: 'ready' });
  const live = (evs) => { for (const ev of evs) conversation.emit(ev); };
  return { vscode, panel, chat, conversation, asked, wholeRead, live };
}

test('a long replay drawn from its latest rows: the whole export has every turn, from the first, and the view, the turns held and the page stay as they were', async () => {
  for (const engine of ['claude', 'opencode', 'antigravity']) {
    const { panel, chat } = setup(turns(1, 400), { engine });
    const held = chat.olderHeld;
    const shown = chat.state.items.length;
    const events = chat.events;
    assert.ok(held && users(chat.state.items)[0] !== 'message 1', `${engine}: the page keeps only the latest turns`);
    const sent = resets(panel).length;
    const w = await chat.wholeItems();
    assert.deepEqual(users(w.items), numbered(1, 400), `${engine}: every message, the first one too`);
    assert.equal(w.whole, true);
    await settle();
    assert.deepEqual([chat.olderHeld, chat.state.items.length, chat.events, resets(panel).length], [held, shown, events, sent],
      `${engine}: the view, its events and the turns held are as they were, and the page is sent nothing`);
    const first = users(chat.state.items)[0];
    await chat.loadEarlier();
    assert.notEqual(users(chat.state.items)[0], first, `${engine}: Show older messages still brings the turns held`);
  }
});

test('an engine\'s replay that begins with its own earlierHistory event: the turns before it come from history({ before }) a page at a time, to the start', async () => {
  for (const engine of ['opencode', 'antigravity', 'claude']) {
    const all = turns(1, 700);
    const { chat, asked } = setup(pages.historyPage(all), { engine, older: (before) => pages.historyPage(all, { before }) });
    assert.equal(users(chat.state.items)[0] === 'message 1', false);
    const w = await chat.wholeItems();
    assert.deepEqual(users(w.items), numbered(1, 700), `${engine}: every message once, in order`);
    assert.equal(w.whole, true);
    assert.ok(asked.length > 1, `${engine}: ${asked.length} pages read`);
    const first = users(chat.state.items)[0];
    await chat.loadEarlier();
    assert.notEqual(users(chat.state.items)[0], first, `${engine}: the page's Show older messages reads them again as before`);
  }
});

test('a Codex conversation is read whole with its engine\'s readHistory, never a page of history({ before }), whose turns its engine gives once', async () => {
  const replay = [{ type: 'earlierHistory', before: 100 }, ...turns(101, 300)];
  const older = (before) => (before === 100 ? turns(1, 100) : []);
  const s = setup(replay, { engine: 'codex', older, whole: () => turns(1, 300) });
  const w = await s.chat.wholeItems();
  assert.deepEqual([users(w.items), w.whole, s.asked, s.wholeRead.length], [numbered(1, 300), true, [], 1]);
  await s.chat.loadEarlier();
  assert.deepEqual([s.asked, users(s.chat.state.items)[0]], [[100], 'message 1'], 'the page still gets the turns before its own first from history({ before })');
  const none = setup(replay, { engine: 'codex', older });
  const part = await none.chat.wholeItems();
  assert.deepEqual([users(part.items)[0], part.whole, none.asked], ['message 101', false, []], 'without the engine\'s whole read, the turns it has and no more, said to be partial');
  const failed = setup(replay, { engine: 'codex', older, whole: () => { throw new Error('thread/read failed'); } });
  assert.equal((await failed.chat.wholeItems()).whole, false, 'nor when the read fails');
});

test('a tab kept open whose earliest turns went back behind Show older messages: they are in the export', async () => {
  const { chat, live } = setup(turns(1, 190), { engine: 'claude' });
  assert.equal(chat.olderHeld, null, 'the replay fits whole');
  live(turns(191, 240));
  await settle();
  assert.ok(chat.olderHeld && users(chat.state.items)[0] !== 'message 1', 'the turns past the cap went back');
  const w = await chat.wholeItems();
  assert.deepEqual([users(w.items), w.whole], [numbered(1, 240), true]);
});

test('Copy as Markdown of the conversation from the page is made in the host from every turn: in Codex\'s page\'s form on a Codex page, else your messages and the replies', async () => {
  const cx = setup([{ type: 'earlierHistory', before: 100 }, ...turns(101, 300)], { engine: 'codex', older: () => [], whole: () => turns(1, 300) });
  cx.panel.fromPage({ type: 'copyConversation', tag: 'markdown' });
  for (let i = 0; i < 100 && !cx.panel.posted.some((m) => m.type === 'copied'); i++) await settle(5);
  const text = cx.vscode.rec.clipboard;
  assert.match(text, /^# /, 'Codex\'s heading first');
  assert.ok(text.includes('> message 1\n') && text.includes('> message 300\n'), 'each message quoted, the first and the last');
  assert.deepEqual(cx.panel.posted.filter((m) => m.type === 'copied').map(({ now, ...m }) => m), [{ type: 'copied', tag: 'markdown', ok: true }], 'answered under its tag');
  const cl = setup(turns(1, 400), { engine: 'opencode' });
  cl.panel.fromPage({ type: 'copyConversation' });
  for (let i = 0; i < 100 && !cl.panel.posted.some((m) => m.type === 'copied'); i++) await settle(5);
  assert.ok(cl.vscode.rec.clipboard.startsWith('## You\n\nmessage 1\n\n## OpenCode\n\nreply 1\n\n## You\n\nmessage 2'), 'from the first turn');
  assert.ok(cl.vscode.rec.clipboard.endsWith('## You\n\nmessage 400\n\n## OpenCode\n\nreply 400'), 'to the last');
});

test('every whole-conversation export is made from wholeItems(): /export, Export session, Copy as Markdown; the page no longer writes one from its rows', () => {
  const HOST = read('index.js');
  assert.match(HOST, /const exportConversation = async \(file\) => \{\n\s*const title = [^\n]*\n\s*const \{ items \} = await chat\.wholeItems\(\);\n\s*const md = `# \$\{title\}\\n\\n\$\{PAGE\.conversationMarkdown\(items, /,
    'a Codex or Antigravity conversation\'s /export');
  assert.match(HOST, /createClaudeExtras\(\{[\s\S]*?wholeItems: \(\) => chat\.wholeItems\(\), hasRows: \(\) => chat\.hasRows\(\) \}\) : null;/, 'a Claude Code page\'s Export session');
  assert.match(HOST, /createSessionExport\(\{ vscode,\n[^\n]*wholeItems: \(\) => chat\.wholeItems\(\),/, 'an OpenCode page\'s');
  assert.match(HOST, /wholeHistory: conv\.engine === 'codex' \? \(\) => \{\n\s*const e = backend\.engine\('codex'\);\n\s*return e && typeof e\.readHistory === 'function' \? e\.readHistory\(conv\.id\) : Promise\.resolve\(\[\]\);/,
    'a Codex conversation read whole by its engine');
  const PAGE_JS = chatText.script();
  assert.match(PAGE_JS, /if \(what === 'conv-md'\) \{ api\.postMessage\(\{ type: 'copyConversation' \}\); return; \}/, 'the Copy menu\'s conversation');
  assert.doesNotMatch(PAGE_JS, /function convMarkdown\(|ordered\.map\(\(e\) => e\.item\), head: \(\) => head/, 'no export from the page\'s rows');
  assert.match(read('media', 'codex-chrome.js'), /else if \(r\.id === 'markdown'\) api\.postMessage\(\{ type: 'copyConversation', tag: 'markdown' \}\);/, 'a Codex page\'s header');
});
