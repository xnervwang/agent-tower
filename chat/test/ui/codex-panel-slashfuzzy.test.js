// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex section of a Codex conversation's "/" menu, matched and ordered as Codex's own slash menu orders its one
 * list of commands: each command scored by Codex's matcher (media/slash-match.js codexMatcher) on its title and on
 * Codex's id for it (Code review's review-mode, a speed's service-tier:<tier>), the best first and a tie by title;
 * with no words, all of them by title. The page's own commands and the Codex program's are one list there, as Codex
 * has them. The other sections keep the Claude Code panel's layout (chat/test/ui/codex-panel-slash.test.js).
 *
 * The lists below are what Codex's own menu gives for the same commands, worked out with its matcher: for the commands
 * both menus have, the same order as Codex's ("/in" Init first, "/co" Compact, Code review, IDE context, "/mo" Plan
 * mode then Code review by its id), no rows for a word typed wrong.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const M = require('../../media/slash-match.js');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

/* The Codex program's commands and the page's, as the host lists them for an open Codex conversation in a git
   repository, in its order. */
const AGENT = [{ name: 'compact', description: 'Summarize the conversation to free context' },
  { name: 'review', description: 'Review uncommitted changes or compare against a branch' },
  { name: 'init', description: 'Create an AGENTS.md file with instructions for Codex' }];
const PAGE = ['new', 'history', 'export', 'instructions', 'extension-settings', 'rename', 'fork', 'goal', 'feedback', 'ultrafast', 'mcp',
  'settings', 'copy', 'status', 'docs', 'plan', 'ide'].map((name) => ({ name, description: `the page's ${name}` }));
/* The speed's id as Codex has it, which the page gives from the speeds it was told (codex-chrome.js slashIdOf, for a
   command of the page's alone). */
const SPEEDS = { tiers: [{ id: 'ultrafast', name: 'Ultrafast', command: 'ultrafast' }] };
const idOf = (c) => CH.slashIdOf(c, SPEEDS);
const how = { agentName: 'Codex', titleOf: CH.slashTitle, idOf };
const items = (q, h = how) => C.slashItems(AGENT, PAGE, q, h);
const codex = (q, h = how) => items(q, h).filter((c) => c.section === C.CODEX_SECTION).map((c) => c.name);

test('with no words the Codex section lists every command by its title, as Codex lists its own', () => {
  assert.deepEqual(codex(''), ['fork', 'review', 'compact', 'feedback', 'goal', 'ide', 'init', 'mcp', 'plan', 'ultrafast', 'copy', 'rename', 'settings'],
    'Branch chat, Code review, Compact, Feedback, Goal, IDE context, Init, MCP, Plan mode, Ultrafast, then those shown by their /command');
});

test('typed words order the Codex section by score and then by title, the page\'s commands and Codex\'s in one list', () => {
  const want = {
    in: ['init', 'settings'],
    co: ['copy', 'compact', 'review', 'ide'],
    re: ['rename', 'review'],
    s: ['settings', 'ultrafast'],
    mo: ['plan', 'review'],
    ic: ['ide', 'ultrafast'],
    e: ['plan', 'rename', 'feedback', 'settings', 'review', 'ide', 'ultrafast'],
    r: ['rename', 'review', 'fork', 'ultrafast'],
    c: ['copy', 'compact', 'review', 'ide', 'mcp', 'feedback', 'fork', 'ultrafast'],
    i: ['init', 'ide', 'settings', 'review', 'ultrafast'],
    n: ['init', 'rename', 'settings', 'fork', 'ide', 'plan'],
    se: ['settings', 'ultrafast'],
    gooal: ['goal'],
    IN: ['init', 'settings'],
  };
  for (const [q, names] of Object.entries(want)) assert.deepEqual(codex(q), names, `"/${q}"`);
});

test('a word typed wrong lists nothing, as Codex\'s menu says No commands', () => {
  for (const q of ['inti', 'cmpact', 'revew', 'xyz']) assert.deepEqual(items(q).map((c) => c.name), [], `"/${q}"`);
});

test('a command is scored by Codex\'s id for it in place of the page\'s name', () => {
  assert.equal(M.CODEX_IDS.review, 'review-mode');
  assert.equal(M.CODEX_IDS.approve, 'autoreview');
  assert.ok(codex('mo').includes('review'), '"/mo" finds Code review by review-mode, as Codex\'s menu does');
  assert.deepEqual(codex('tier'), ['ultrafast'], 'a speed by service-tier:<tier>');
  assert.deepEqual(codex('tier', { agentName: 'Codex', titleOf: CH.slashTitle }), [], 'without the page\'s ids, a speed by its title alone');
});

test('the other sections keep the Claude Code panel\'s layout, in the order of their best command', () => {
  const st = items('st').map((c) => `${c.section}:${c.action ? c.label : c.name}`);
  assert.deepEqual(st.slice(0, 3), ['Support:Status', 'Codex:ultrafast', 'Session:Resume session']);
});

test('the page gives a speed\'s id from the speeds it was told', () => {
  const speeds = { tiers: [{ id: 'priority', name: 'Fast', command: 'fast' }, { id: 'ultrafast', name: 'Ultrafast', command: 'ultrafast' }] };
  assert.equal(CH.slashIdOf({ name: 'fast', page: true }, speeds), 'service-tier:priority');
  assert.equal(CH.slashIdOf({ name: 'ultrafast', page: true }, speeds), 'service-tier:ultrafast');
  assert.equal(CH.slashIdOf({ name: 'goal', page: true }, speeds), '');
  assert.equal(CH.slashIdOf({ name: 'fast', page: false }, speeds), '', 'not the Codex program\'s own command');
  assert.equal(CH.slashIdOf({ name: 'fast', page: true }, null), '');
  assert.match(read('media', 'codex-chrome.js'), /slashId: \(it\) => slashIdOf\(it, speedsNow\)/, 'a page\'s chrome gives it from its speeds');
});
