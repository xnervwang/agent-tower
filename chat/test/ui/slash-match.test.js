// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The "/" menu of a conversation's page matches and orders commands as the agent's own panel does (media/slash-match.js):
 *   Codex          Codex's matcher, the same function as on Codex's home page: a command by its title, name, Codex's id
 *                  or its search aliases, the best first and then by title
 *   Claude Code    the command menu of Claude Code's panel: a fuzzy search of name, id and description, an exact name
 *   and OpenCode   first, then names starting with the words, then the rest; a group comes where its best command does;
 *                  with a good match first, the commands the search only came near are left out
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const M = require('../../media/slash-match.js');
const HOME = require('../../media/codex-home.js');
const CH = require('../../media/codex-chrome.js');
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const rows = (list) => list.map((c) => `${c.page ? 'page' : 'agent'}:${c.name}`);

test('a Codex page matches "/" as Codex\'s menu does, with the home page\'s function', () => {
  const agent = [{ name: 'compact', description: 'Summarize the conversation to free context' },
    { name: 'init', description: 'Create an AGENTS.md file with instructions for Codex' },
    { name: 'review', description: 'Review uncommitted changes or compare against a branch' },
    { name: 'sketch', description: 'Draw a sketch', searchAliases: ['draw', 'drawing'] }];
  const page = [{ name: 'ide', description: 'Tell Codex the editor\'s state' }, { name: 'plan', description: 'Turn plan mode on' }];
  const how = { agentName: 'Codex', titleOf: CH.slashTitle };
  const names = (q) => C.slashItems(agent, page, q, how).map((c) => c.name);
  assert.deepEqual(names('in'), ['init', 'sketch'], 'Init, and Sketch by its alias "drawing"');
  assert.deepEqual(names('pm'), ['plan'], 'a later word\'s start of its title, Plan mode');
  assert.deepEqual(names('ic'), ['ide'], 'IDE context');
  assert.deepEqual(names('agents'), [], 'not by its description');
  assert.deepEqual(rows(C.slashItems(agent, page, '', how)), ['agent:review', 'agent:compact', 'page:ide', 'agent:init', 'page:plan', 'agent:sketch'], 'all of them by title with no words, as Codex lists its commands');
  /* One matcher for both pages. */
  assert.equal(HOME.slashMatcher('pm')('Plan mode'), M.codexMatcher('pm')('Plan mode'));
  assert.equal(HOME.slashScore('ic', { name: 'IDE context', match: 'ide-context' }), M.codexScore('ic', ['IDE context', 'ide-context']));
  const home = read('media', 'codex-home.js');
  assert.ok(!/const SEPARATORS|function wordStart/.test(home), 'the home page keeps no copy of it');
  assert.match(home, /const slashMatcher = \(words\) => matchOf\(\)\.codexMatcher\(words\);/);
});

const CLAUDE = [
  { name: 'review', description: 'Review a pull request' },
  { name: 'security-review', description: 'Complete a security review of the pending changes on the current branch' },
  { name: 'compact', description: 'Clear conversation history but keep a summary in context' },
  { name: 'init', description: 'Initialize a new CLAUDE.md file with codebase documentation' },
  { name: 'fork', description: 'Fork the conversation at this point' },
  { name: 'review-pr', description: 'Review the open pull request' },
];
const PAGE = [{ name: 'focus', description: 'Show only your messages and the last reply of each turn' }, { name: 'model', description: 'Choose the model' }];

test('a Claude Code page matches and orders "/" as the command menu of Claude Code\'s panel does', () => {
  const how = { agentName: 'Claude Code' };
  const list = (q) => rows(C.slashItems(CLAUDE, PAGE, q, how));
  assert.deepEqual(list(''), ['page:model', 'page:focus', 'agent:compact', 'agent:fork', 'agent:init', 'agent:review', 'agent:review-pr', 'agent:security-review'],
    'with no words the panel\'s sections in their order, Switch model under Model and Focus view under Settings, then the slash commands by name');
  assert.deepEqual(list('review'), ['agent:review', 'agent:review-pr', 'agent:security-review'], 'the name typed in full first, then its family, then the rest');
  assert.deepEqual(list('rev'), ['agent:review', 'agent:review-pr', 'agent:security-review'], 'names starting with the words before one holding them');
  assert.deepEqual(list('fo'), ['page:focus', 'agent:fork'], 'the sections in the order of their best command: Focus view, then /fork');
  assert.deepEqual(list('comapct'), ['agent:compact'], 'a letter out of place is still found');
  assert.deepEqual(list('sec'), ['agent:security-review']);
  /* The search comes near /diff by its id, slash-command-diff; with /compact a good match first, it is left out. */
  const two = [{ name: 'compact', description: 'Compact the conversation' }, { name: 'diff', description: 'Show the diff' }];
  assert.ok(M.grade('c', 'slash-command-diff') > 0);
  assert.deepEqual(C.filterCommands(two, 'c', undefined, how).map((c) => c.name), ['compact']);
  /* A switch of the page's, by its label, in the Model section. */
  const page = [...PAGE, { name: 'thinking', label: 'Thinking', toggle: true, section: 'Model', description: 'Think before replying' }];
  assert.deepEqual(rows(C.slashItems(CLAUDE, page, 'thin', how)), ['page:thinking']);
  assert.deepEqual(rows(C.slashItems([], page, '', how)), ['page:model', 'page:thinking', 'page:focus']);
});

test('an OpenCode page matches "/" as Claude Code\'s panel does', () => {
  const agent = [{ name: 'undo', description: 'undo the last message' }, { name: 'init', description: 'create/update AGENTS.md' },
    { name: 'review', description: 'review changes [commit|branch|pr], defaults to uncommitted' }];
  const names = (q) => C.slashItems(agent, [], q, { agentName: 'OpenCode' }).map((c) => c.name);
  assert.deepEqual(names(''), ['init', 'review', 'undo'], 'by name');
  assert.deepEqual(names('reviw'), ['review'], 'a letter missing');
  assert.deepEqual(names('u'), ['undo', 'init'], 'a name starting with it, then a description holding it');
  assert.deepEqual(names('agents'), ['init'], 'by its description');
});

test('both pages load the matcher, and a conversation\'s page tells it the agent', () => {
  assert.ok(pageAt('slash-match.js') > 0 && pageAt('slash-match.js') < pageAt('composer.js'), 'before composer.js');
  assert.match(read('src', 'host', 'chat-sidebar.js'), /\['kit\.js', 'codex-composer\.js', 'codex-chrome\.js', 'slash-match\.js', 'codex-home\.js'[,\]]/);
  assert.match(chatText.script(), /C\.slashItems\(commands, pageCommands\(\), query, \{ agentName: AGENT, look: LOOK, titleOf: CH \? CH\.slashTitle : null, idOf: CH \? CH\.slashId : null, box, afterSlash \}\)/);
});

test('a Codex page finds Goal by "goo" and "gooal", as Codex takes the words for it', () => {
  const page = [{ name: 'goal', description: 'Set a goal to keep pursuing', args: true }, { name: 'plan', description: 'Turn plan mode on' }];
  const how = { agentName: 'Codex', titleOf: CH.slashTitle };
  const names = (q) => C.slashItems([], page, q, how).map((c) => c.name);
  assert.deepEqual(names('goo'), ['goal']);
  assert.deepEqual(names('gooal'), ['goal']);
  assert.deepEqual(names('gol'), [], 'only a run of o is taken as one');
  assert.equal(M.codexScore('goo', ['Goal']), 0, 'the matcher itself is as Codex\'s');
});

test('words with / or \\ are matched as a path and then by their last part, and words of more than 100 characters as they are', () => {
  /* The scores Codex's own matcher gives these. */
  assert.equal(M.codexMatcher('src/ma')('src/main.js'), 110029);
  assert.equal(M.codexMatcher('src/ma')('main.js'), 110023, 'the last part alone');
  assert.equal(M.codexMatcher('src\\ma')('src\\main.js'), 110029);
  assert.equal(M.codexMatcher('a\\b')('x/a/b'), 10035);
  const long = 'x'.repeat(101);
  assert.equal(M.codexMatcher(long)(`a${'X'.repeat(101)}b`), 1, 'anywhere, case aside');
  assert.equal(M.codexMatcher(long)('xx'), 0);
  assert.equal(M.codexMatcher('*'.repeat(101))('Goal'), 110016, 'nothing left to look for answers at the start');
});
