// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab's page (media/codex-settings.js): its sections, how hooks are grouped and which wait for the
 * user's trust, how an MCP server's state reads, and the page's theme colours (media/codex-settings.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/codex-settings.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.css'), 'utf8');

test('the sections are those of Codex\'s settings page that Agent Tower draws', () => {
  assert.deepEqual(S.SECTIONS.map((s) => s.label), ['General', 'Configuration', 'Personalization', 'MCP servers', 'Hooks', 'Plugins', 'Usage & billing']);
  assert.equal(S.SECTIONS.find((s) => s.id === 'plugins').subtitle, 'Manage plugins, skills, and MCPs', 'as Codex\'s Plugins says');
});

test('General has Codex\'s rows, Send message its three ways', () => {
  assert.deepEqual(S.SEND_CHOICES.map((c) => c.label), ['Enter', 'Ctrl + Enter for multiline prompts', 'Ctrl + Enter always']);
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  for (const words of ['App language', 'Auto detect', 'Review delivery', 'Show context usage', 'Send message', 'Follow-up behavior', "'Composer'"]) assert.ok(page.includes(words), words);
});

test('MCP servers and Plugins count the plugins installed, the servers and the marketplaces in their tabs, and search by name', () => {
  const mcp = { servers: [{ name: 'a', configured: true }, { name: 'b', configured: true }, { name: 'wp', configured: false }] };
  const plugins = { plugins: [{ id: 'wp@m1', installed: true, marketplace: 'm1' }, { id: 'x@m1', installed: false, marketplace: 'm1' }, { id: 'y@m2', marketplace: 'm2' }] };
  assert.deepEqual(S.tabCounts(mcp, plugins), { plugins: 1, mcps: 2, marketplace: 2 });
  assert.deepEqual(S.tabCounts(null, null), { plugins: null, mcps: null, marketplace: null }, 'none before its section is read');
  assert.equal(S.matchesQuery('work', 'Work plan', ''), true);
  assert.equal(S.matchesQuery('work tree', 'Work plan', 'A tree of what is left'), true, 'every word, in any of them');
  assert.equal(S.matchesQuery('docs', 'Work plan'), false);
  assert.equal(S.matchesQuery('', 'anything'), true);
});

test('Hooks folds each source into one line with its count and its issues', () => {
  assert.deepEqual(S.hookLine({ hooks: new Array(11).fill({}), review: 11 }), { count: '11 hooks', issues: '1 issue' });
  assert.deepEqual(S.hookLine({ hooks: [{}], review: 0 }), { count: '1 hook', issues: '' });
  assert.equal(S.HOOKS_DOCS, 'https://developers.openai.com/codex/hooks');
  assert.match(CSS, /#nav \{[^}]*position: sticky;/, 'the sections stay in view while the page scrolls');
});

test('hooks go under their plugin, then the user\'s config and the projects\', with the ones waiting for trust counted', () => {
  const hooks = [
    { key: 'u', eventName: 'stop', source: 'user', trustStatus: 'trusted' },
    { key: 'p1', eventName: 'preToolUse', source: 'plugin', pluginId: 'wp@m', trustStatus: 'untrusted' },
    { key: 'p2', eventName: 'sessionStart', source: 'plugin', pluginId: 'wp@m', trustStatus: 'modified' },
    { key: 'r', eventName: 'postToolUse', source: 'project', trustStatus: 'trusted' },
    { key: 'm', eventName: 'stop', source: 'admin', trustStatus: 'managed', isManaged: true },
  ];
  const groups = S.hookGroups(hooks, { 'wp@m': 'Work plan' });
  assert.deepEqual(groups.map((g) => [g.title, g.hooks.length, g.review]), [['Work plan', 2, 2], ['User config', 1, 0], ['Project config', 1, 0], ['Admin config', 1, 0]]);
  assert.deepEqual(hooks.map((h) => S.reviewReason(h)), ['', 'New hook', 'Hook changed since last trusted', '', '']);
  assert.equal(S.needsReview(hooks[4]), false, 'a managed hook is always on');
  assert.deepEqual(['preToolUse', 'userPromptSubmit', 'somethingNew'].map(S.eventName), ['PreToolUse', 'UserPromptSubmit', 'SomethingNew']);
});

test('plugins of one name are told apart by their ids, and the ones not installed go apart', () => {
  const list = [{ id: 'core@aim', displayName: 'Builder' }, { id: 'pipes@aim', displayName: 'Builder' }, { id: 'wp@m', displayName: 'Work plan', installed: true }];
  assert.deepEqual(list.map((p) => S.pluginName(p, list)), [{ name: 'Builder', detail: 'core' }, { name: 'Builder', detail: 'pipes' }, { name: 'Work plan', detail: '' }]);
  assert.deepEqual(S.pluginGroups(list).installed.map((p) => p.id), ['wp@m']);
  const groups = S.hookGroups([{ key: 'a', source: 'plugin', pluginId: 'core@aim' }, { key: 'b', source: 'plugin', pluginId: 'pipes@aim' }], { 'core@aim': 'Builder', 'pipes@aim': 'Builder' });
  assert.deepEqual(groups.map((g) => [g.title, g.detail]), [['Builder', 'core'], ['Builder', 'pipes']]);
});

test('an MCP server reads as Codex reports it for the conversation, else as config.toml has it', () => {
  const tools = [{ name: 'a' }, { name: 'b' }];
  assert.equal(S.serverState({ enabled: true, status: 'connected', tools }), 'Connected · 2 tools');
  assert.equal(S.serverState({ enabled: false, status: null, tools: [] }), 'Disabled');
  assert.equal(S.serverState({ enabled: true, status: 'failed', toolsError: 'No such file', tools: [] }), 'Failed: No such file');
  assert.equal(S.serverState({ enabled: true, status: null, tools: [] }), 'Not started');
  assert.equal(S.serverHow({ command: 'npx', args: ['-y', 'srv'] }), 'npx -y srv');
  assert.deepEqual(S.serverGroups([{ name: 'a', configured: true }, { name: 'b', configured: false }]), { mine: [{ name: 'a', configured: true }], plugins: [{ name: 'b', configured: false }] });
});

test('the instructions box keeps what is being typed over what AGENTS.md holds', () => {
  assert.equal(S.instructionsShown(null, 'saved'), 'saved');
  assert.equal(S.instructionsShown('typing', 'saved'), 'typing');
});

test('the tab draws in the theme\'s colours, with the spacing and corners of the chat pages', () => {
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i);
  for (const m of CSS.matchAll(/border-radius: (\d+)px/g)) assert.ok(['4', '6', '8', '12', '50'].includes(m[1]) || m[0].includes('%'), m[0]);
});

test('Usage & billing says when a limit resets, the plan, the tokens and the spend limit as Codex does', () => {
  assert.equal(S.SECTIONS[S.SECTIONS.length - 1].label, 'Usage & billing');
  const now = 1e12;
  assert.equal(S.resetsIn(now + (2 * 1440 + 3 * 60 + 5) * 60000, now), 'Resets in 2d 3h');
  assert.equal(S.resetsIn(now + (4 * 60 + 7) * 60000, now), 'Resets in 4h 7m');
  assert.equal(S.resetsIn(now + 9 * 60000, now), 'Resets in 9m');
  assert.equal(S.resetsIn(now - 1, now), 'Resets now');
  assert.equal(S.resetsIn(0, now), '');
  assert.equal(S.planTitle({ planName: 'Pro' }), 'ChatGPT Pro');
  assert.equal(S.planTitle({ plan: 'plus' }), 'ChatGPT Plus');
  assert.deepEqual([S.tokens(52340000), S.tokens(123456), S.tokens(900)], ['52.3M', '123.5K', '900']);
  assert.equal(S.spendText({ unit: 'usd', used: 12.5, limit: 100 }), '$12.50 of $100 used');
  assert.equal(S.spendText({ unit: 'credits', used: 120, limit: 500 }), '120 of 500 credits used');
  assert.equal(S.spendText({ unlimited: true }), 'Unlimited');
});
