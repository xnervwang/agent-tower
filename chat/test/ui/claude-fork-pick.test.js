// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for /fork picked from the slash menu (media/page-extras.js runsWhenPicked and how media/chat.js takes the
 * row): as Claude Code's panel registers /fork as an action that forks the whole session when picked, Enter or a
 * click on the row forks at once on a Claude Code or OpenCode page, while Tab and words before the slash still put
 * "/fork " in the box for its prompt; a Codex page keeps its own fork menu.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const run = () => {};

test('the page /fork row runs when picked on a Claude Code or OpenCode page, not on a Codex page', () => {
  const fork = { page: true, name: 'fork', args: true, run };
  assert.equal(X.runsWhenPicked(fork, 'Claude Code'), true);
  assert.equal(X.runsWhenPicked(fork, 'OpenCode'), true);
  assert.equal(X.runsWhenPicked(fork, 'Codex'), false, "Codex's page forks from its own menu");
});

test('no other row runs at once by this rule but /copy, Report a problem and Sandbox: the agent\'s own /fork, /goal, a row without run', () => {
  assert.equal(X.runsWhenPicked({ page: false, name: 'fork', run }, 'Claude Code'), false, "an agent's command named fork is the agent's");
  assert.equal(X.runsWhenPicked({ page: true, name: 'goal', args: true, run }, 'Claude Code'), false, '/goal waits for its objective');
  assert.equal(X.runsWhenPicked({ page: true, name: 'copy', args: true, run }, 'Claude Code'), true, '/copy copies the last response when picked, as the panel runs it');
  assert.equal(X.runsWhenPicked({ page: true, name: 'copy', args: true, run }, 'Codex'), false);
  assert.equal(X.runsWhenPicked({ page: true, name: 'feedback', action: 'report-problem', args: true, run }, 'Claude Code'), true, 'Report a problem opens its box or says reports are off at once');
  assert.equal(X.runsWhenPicked({ page: true, name: 'sandbox', action: 'sandbox', args: true, run }, 'Claude Code'), true,
    'Sandbox opens its dialog at once, as the panel runs its action, though /sandbox exclude <pattern> takes words');
  assert.equal(X.runsWhenPicked({ page: true, name: 'memory', action: 'memory', args: true, run }, 'Claude Code'), false, 'not every action of the panel by this rule');
  assert.equal(X.runsWhenPicked({ page: true, name: 'fork' }, 'Claude Code'), false, 'a row with nothing to run');
  assert.equal(X.runsWhenPicked(null, 'Claude Code'), false);
});

test('the host still offers /fork with words, so /fork <prompt> typed in full puts the prompt in the copy\'s box', () => {
  assert.match(INDEX, /list\.push\(\{ name: 'fork', description: 'Continue this session in a copy of it', icon: 'repo-forked', args: true \}\)/);
  assert.match(INDEX, /if \(name === 'fork'\) return forkWithWords\(entry\.id, typeof text === 'string' \? text : '', /);
});

test('the page runs the picked /fork at once, unless picked by Tab or after words', () => {
  assert.match(PAGE, /if \(menu\.kind === 'slash' && X\.runsWhenPicked\(it, AGENT\) && !viaTab && !fillsAfterWords\) \{\n {6}input\.value = unslashed\(\);\n {6}input\.setSelectionRange\(menu\.token\.start, menu\.token\.start\);\n {6}closeMenu\(\);\n {6}saveDraft\(\);\n {6}paintSend\(\);\n {6}it\.run\(\);\n {6}return;\n {4}\}/,
    'the box goes back to what it held before the slash, the menu closes and the row runs');
  const at = PAGE.indexOf('X.runsWhenPicked(it, AGENT)');
  const words = PAGE.indexOf('const fillsAfterWords = ');
  const fills = PAGE.indexOf("if (menu.kind === 'slash' && it.page && !X.takesWords(it.name, hostCommands) && !fillsAfterWords)");
  assert.ok(words > 0 && at > words && fills > at, 'after the words before the slash are known, before the branch that puts a command taking words in the box');
});

test('/fork on the sidebar\'s page opens the copy in the sidebar, as Claude Code\'s panel forks there; a tab\'s and a Codex page\'s copy opens in a tab', () => {
  assert.match(INDEX, /if \(name === 'fork'\) return forkWithWords\(entry\.id, typeof text === 'string' \? text : '', panel\.inSidebar === true && conv\.engine !== 'codex' \? 'sidebar' : 'tab'\);/);
  assert.match(INDEX, /async function forkWithWords\(id, words, where = 'tab'\) \{\n {4}const f = await forkWhole\(id, where, String\(words \|\| ''\)\.trim\(\)\);/);
  assert.match(INDEX, /async function forkWhole\(id, where = 'tab', draft = ''\) \{/);
  assert.match(INDEX, /return \{ id: f\.id, opened: \(await openSession\(f\.id, where\)\) === true \};/, 'the copy opens where the fork was asked for');
  assert.match(INDEX, /if \(where === 'sidebar'\) \{\n {6}const shown = await sidebar\.open\(id\);/, 'which in the sidebar takes the sidebar\'s place, as a conversation the sidebar opens from its list does');
});
