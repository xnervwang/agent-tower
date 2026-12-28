// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /goal with no words on a Codex conversation's page, as Codex's composer has it (media/page-extras.js bareGoal,
 * media/chat.js, media/codex-composer.js plusItems, media/codex-chrome.js slashRow): while the host's Goal row stands
 * for Persistent mode, /goal picked from the "/" menu, typed in full with nothing after it, or Goal picked from "+",
 * turns Persistent mode on as /persistent does and takes the box out of goal mode, so the message sent next goes as it
 * is, not as a goal; the "+" menu's Goal has the row's words; the "/" row has › while Persistent mode lists its models.
 * Otherwise each of them puts the box into goal mode, and the message sent next is the goal. /goal <objective> still
 * sets the goal.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras.js');
const CX = require('../../media/codex-composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CHROME = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const WORDS = 'Now uses Persistent mode for long-running tasks';
const GOAL = { name: 'goal', description: 'Set a goal to keep pursuing', icon: 'target', args: true };
const STANDS = { ...GOAL, description: WORDS, persistent: true };

test('/goal with no words is Persistent mode while the host\'s Goal row stands for it, else goal mode where goals are offered', () => {
  assert.equal(X.bareGoal([STANDS], true), 'persistent');
  assert.equal(X.bareGoal([STANDS], false), 'persistent', 'Persistent mode stands in for Goal also where Codex has no goals');
  assert.equal(X.bareGoal([GOAL], true), 'goal');
  assert.equal(X.bareGoal([GOAL], false), '');
  assert.equal(X.bareGoal([], true), 'goal');
  assert.equal(X.bareGoal(null, false), '');
  /* /goal typed in full, with nothing or only spaces after it, has no words: the same as picked. */
  assert.deepEqual(X.typedPageCommand('/goal', [GOAL], []), { name: 'goal', text: '' });
  assert.deepEqual(X.typedPageCommand('/goal   ', [STANDS], []), { name: 'goal', text: '' });
});

test('the window hands the page the Goal row\'s mark as the host gives it, and only `persistent: true`', () => {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'codex';
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
    pageCommands: () => [STANDS, { name: 'status', description: 'Status', persistent: 'yes' }] });
  try {
    panel.fromPage({ type: 'ready' });
    const last = panel.posted.filter((m) => m.type === 'commands').pop();
    assert.deepEqual(last.page, [{ name: 'goal', description: WORDS, icon: 'target', args: true, persistent: true }, { name: 'status', description: 'Status', icon: '' }]);
  } finally { chat.dispose(); }
});

test('the page takes the row\'s mark, and its /goal with no words, picked or typed, goes by it; Persistent mode leaves goal mode', () => {
  assert.match(PAGE, /\.\.\.\(c\.persistent === true \? \{ persistent: true \} : \{\}\)/, 'the host\'s mark is kept on the row');
  assert.match(PAGE, /function bareGoal\(\) \{\n\s*const how = X\.bareGoal\(hostCommands, caps\.goal === true\);\n\s*if \(how === 'persistent'\) \{ setGoalMode\(false\); api\.postMessage\(\{ type: 'pageCommand', name: 'persistent' \}\); \}\n\s*else if \(how === 'goal'\) setGoalMode\(true\);/);
  assert.match(PAGE, /if \(menu\.kind === 'slash' && it\.page && it\.name === 'goal' && it\.persistent === true\) \{\n\s*putBox\(unslashed\(\)\);\n\s*closeMenu\(\);\n\s*bareGoal\(\);/);
  assert.match(PAGE, /if \(typedGoal && typedGoal\.name === 'goal' && !typedGoal\.text && X\.bareGoal\(hostCommands, caps\.goal === true\)\) \{\n\s*input\.value = '';\n\s*closeMenu\(\);\n\s*bareGoal\(\);/);
  /* The picked row's goal mode and /goal <objective> are as they were. */
  assert.match(PAGE, /if \(menu\.kind === 'slash' && it\.page && it\.name === 'goal' && caps\.goal\) \{/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'setGoal', objective \}\);/);
  assert.ok(PAGE.indexOf("it.name === 'goal' && it.persistent === true") < PAGE.indexOf("it.name === 'goal' && caps.goal) {"), 'the mark is read before goal mode');
  assert.ok(PAGE.indexOf("typedGoal.name === 'goal' && !typedGoal.text") < PAGE.indexOf("if ((goalMode || (typedGoal && typedGoal.name === 'goal')) && caps.goal)"),
    '/goal with no words is taken before goal mode\'s message');
});

test('"+" has Goal in the Goal row\'s words, and picking it goes as /goal with no words does', () => {
  assert.match(PAGE, /setGoal: \(\) => bareGoal\(\)/);
  assert.match(PAGE, /goal: caps\.goal === true \|\| X\.bareGoal\(hostCommands, false\) === 'persistent', goalWords: X\.goalWords\(hostCommands\)/);
  assert.equal(X.goalWords([STANDS]), WORDS);
  assert.equal(X.goalWords([GOAL]), '', 'the row\'s own words are the "+" menu\'s already');
  const row = (adds) => CX.plusItems({ adds }).find((i) => i.id === 'goal');
  assert.equal(row({ goal: true, goalWords: WORDS }).description, WORDS);
  assert.equal(row({ goal: true, goalWords: '' }).description, 'Set a goal to keep pursuing');
  assert.equal(row({ goal: true }).description, 'Set a goal to keep pursuing', 'as on the home page, which gives no words');
});

test('the "/" row of Goal that stands for Persistent mode keeps the title Goal for "/goo", as Codex\'s composer gives it no other', () => {
  const C = require('../../media/composer.js');
  const CH = require('../../media/codex-chrome.js');
  const goalOf = (own, q) => C.slashItems([], own, q, { agentName: 'Codex', titleOf: CH.slashTitle }).find((c) => c.name === 'goal');
  assert.equal(goalOf([STANDS], 'goo').displayTitle, undefined);
  assert.equal(goalOf([STANDS], 'goo').description, WORDS);
  assert.equal(goalOf([GOAL], 'goo').displayTitle, 'Gooal', 'the Goal row of its own still takes it');
});

test('the "/" row of Goal has › while Persistent mode lists its models, as /persistent\'s has', () => {
  assert.match(CHROME, /else if \(it\.page && \(it\.name === 'approve' \|\| \(\(it\.name === 'persistent' \|\| \(it\.name === 'goal' && it\.persistent === true\)\) && persistentSub\)\)\) row\.append\(icon\('chevron-right'\)\);/);
});
