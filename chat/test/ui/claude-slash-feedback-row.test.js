// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows of a Claude Code page's command menu for reporting a problem and for Thinking, as Claude Code's panel lists
 * them: Report a problem under Support and /feedback under Slash commands, both opening the same box; /bug, which opens
 * it too, only once words are typed after the slash, the window and the page keeping the host's `filterOnly` for it
 * (src/ui/chat-panel.js postCommands(), media/chat.js pageCommands()). Either row picked with Enter or a click opens
 * the box at once, as the panel runs them (media/page-extras.js runsWhenPicked). Thinking is a
 * switch of the Model section whenever the conversation offers it; the page's model menu draws it only where the
 * conversation marks it `modelMenu` (src/engines/claude/conversation.js options()). An OpenCode page keeps one row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const X = require('../../media/page-extras.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The host's commands for reporting a problem, as src/host/claude-extras.js pageCommands() gives them. */
const OWN = [
  { name: 'feedback', description: 'Send feedback to Anthropic or report a bug', over: true, args: true },
  { name: 'bug', description: 'Send feedback to Anthropic or report a bug', over: true, args: true, filterOnly: true },
];
const rows = (q, agentName = 'Claude Code', afterSlash = false) => C.slashItems([], OWN, q, { agentName, afterSlash })
  .map((i) => `${i.section}: ${i.action ? i.label : `/${i.name}`}`);

test('with the slash alone, /feedback is under Slash commands beside Report a problem under Support, and /bug is not listed', () => {
  const all = rows('');
  assert.ok(all.includes('Slash Commands: /feedback'), JSON.stringify(all));
  assert.ok(all.includes('Support: Report a problem'), JSON.stringify(all));
  assert.ok(!all.includes('Slash Commands: /bug'), JSON.stringify(all));
  const fb = C.slashItems([], OWN, '', { agentName: 'Claude Code' }).filter((i) => i.name === 'feedback');
  assert.deepEqual(fb.map((i) => [i.section, i.page, i.action || '']), [['Slash Commands', true, ''], ['Support', true, 'report-problem']],
    "both rows run the host's /feedback, the one under Slash commands as a slash command");
});

test('/bug is listed once words are typed, and /feedback by its name', () => {
  assert.ok(rows('bu', 'Claude Code', true).includes('Slash Commands: /bug'), JSON.stringify(rows('bu', 'Claude Code', true)));
  const feed = rows('feed', 'Claude Code', true);
  assert.equal(feed[0], 'Slash Commands: /feedback', JSON.stringify(feed));
  assert.ok(!feed.includes('Support: Report a problem'), 'typed after the slash, Report a problem is left out as before');
});

test('an OpenCode page keeps a single /feedback row', () => {
  assert.equal(rows('', 'OpenCode').filter((r) => r.endsWith('/feedback')).length, 1);
});

test("the page keeps the host's filterOnly on a command, and the model menu draws Thinking only where it is marked for it", () => {
  assert.match(PAGE, /\.\.\.\(c\.filterOnly === true \? \{ filterOnly: true \} : \{\}\)/, "pageCommands() keeps the host's filterOnly");
  assert.match(PAGE, /switchesNow\(\)\.filter\(\(o\) => MENU_SWITCH_IDS\.includes\(o\.id\) && \(o\.id !== 'thinking' \|\| o\.modelMenu === true\)\)/,
    'renderSwitches() draws Thinking where the option says modelMenu');
});

test("the window hands the page a command's filterOnly as the host gives it, and nothing else of that name", () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
    pageCommands: () => [{ ...OWN[1], icon: 'feedback' }, { name: 'usage', description: 'Usage', over: true, filterOnly: 'yes' }] });
  try {
    panel.fromPage({ type: 'ready' });
    const last = panel.posted.filter((m) => m.type === 'commands').pop();
    assert.deepEqual(last.page, [{ name: 'bug', description: OWN[1].description, icon: 'feedback', args: true, over: true, filterOnly: true },
      { name: 'usage', description: 'Usage', icon: '', over: true }], 'only `filterOnly: true` is handed on');
  } finally { chat.dispose(); }
});

test('/feedback and /bug picked from the Slash commands section run at once on a Claude Code page', () => {
  const run = () => {};
  for (const name of ['feedback', 'bug']) {
    assert.equal(X.runsWhenPicked({ page: true, name, args: true, run }, 'Claude Code'), true, name);
    assert.equal(X.runsWhenPicked({ page: true, name, args: true, run }, 'OpenCode'), false, `${name} on an OpenCode page keeps its way`);
    assert.equal(X.runsWhenPicked({ page: false, name, run }, 'Claude Code'), false, `the program's ${name} is the program's`);
  }
});
