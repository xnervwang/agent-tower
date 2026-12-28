// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /plugin install <plugin>@<marketplace> and /plugin install <plugin> --marketplace <source>, as Claude Code's panel
 * reads them (chat/src/host/claude-extras.js pluginInstallOf(), chat/media/page-extras.js typedPageCommand() and
 * runsWhenPicked(), chat/media/claude-extras.js installOutcome()): the words after /plugin, /plugins or /marketplace
 * that ask to install a plugin open the Plugins dialog with the request, any other words go to the program, /plugin
 * picked from the menu still opens the dialog at once; and what the dialog makes of a request from its lists. The
 * Plugins dialog as the page draws it is checked in chat/test/ui/claude-plugin-install-step.test.js. Plugin and
 * marketplace names are made up.
 */
const path = require('path');

module.exports = async ({ eq, bad, wait, tmp, root }) => {
  const block = async (name, fn) => {
    try { await fn(); } catch (e) { bad(`${name}: threw ${String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')}`); }
  };

  /* ── the words after /plugin ── */
  await block('the words after /plugin', async () => {
    const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
    const of = X.pluginInstallOf;
    eq([of('install demo-widget@example-market'), of('i demo-widget --marketplace example-org/example-market'), of('INSTALL demo-widget --marketplace=https://example.invalid/m.git'),
      of('install @demo-scope/widget@example-market'), of('install demo-widget'), of('list'), of('install -demo'), of('install demo/widget@example-market'),
      of('install demo-widget --marketplace -x'), of('install demo-widget@one@two')],
    [{ pluginName: 'demo-widget', marketplaceName: 'example-market' }, { pluginName: 'demo-widget', marketplaceSource: 'example-org/example-market' },
      { pluginName: 'demo-widget', marketplaceSource: 'https://example.invalid/m.git' }, { pluginName: '@demo-scope/widget', marketplaceName: 'example-market' }, { pluginName: 'demo-widget' },
      null, null, null, null, null],
    'host: install or i, the plugin\'s name (or @scope/name), then @<marketplace> or --marketplace <source>; any other words are no install');
  });

  /* ── the host opens the dialog with the request, and passes other words on ── */
  await block('the host opens the dialog with the request, and passes other words on', async () => {
    const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
    const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
    const posted = [];
    const sent = [];
    const conv = { id: 'conv-plugins', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [] };
    const x = X.createClaudeExtras({ vscode: createFakeVscode(), conversation: conv, engine: () => null, post: (m) => posted.push(m), send: (t) => { sent.push(t); }, passesWords: true,
      limitFile: path.join(tmp('plugin-step-limits'), 'l.json'), noticeFile: path.join(tmp('plugin-step-notices'), 'n.json') });
    const row = x.pageCommands().find((c) => c.name === 'plugin');
    x.run('plugin', 'install demo-widget@example-market');
    x.run('plugins', 'i demo-widget --marketplace example-org/example-market');
    x.run('marketplace', 'install demo-widget');
    x.run('plugin', '');
    await x.run('plugin', 'list');
    await wait(10);
    const opened = posted.filter((m) => m.type === 'claudeOpenDialog').map(({ type, ...rest }) => rest);
    eq([row && row.args, row && row.aliases, opened, sent],
      [true, ['plugins', 'marketplace'], [{ kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceName: 'example-market' } },
        { kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceSource: 'example-org/example-market' } }, { kind: 'plugins', install: { pluginName: 'demo-widget' } }, { kind: 'plugins' }],
      ['/plugin list']],
      'host: /plugin takes the words typed after it; an install opens the Plugins dialog with it, by any of the command\'s names; /plugin alone opens the dialog; other words go to the program');
    x.dispose();
  });

  /* ── the page hands the words over, and runs /plugin picked from the menu ── */
  await block('the page hands the words over, and runs /plugin picked from the menu', async () => {
    const P = require(path.join(root, 'chat', 'media', 'page-extras.js'));
    const page = [{ name: 'plugin', aliases: ['plugins', 'marketplace'], over: true, args: true }, { name: 'clear', aliases: ['reset'], over: true }];
    const agent = [{ name: 'plugins' }, { name: 'reset' }];
    eq([P.typedPageCommand('/plugin install demo-widget@example-market', page, agent), P.typedPageCommand('/plugins install demo-widget@example-market', page, agent),
      P.typedPageCommand('/marketplace i demo-widget --marketplace a/b', page, agent), P.typedPageCommand('/reset now', page, agent),
      P.runsWhenPicked({ page: true, run() {}, name: 'plugin' }, 'Claude Code'), P.runsWhenPicked({ page: true, run() {}, name: 'plugin' }, 'OpenCode')],
    [{ name: 'plugin', text: 'install demo-widget@example-market' }, { name: 'plugins', text: 'install demo-widget@example-market' }, { name: 'marketplace', text: 'i demo-widget --marketplace a/b' },
      null, true, false],
    'page: /plugin and its other names typed with words go to the host, even where the program has a command of that name; one that takes no words does not; /plugin picked opens at once on a Claude Code page');
  });

  /* ── what the dialog makes of a request ── */
  await block('what the dialog makes of a request', async () => {
    const E = require(path.join(root, 'chat', 'media', 'claude-extras.js'));
    const markets = [{ name: 'example-market', source: 'github', path: 'Example-Org/Example-Market' }, { name: 'folder-market', source: 'directory', path: '/m/folder' }];
    const avail = [{ id: 'demo-widget@example-market', name: 'demo-widget', marketplace: 'example-market' }, { id: 'other-tool@folder-market', name: 'other-tool', marketplace: 'folder-market' }];
    const d = (more = {}) => ({ installed: [], available: avail, marketplaces: markets, ...more });
    const named = (pluginName, marketplaceName, more = {}) => ({ pluginName, marketplaceName, marketplaceSource: '', marketplaceAdded: true, ...more });
    const sourced = (pluginName, marketplaceSource, more = {}) => ({ pluginName, marketplaceName: null, marketplaceSource, marketplaceAdded: false, ...more });
    const o = (data, r, x) => E.installOutcome(data, r, x);
    eq([o(d(), named('demo-widget', 'example-market')), o(d(), named('demo-widget', 'example-market'), { loadingMore: true }), o(null, named('demo-widget', 'example-market')),
      o(d({ error: 'no list' }), named('demo-widget', 'example-market')),
      o(d(), sourced('demo-widget', 'example-org/example-market')), o(d(), sourced('demo-widget', 'https://github.com/example-org/example-market.git')),
      o(d(), sourced('other-tool', '/m/folder')), o(d(), sourced('demo-widget', 'git@github.com:another/place.git')),
      o(d(), sourced('demo-widget', 'another/place', { added: true })),
      o(d({ installed: [{ id: 'demo-widget@example-market' }] }), named('demo-widget', 'example-market')),
      o(d({ available: [], availableError: 'timed out' }), named('demo-widget', 'example-market')),
      o(d(), named('demo-widget', 'claude-plugins-official')), o(d(), named('demo-widget', 'nowhere-market')),
      o(d(), named('missing-tool', 'example-market')), o(d(), named('missing-tool', 'example-market', { refreshed: true }))].map((x) => [x.kind, x.id || '', x.marketplaceName === undefined ? '-' : x.marketplaceName]),
    [['scope', 'demo-widget@example-market', 'example-market'], ['wait', '', 'example-market'], ['wait', '', '-'], ['unlisted', '', '-'],
      ['scope', 'demo-widget@example-market', 'example-market'], ['scope', 'demo-widget@example-market', 'example-market'],
      ['scope', 'other-tool@folder-market', 'folder-market'], ['confirm', '', '-'], ['unpicked', '', '-'],
      ['installed', 'demo-widget@example-market', 'example-market'], ['failed', '', 'example-market'],
      ['official', '', 'claude-plugins-official'], ['not-added', '', 'nowhere-market'], ['not-in-copy', '', 'example-market'], ['not-in', '', 'example-market']],
    'page: the install step of the plugin found in the marketplace named, or the one its source names (GitHub by repository, others by path); the step that asks to trust a source not added; and why not, otherwise, in the panel\'s order');
    eq([E.githubRepoOf('Example-Org/Example-Market'), E.githubRepoOf('https://github.com/a/b/'), E.githubRepoOf('ssh://git@github.com/a/b.git'), E.githubRepoOf('https://example.invalid/a/b'),
      E.githubRepoOf('a/b#main'), E.marketOfSource('', markets)], ['example-org/example-market', 'a/b', 'a/b', '', '', ''],
      'page: the GitHub repository a source names, in lower case');
  });
};
