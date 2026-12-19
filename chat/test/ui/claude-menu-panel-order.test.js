// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code page's command menu once words are typed, listed as Claude Code's panel lists it in its new
 * look (media/composer.js claudeWords, media/slash-match.js claudeMenuRegrouped). Rows are matched within the sections
 * and under the names and ids the panel registers them with, then shown in the new look's sections, ordered by where
 * each section's first match falls. /login and /logout appear beside Switch account and Sign out, and /plugin under
 * Slash commands. Where the organization refuses feedback, /feedback and /bug stay and Report a problem goes. Switch
 * model shows the model's name at its right (media/claude-model-name.js menuName). An OpenCode page's menu is not
 * changed by any of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const MN = require('../../media/claude-model-name.js');
const HX = require('../../src/host/claude-extras');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* A Claude Code page's commands as its host and the page give them, with made-up words where the menu does not show
   them. */
const OWN = [
  ['attach', 'Attach files or images'], ['mention', 'Add a file from this project to your message'], ['rewind', 'Go back to before one of your messages'],
  ['bookmarks', 'Show your bookmarked responses beside the session'], ['export', 'Export the conversation'], ['clear', 'Start a new session'],
  ['new', 'New conversation'], ['history', 'Earlier conversations'], ['model', 'Choose the model'], ['mcp', 'Configure Model Context Protocol servers'],
  ['plugin', 'List installed plugins and marketplaces'], ['browse-slash-commands', 'Browse slash commands'], ['hooks', 'View and edit hooks'],
  ['instructions', 'Edit CLAUDE.md files'], ['memory', 'View and manage what Claude remembers about this project'], ['output-style', 'Change response formatting style'],
  ['permissions', 'View and edit permission rules'], ['sandbox', "Show the sandbox's mode, exclusions and restrictions"], ['terminal', 'Open a new Claude instance in the Terminal'],
  ['extension-settings', 'Open extension settings'], ['usage', 'View account info and usage'], ['login', 'Sign in to Claude with another account'],
  ['logout', 'Sign out of Claude on this computer'], ['status', 'Show version, account, model, MCP servers, and setup warnings'], ['docs', 'Open help documentation'],
  ['feedback', 'Send feedback to Anthropic or report a bug'],
  ['btw', 'Ask a quick side question without interrupting Claude'], ['bug', 'Send feedback to Anthropic or report a bug', { filterOnly: true }],
  ['copy', 'Copy the last response to clipboard (/copy 2 for the one before)'], ['fork', 'Continue this session in a copy of it'],
  ['plan', 'Turn on plan mode or view the plan'], ['skills', 'List available skills'], ['tasks', "View and manage this session's background work", { aliases: ['bashes'] }],
  ['context', 'Show current context usage'], ['rename', 'Rename this conversation'], ['info', 'About this conversation: context, cost and files'],
  ['archive', 'Archive this conversation in the conversation list'], ['workflows', 'View running workflows', { filterOnly: true }],
  ['help', '', { menuDescription: 'Browse slash commands', menuId: 'help-alias', sortPriority: 0, filterOnly: true }],
  ['thinking', 'Toggle extended thinking mode', { toggle: true, label: 'Thinking', section: 'Model' }],
  ['focus', "Show only your prompts and Claude's responses", { toggle: false, label: 'Focus view' }],
].map(([name, description, more]) => ({ name, description, over: true, ...(more || {}) }));

const HOW = { agentName: 'Claude Code', afterSlash: true };
/* The menu for `q`, one "<section>: <row>, <row>" line per section. */
function menu(q, own = OWN, agent = [], how = HOW) {
  const out = [];
  for (const it of C.slashItems(agent, own, q, how)) {
    if (!out.length || out[out.length - 1][0] !== it.section) out.push([it.section, []]);
    out[out.length - 1][1].push(it.action ? it.label : `/${it.name}`);
  }
  return out.map(([s, l]) => `${s}: ${l.join(', ')}`);
}

test('with words, the sections come in the order Claude Code\'s panel lists them, each with its rows in the panel\'s order', () => {
  assert.deepEqual(menu('re'), ['Session: Rewind, Resume session, Bookmarks', 'Context: Mention file from this project', 'Slash Commands: /rename, /context, /copy, /bug, /feedback',
    'Customize: Output styles, MCP servers, Sandbox, Memory'], 'Context before Slash commands: the panel searches Session\'s rows in its Context section');
  assert.deepEqual(menu('th'), ['Model: Thinking, Switch model', 'Context: Mention file from this project', 'Session: Export session',
    'Slash Commands: /rename, /info, /archive, /copy, /fork, /tasks, /bug, /feedback, /plan, /btw', 'Account: Switch account, /login, Sign out, /logout', 'Customize: Open Claude in Terminal']);
  assert.deepEqual(menu('ta'), ['Slash Commands: /tasks, /plugin', 'Support: Status, View help docs', 'Customize: Plugins, Open Claude in Terminal', 'Context: Attach file',
    'Session: Clear session, New session'], 'Support and Customize before Context: the panel matches Status within Customize, and Plugins by its registered name, Manage plugins');
  assert.deepEqual(menu('pl'), ['Slash Commands: /plan, /plugin', 'Customize: Plugins', 'Context: Attach file', 'Session: Export session'],
    'Plugins matches by its registered name, Manage plugins, not as a name starting with "pl"');
  assert.deepEqual(menu('acc'), ['Account: Account and usage, Switch account', 'Support: Status']);
  assert.deepEqual(menu('out'), ['Customize: Output styles', 'Account: /logout, Sign out', 'Slash Commands: /info, /btw']);
});

test('/login and /logout are listed beside Switch account and Sign out once words are typed, and /plugin under Slash commands', () => {
  assert.deepEqual(menu('sign'), ['Account: Sign out, Switch account, /login, /logout']);
  assert.deepEqual(menu('plug'), ['Slash Commands: /plugin', 'Customize: Plugins']);
  const items = C.slashItems([], OWN, 'log', HOW);
  const login = items.find((it) => it.label === '/login');
  assert.deepEqual([login.section, login.name, login.page, login.action, login.note], ['Account', 'login', true, 'login-alias', undefined],
    '/login runs the page\'s login, as Switch account does, with nothing beside it');
  const plugin = C.slashItems([], OWN, 'plug', HOW).find((it) => it.section === 'Slash Commands');
  assert.deepEqual([plugin.name, plugin.action, plugin.description], ['plugin', undefined, 'Install, enable, or disable plugins'], "/plugin in the panel's words");
  const empty = C.slashItems([], OWN, '', HOW);
  assert.equal(empty.some((it) => it.label === '/login' || it.label === '/logout' || (it.name === 'plugin' && !it.action)), false, 'none with no words typed');
  assert.deepEqual(menu('login', OWN, [{ name: 'login', description: "The program's" }]).filter((s) => s.startsWith('Account')), ['Account: Switch account'],
    'no /login row while the program lists a /login of its own');
  assert.deepEqual(menu('log', OWN.filter((c) => c.name !== 'login' && c.name !== 'logout')).filter((s) => s.startsWith('Account')), [],
    'none while the host does not offer the account\'s rows');
});

test('where the organization refuses feedback, /feedback and /bug are listed and Report a problem is not', () => {
  const own = OWN.map((c) => (c.name === 'feedback' ? { ...c, slashOnly: true } : c));
  const empty = menu('', own);
  assert.equal(empty.some((s) => s.startsWith('Slash Commands:') && s.includes('/feedback')), true);
  assert.equal(empty.some((s) => s.includes('Report a problem')), false);
  assert.deepEqual(menu('fe', own).filter((s) => s.startsWith('Slash') || s.startsWith('Support')), ['Slash Commands: /feedback, /bug']);
  assert.equal(menu('', OWN).some((s) => s.startsWith('Support:') && s.includes('Report a problem')), true, 'otherwise Report a problem is listed');
});

test('the page gets its commands again when a turn reports that the organization refuses feedback, and Report a problem leaves the menu', () => {
  let feedback = { offered: true, savesLocally: false };
  const conv = createFakeConversation();
  Object.assign(conv, { engine: 'claude', id: 'conv-1', cwd: '/w', readSessionChanges: async () => ({ files: [] }), options: () => [{ id: 'mode', value: 'default' }],
    feedback: () => feedback, submitFeedback: async () => ({}) });
  let given = 0;
  const x = HX.createClaudeExtras({ vscode: createFakeVscode(), conversation: conv, engine: () => null, post: () => {}, passesWords: true, onCommands: () => { given += 1; x.pageCommands(); } });
  assert.equal(x.pageCommands().find((c) => c.name === 'feedback').slashOnly, undefined);
  x.onEvent({ type: 'turnEnd', turnId: 't1', reason: 'endTurn' });
  assert.equal(given, 0, 'nothing changed, nothing sent again');
  feedback = { offered: false, turnedOff: true, productDisabled: true, offNotice: 'Off.' };
  x.onEvent({ type: 'turnStart', turnId: 't2' });
  assert.equal(given, 1, 'sent again once the feedback field changes');
  assert.equal(x.pageCommands().find((c) => c.name === 'feedback').slashOnly, true);
  x.onEvent({ type: 'turnEnd', turnId: 't2', reason: 'endTurn' });
  assert.equal(given, 1, 'and not again while the field stays the same');
});

test("an OpenCode page's menu keeps its own order and has no /login, /logout or /plugin rows", () => {
  const own = [{ name: 'plugin', description: 'Plugins' }, { name: 'plan', description: 'Plan' }, { name: 'login', description: "OpenCode's" }];
  assert.deepEqual(menu('pl', own, [], { agentName: 'OpenCode', afterSlash: true }), ['Customize: Plugins', 'Slash Commands: /plan']);
  assert.deepEqual(menu('log', own, [], { agentName: 'OpenCode', afterSlash: true }), ['Slash Commands: /login']);
});

test('Switch model names the model as the panel\'s menu does: the checked row\'s name, Default included, or the model of a reply from another family', () => {
  const list = [{ id: 'claude/default', name: 'Default', resolvedModel: 'claude-stand-in-1' }, { id: 'claude/stand-in-2', name: 'Stand-in 2' }];
  assert.equal(MN.menuName(list[0], list, { model: 'claude-stand-in-1', on: 'claude/claude-stand-in-1', n: 1 }, 'claude/claude-stand-in-1'), 'Default');
  assert.equal(MN.menuName(list[1], list, null, 'claude/stand-in-2'), 'Stand-in 2');
  const opus = [{ id: 'claude/default', name: 'Default', resolvedModel: 'claude-opus-5-5' }, { id: 'claude/sonnet', name: 'Sonnet', resolvedModel: 'claude-sonnet-5-5' }];
  assert.equal(MN.menuName(opus[0], opus, null, 'claude/default'), 'Default', 'Default by its name, not the model it resolves to');
  assert.equal(MN.menuName(opus[0], opus, { model: 'claude-sonnet-5-5', on: 'claude/default', n: 2 }, 'claude/default'), 'Sonnet 5.5', 'after a reply from Sonnet');
  assert.equal(MN.menuName(opus[0], opus, { model: 'claude-sonnet-5-5', on: 'claude/sonnet', n: 2 }, 'claude/default'), 'Default', 'a reply made under an earlier pick does not count');
  assert.deepEqual([MN.menuName(null, [], null, 'claude/claude-opus-5-5'), MN.menuName(null, [], null, '')], ['Opus 5.5', ''], 'with no row, the model by its id');
  assert.match(PAGE, /return MN\.menuName\(models\.list\.find\(\(x\) => x\.id === id\) \|\| null, models\.list, servedNow\(\), modelSel\.dataset\.current \|\| ''\);/,
    'the row the model menu checks (menuCurrent)');
});
