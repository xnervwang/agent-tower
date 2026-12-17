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

test('the sections are those of Codex\'s settings page that Agent Tower draws, Usage & billing after Personalization', () => {
  assert.deepEqual(S.SECTIONS.map((s) => s.label), ['General', 'Configuration', 'Personalization', 'Usage & billing', 'MCP servers', 'Hooks', 'Plugins', 'Skills']);
  assert.equal(S.SECTIONS.find((s) => s.id === 'plugins').subtitle, 'Manage plugins, skills, and MCPs', 'as Codex\'s Plugins says');
  assert.deepEqual(S.SECTIONS.slice(1, 3).map((s) => s.subtitle), ['Configure approval policy and sandbox settings', 'Choose what the assistant remembers and how it responds']);
});

test('Usage & billing is listed with a ChatGPT sign-in, Plugins while the plugins feature is on, else Skills', () => {
  const ids = (nav) => S.visibleSections(nav).map((s) => s.id);
  assert.deepEqual(ids({}), ['general', 'configuration', 'personalization', 'mcp', 'hooks', 'plugins'], 'six, as Codex\'s page without a ChatGPT sign-in');
  assert.deepEqual(ids({ usage: true }), ['general', 'configuration', 'personalization', 'usage', 'mcp', 'hooks', 'plugins']);
  assert.deepEqual(ids({ plugins: false }), ['general', 'configuration', 'personalization', 'mcp', 'hooks', 'skills']);
});

test('General has Codex\'s rows, Send message its three ways, ⌘ on macOS', () => {
  assert.deepEqual(S.SEND_CHOICES.map((c) => c.label), ['Enter', 'Ctrl + Enter for multiline prompts', 'Ctrl + Enter always']);
  assert.deepEqual(S.sendChoices('darwin').map((c) => c.label), ['Enter', '⌘ + Enter for multiline prompts', '⌘ + Enter always']);
  assert.deepEqual(S.sendChoices('win32').map((c) => c.label), S.SEND_CHOICES.map((c) => c.label));
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  for (const words of ['App language', 'Auto detect', 'Review delivery', 'Show context usage', 'Send message', 'Follow-up behavior', "'Composer'"]) assert.ok(page.includes(words), words);
});

test('Send message\'s description follows the way chosen, and Follow-up behavior\'s names the shortcut that does the other', () => {
  assert.equal(S.sendDescription('enter', 'linux'), 'Choose when Enter sends a prompt or inserts a new line');
  assert.equal(S.sendDescription('cmdAlways', 'linux'), 'Choose when Enter sends a prompt or inserts a new line');
  assert.equal(S.sendDescription('cmdIfMultiline', 'linux'), 'Use Enter to send a single line or Ctrl+⏎ to send a multiline message');
  assert.equal(S.sendDescription('cmdIfMultiline', 'darwin'), 'Use Enter to send a single line or ⌘⏎ to send a multiline message');
  const tail = ' to do the opposite for one message';
  assert.equal(S.followUpDescription('enter', 'linux'), `Queue follow-ups while Codex runs or steer the current run. Press Ctrl+⏎${tail}`);
  assert.equal(S.followUpDescription('cmdAlways', 'linux'), `Queue follow-ups while Codex runs or steer the current run. Press Ctrl+Shift+⏎${tail}`);
  assert.equal(S.followUpDescription('cmdIfMultiline', 'darwin'), `Queue follow-ups while Codex runs or steer the current run. Press ⇧⌘⏎${tail}`);
  assert.equal(S.followUpDescription('enter', 'darwin'), `Queue follow-ups while Codex runs or steer the current run. Press ⌘⏎${tail}`);
});

test('the sections carry their names, with a button folding them to icons', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  assert.match(page, /nav-name/, 'a name beside each icon');
  assert.match(page, /nav-fold/, 'a button folding the names away');
  assert.match(page, /b\.setAttribute\('aria-label', s\.label\)/);
});

test('MCP servers and Plugins count the plugins installed, the servers, the skills and the marketplaces in their tabs, and search by name', () => {
  const mcp = { servers: [{ name: 'a', configured: true }, { name: 'b', configured: true }, { name: 'wp', configured: false }] };
  const plugins = { plugins: [{ id: 'wp@m1', installed: true, marketplace: 'm1' }, { id: 'x@m1', installed: false, marketplace: 'm1' }, { id: 'y@m2', marketplace: 'm2' }] };
  assert.deepEqual(S.tabCounts(mcp, plugins, { skills: [{ name: 's' }] }), { plugins: 1, apps: 0, mcps: 2, skills: 1, marketplace: 2 });
  assert.deepEqual(S.tabCounts(null, null), { plugins: null, apps: 0, mcps: null, skills: null, marketplace: null }, 'none before its section is read');
  assert.equal(S.matchesQuery('work', 'Work plan', ''), true);
  assert.equal(S.matchesQuery('work tree', 'Work plan', 'A tree of what is left'), true, 'every word, in any of them');
  assert.equal(S.matchesQuery('docs', 'Work plan'), false);
  assert.equal(S.matchesQuery('', 'anything'), true);
});

test('the tabs show MCPs always, the others while the plugins feature is on and they count one or more', () => {
  const ids = (counts, on) => S.tabsShown(counts, on).map((t) => t.id);
  assert.deepEqual(ids({ plugins: 0, apps: 0, mcps: 0, skills: 0, marketplace: 0 }, true), ['mcps']);
  assert.deepEqual(ids({ plugins: 2, apps: 0, mcps: 1, skills: 4, marketplace: 1 }, true), ['plugins', 'mcps', 'skills', 'marketplace'], 'in Codex\'s order, no Apps without a ChatGPT sign-in');
  assert.deepEqual(ids({ plugins: 2, apps: 0, mcps: 1, skills: 4, marketplace: 1 }, false), ['mcps']);
  assert.deepEqual(S.marketplacesOf({ plugins: [{ id: 'a@m', marketplace: 'm' }, { id: 'b@m', marketplace: 'm' }] }), [{ name: 'm', path: null, pluginCount: 2 }],
    'the marketplaces from their plugins while Codex does not list them');
  assert.deepEqual(S.marketplacesOf({ marketplaces: [{ name: 'm', pluginCount: 3, git: true }] }), [{ name: 'm', pluginCount: 3, git: true }]);
});

test('Hooks folds each source into one line: its count, its folder\'s load issues and the hooks that need review, apart', () => {
  assert.deepEqual(S.hookLine({ hooks: new Array(11).fill({}), review: 11 }), { count: '11 hooks', issues: '11 need review' });
  assert.deepEqual(S.hookLine({ hooks: new Array(3).fill({}), review: 1 }, 2), { count: '3 hooks', issues: '2 issues · 1 needs review' });
  assert.deepEqual(S.hookLine({ hooks: [{}], review: 0 }, 1), { count: '1 hook', issues: '1 issue' });
  assert.deepEqual(S.hookLine({ hooks: [{}], review: 0 }), { count: '1 hook', issues: '' });
  assert.equal(S.HOOKS_DOCS, 'https://developers.openai.com/codex/hooks');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  assert.match(page, /'Reload hooks'/, 'Hooks\' reload is Reload hooks, its tooltip and its name');
  assert.match(CSS, /#nav \{[^}]*position: sticky;/, 'the sections stay in view while the page scrolls');
});

test('Configuration has Codex\'s subtitle and docs, a box for each warning and the file line it names', () => {
  assert.equal(S.CONFIG_DOCS, 'https://developers.openai.com/codex/config-basic');
  assert.equal(S.warningFile({ path: '/h/config.toml', range: { start: { line: 3, column: 7 } } }), 'File: /h/config.toml (line 3, column 7)');
  assert.equal(S.warningFile({ path: '/h/rules/x.rules' }), 'File: /h/rules/x.rules');
  assert.equal(S.warningFile({ summary: 'no file' }), '');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  for (const words of ['Restart Codex after editing to apply changes ', "'Docs'", "'Open file'", 'Edit your config to customize agent behavior']) assert.ok(page.includes(words), words);
  assert.doesNotMatch(page, /Codex's own configuration file/);
});

test('Personalization has Codex\'s words for AGENTS.md and the memories, of the computer Codex\'s page calls Local', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  assert.equal(S.HOST_NAME, 'Local');
  for (const words of ['Applies on the selected computer. Edit its AGENTS.md file to set instructions for Codex. Repository instructions may also apply. ',
    'Configure how Codex manages memory for ${HOST_NAME}. ', 'Delete all Codex memories for ${HOST_NAME}',
    'Create memories from chats on ${HOST_NAME} and use them to personalize future chats on ${HOST_NAME}']) assert.ok(page.includes(words), words);
  assert.equal(S.AGENTS_DOCS, 'https://developers.openai.com/codex/guides/agents-md/#create-global-guidance');
  assert.equal(S.MEMORY_DOCS, 'https://developers.openai.com/codex/memories');
  assert.doesNotMatch(page, /Open AGENTS\.md|Choose what Codex remembers and how it works/);
  assert.match(page, /\(e\.ctrlKey \|\| e\.metaKey\)[^\n]*'s'/, 'Ctrl+S, Cmd+S, saves');
});

test('an MCP server\'s form reads config.toml\'s table and writes it back as Codex\'s page does', () => {
  const f = S.mcpForm({ name: 'echo', config: { command: 'npx', args: ['-y', 'srv'], env: { A: '1' }, enabled: true, startup_timeout_sec: 20 } });
  assert.deepEqual([f.existing, f.transport, f.command, f.args, f.env, f.envVars, S.mcpFormTitle(f)], [true, 'stdio', 'npx', ['-y', 'srv'], [{ key: 'A', value: '1' }], [''], 'Update Echo MCP']);
  f.args.push('');
  f.envVars = [' PATH ', ''];
  assert.deepEqual(S.mcpConfig(f), { config: { enabled: true, startup_timeout_sec: 20, command: 'npx', args: ['-y', 'srv'], env: { A: '1' }, env_vars: ['PATH'] } },
    'empty rows left out, the settings the form does not edit kept');
  const n = S.mcpForm(null);
  assert.deepEqual([n.existing, n.transport, S.mcpFormTitle(n)], [false, 'stdio', 'Connect to a custom MCP']);
  Object.assign(n, { name: 'web', transport: 'http', url: 'https://x/mcp', bearer: ' TOKEN ', headers: [{ key: 'X-A', value: 'b' }, { key: 'x-a', value: 'c' }] });
  assert.deepEqual(S.mcpConfig(n), { duplicate: { field: 'http_headers', key: 'x-a' } }, 'headers are one whatever their case');
  n.headers = [{ key: 'X-A', value: 'b' }];
  n.envHeaders = [{ key: 'X-K', value: '' }];
  assert.deepEqual(S.mcpConfig(n), { config: { enabled: true, url: 'https://x/mcp', bearer_token_env_var: 'TOKEN', http_headers: { 'X-A': 'b' } } }, 'an env header with no variable is left out');
  assert.equal(S.mcpFormTitle({ existing: true, name: 'MyServer' }), 'Update MyServer MCP');
  assert.equal(S.MCP_DOCS, 'https://developers.openai.com/codex/mcp/');
});

test('MCP servers say none is connected, Authenticate a server waiting for its sign-in, Restart extension after a change', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  for (const words of ["'No MCP servers connected'", "s.authStatus === 'notLoggedIn'", "'Restart extension'", "d.restart === true"]) assert.ok(page.includes(words), words);
  assert.doesNotMatch(page, /No MCP servers in config\.toml/);
});

test('Plugins: Browse directory opens Codex\'s directory, Add has the server form and Add plugin marketplace', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  for (const words of ["send({ type: 'openBrowse' })", "'Add plugin marketplace'", "'Enter a marketplace source'", "'Only Git marketplaces can be upgraded'",
    "'Only configured marketplaces can be removed'", "'No marketplaces found'", "'No skills found'"]) assert.ok(page.includes(words), words);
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
  for (const m of CSS.matchAll(/border-radius: (\d+)px/g)) assert.ok(['4', '6', '8', '10', '12', '50'].includes(m[1]) || m[0].includes('%'), m[0]);
  /* 10px: Add server, Codex's secondary button in its toolbar size, as Codex's page rounds it. */
  assert.equal([...CSS.matchAll(/border-radius: 10px/g)].length, 1);
  assert.match(CSS, /\.secondary\.add \{[^}]*border-radius: 10px;/);
});

test('Usage & billing says when a limit resets as Codex does: the minutes rounded up, the whole date on hover', () => {
  const now = 1e12;
  assert.equal(S.resetsIn(now + (2 * 1440 + 3 * 60 + 5) * 60000, now), 'Resets in 2d 3h');
  assert.equal(S.resetsIn(now + (4 * 60 + 7) * 60000, now), 'Resets in 4h 7m');
  assert.equal(S.resetsIn(now + 9 * 60000, now), 'Resets in 9m');
  assert.equal(S.resetsIn(now + 9.2 * 60000, now), 'Resets in 10m', 'up, as Codex\'s page counts');
  assert.equal(S.resetsIn(now + 30000, now), 'Resets in 1m');
  assert.equal(S.resetsIn(now - 1, now), 'Resets now');
  assert.equal(S.resetsIn(0, now), '');
  assert.match(S.resetsAtWords(Date.UTC(2026, 11, 20, 15, 4, 5)), /^Sunday, December 20, 2026 at \d{1,2}:04:05 [AP]M /);
  assert.equal(S.resetsAtWords(0), '');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  assert.match(page, /when\.title = resetsAtWords\(resetsAt\)/);
});

test('a limit\'s window is named as Usage & billing names it, not as /status does', () => {
  assert.deepEqual([300, 10080, 1440, 43200, 120, 4320, 20160, 525600, 30].map(S.windowLabel),
    ['5-hour limit', 'Weekly limit', 'Daily usage limit', 'Monthly usage limit', '2h usage limit', '3d usage limit', '2 Weeks usage limit', 'Annual usage limit', '30m usage limit']);
  assert.equal(S.windowLabel(290), '5-hour limit', 'within 5% of the length');
});

test('Plan limits are the main limit\'s, the Spark model\'s apart, no other; a limit is low at 10% left', () => {
  const limits = [{ limitId: 'codex', limitName: null, windowMins: 300 }, { limitId: 'codex', limitName: null, windowMins: 10080 },
    { limitId: 'spark', limitName: 'GPT-5.3-Codex-Spark', windowMins: 300 }, { limitId: 'other', limitName: 'something_else', windowMins: 300 }];
  const g = S.limitGroups(limits);
  assert.deepEqual([g.plan.map((l) => l.windowMins), g.spark.map((l) => l.limitId)], [[300, 10080], ['spark']]);
  assert.deepEqual(S.limitGroups([{ limitName: 'gpt_5.3 codex_spark' }]).spark.length, 1, 'the name compared as Codex\'s page does');
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  assert.match(page, /share <= 10 \? ' low'/);
  assert.ok(page.includes("group('GPT-5.3-Codex-Spark usage limits')"));
});

test('Your plan is drawn for a personal plan only, Pro by its tier', () => {
  assert.deepEqual(['free', 'go', 'plus', 'prolite', 'pro', 'promax'].map((plan) => S.planTitle({ plan })),
    ['ChatGPT Free', 'ChatGPT Go', 'ChatGPT Plus', 'ChatGPT Pro 100', 'ChatGPT Pro 200', 'ChatGPT Pro 500']);
  assert.deepEqual(['business', 'enterprise', 'edu', '', null].map((plan) => S.planTitle({ plan })), ['', '', '', '', '']);
  assert.equal(S.planTitle({ plan: 'PRO', planName: 'Pro' }), 'ChatGPT Pro 200');
});

test('a usage reset says only when it expires, without the year, and Confirm is the primary button', () => {
  assert.match(S.expiresWords(Date.UTC(2026, 11, 20, 12)), /^Expires Dec 20, \d{1,2}:00 [AP]M \S+$/);
  assert.doesNotMatch(S.expiresWords(Date.UTC(2026, 11, 20, 12)), /2026/);
  assert.equal(S.expiresWords(null), '');
  assert.deepEqual(S.resetRows({ available: 2, credits: [{ id: 'a', status: 'available' }, { id: 'b', status: 'redeemed' }, { id: 'c', status: 'pending' }] }).map((c) => c.id), ['a'],
    'only those still available');
  assert.deepEqual(S.resetRows({ available: 1, credits: [] }), [null], 'one automatic row when only the count is known');
  assert.deepEqual(S.resetRows({ available: 0, credits: null }), []);
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  assert.match(page, /button\(confirming \? 'primary' : 'secondary', confirming \? 'Confirm' : 'Use reset'/);
});

test('Usage & billing has nothing Codex\'s page does not: no limit-reached lines, Credits, Spend limit or Token usage', () => {
  const page = fs.readFileSync(path.join(ROOT, 'media', 'codex-settings.js'), 'utf8');
  for (const gone of ['Limit reached: ', 'The plan\\\'s usage is used up', 'Codex reported no limits for this plan', "row('Credits'", "row('Spend limit'", "group('Token usage')"]) {
    assert.ok(!page.includes(gone), gone);
  }
  assert.equal(S.spendText({ unit: 'usd', used: 12.5, limit: 100 }), '$12.50 of $100 used');
  assert.equal(S.spendText({ unit: 'credits', used: 120, limit: 500 }), '120 of 500 credits used');
});
