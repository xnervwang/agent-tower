// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's / menu asks for the commands again as it opens: a folder that git init made a repository while the
 * page was open, or just before it opened, gets /review (Code review) without a turn having to end first. The engine
 * looks at the folder again instead of using the answer it keeps for a few seconds, the model-choice facade passes the
 * call on only for an engine that has it, and the panel posts the list to the page only when it changed. Claude Code's
 * and OpenCode's conversations have no refreshCommands, so their pages' lists stay as they were.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const review = require('../../../src/engines/codex/review-init.js');
const { withModelChoice } = require('../../src/host/model-choice');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const ENGINE = fs.readFileSync(path.join(ROOT, '..', 'src', 'engines', 'codex', 'conversation.js'), 'utf8');

function tempFolder() { return fs.mkdtempSync(path.join(os.tmpdir(), 'cxslashrefresh-')); }
function gitInit(dir) {
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
}

test('a folder made a repository within the kept answer is seen at once after forgetRepository', () => {
  const dir = tempFolder();
  try {
    assert.equal(typeof review.forgetRepository, 'function');
    const t = Date.now();
    assert.equal(review.inRepository(dir, t), false);
    gitInit(dir);
    assert.equal(review.inRepository(dir, t + 100), false, 'the kept answer holds without a forget');
    review.forgetRepository(dir);
    assert.equal(review.inRepository(dir, t + 200), true, 'looked at again after the forget');
    review.forgetRepository('');
    review.forgetRepository(undefined);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("Codex's conversation offers refreshCommands, which drops the kept answer before it lists the commands", () => {
  const fn = /function refreshCommands\(\) \{([\s\S]*?)\n  \}/.exec(ENGINE);
  assert.ok(fn, 'refreshCommands is defined');
  const body = fn[1];
  assert.ok(body.indexOf('review.forgetRepository(thread.cwd)') >= 0 && body.indexOf('review.forgetRepository(thread.cwd)') < body.indexOf('commandList()'),
    'the folder is looked at again before the list is made');
  assert.match(body, /commandsSaid = JSON\.stringify\(list\.map\(\(c\) => c\.name\)\)/, "the list is the one a turn's end compares with");
  assert.match(ENGINE, /\n    commands: commandList,\n    refreshCommands,\n/, 'the conversation gives it');
});

test('the model-choice facade passes refreshCommands on only for a conversation that has it', () => {
  const on = () => () => {};
  const deps = { needsChoice: false, choose: async () => null, tell() {} };
  const list = [{ name: 'review', description: 'Code review' }];
  const codex = withModelChoice({ engine: 'codex', on, refreshCommands: () => list }, deps);
  assert.equal(typeof codex.refreshCommands, 'function');
  assert.deepEqual(codex.refreshCommands(), list);
  const claude = withModelChoice({ engine: 'claude', on, commands: () => [] }, deps);
  assert.equal(claude.refreshCommands, undefined, "Claude Code's and OpenCode's conversations do not get one");
});

function panelWith(conversation) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [] });
  return { panel, chat };
}
const commandsPosted = (panel) => panel.posted.filter((m) => m && m.type === 'commands');
const settle = () => new Promise((r) => setTimeout(r, 30));

test("the panel asks the conversation again when the page's / menu opens, and posts the list only when it changed", async () => {
  const before = [{ name: 'status', description: 'Show session status' }];
  const after = [...before, { name: 'review', description: 'Code review' }];
  let now = before;
  let asked = 0;
  const conversation = Object.assign(createFakeConversation({ turns: [] }), {
    engine: 'codex', commands: () => before, refreshCommands: () => { asked++; return now; },
  });
  const { panel, chat } = panelWith(conversation);
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const first = commandsPosted(panel).length;
    assert.ok(first >= 1, 'the page has its first list');
    assert.ok(!commandsPosted(panel).some((m) => m.commands.some((c) => c.name === 'review')));
    panel.fromPage({ type: 'refreshCommands' });
    await settle();
    assert.equal(asked, 1);
    assert.equal(commandsPosted(panel).length, first, 'nothing posted while the list is the same');
    now = after;
    panel.fromPage({ type: 'refreshCommands' });
    await settle();
    assert.equal(asked, 2);
    const posted = commandsPosted(panel);
    assert.equal(posted.length, first + 1, 'the changed list is posted once');
    assert.deepEqual(posted[posted.length - 1].commands.map((c) => c.name), ['status', 'review']);
    panel.fromPage({ type: 'refreshCommands' });
    await settle();
    assert.equal(commandsPosted(panel).length, first + 1, 'and not again while it stays');
  } finally { chat.dispose(); }
});

test("a conversation without refreshCommands (Claude Code's, OpenCode's) keeps its list when the page asks", async () => {
  const listed = [{ name: 'compact', description: 'Compact the conversation' }];
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude', commands: () => listed });
  const { panel, chat } = panelWith(conversation);
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    const first = commandsPosted(panel).length;
    panel.fromPage({ type: 'refreshCommands' });
    await settle();
    assert.equal(commandsPosted(panel).length, first);
    assert.deepEqual(chat.commands, listed);
  } finally { chat.dispose(); }
});

test("a Codex page asks once each time a / menu opens, not on each key, and other pages do not ask", () => {
  const render = /function renderMenu\(\) \{\n    if \(!menu\) \{ closeMenu\(\); return; \}([\s\S]*?)const rows = \[\];/.exec(PAGE);
  assert.ok(render, 'renderMenu asks before it draws the rows');
  assert.match(render[1], /const slashNow = menu\.kind === 'slash';\n\s+if \(slashNow && !slashAsked && AGENT === 'Codex'\) api\.postMessage\(\{ type: 'refreshCommands' \}\);\n\s+slashAsked = slashNow;/);
  const close = /function closeMenu\(\) \{([\s\S]*?)\n  \}/.exec(PAGE);
  assert.match(close[1], /slashAsked = false;/, 'a menu closed and opened again asks again');
  assert.match(PAGE, /let menu = null;\n(?:.*\n)?  let slashAsked = false;/, 'declared with the menu, before anything can close one');
  assert.equal((PAGE.match(/type: 'refreshCommands'/g) || []).length, 1, 'one place asks');
});

test('the menu the / button opened over the words in the box takes the new rows instead of closing', () => {
  const at = PAGE.indexOf("} else if (m.type === 'commands') {");
  const handler = PAGE.slice(at, PAGE.indexOf("} else if (m.type === 'caps') {", at));
  assert.match(handler, /if \(menu && menu\.kind === 'slash' && !menu\.filter && !input\.value\.startsWith\('\/'\) && !menu\.token\.end\) \{/);
  assert.match(handler, /menu = \{ \.\.\.menu, items: slashCommands\(''\), index: 0 \};/);
  assert.match(handler, /\} else if \(document\.activeElement === input \|\| \(menu && menu\.filter\)\) updateMenu\(\);/);
});
