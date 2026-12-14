// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude engine's listPlugins() adds to a plugin's row for Claude Code's Plugins dialog
 * (src/engines/claude/program-dialogs.js): an installable plugin's install count and source, an installed plugin's load
 * errors and notes with their details, and its MCP servers with what a conversation's program says of each. The
 * program's answers are shaped like Claude Code 2.1.346's `plugin list --json [--available]` and mcp_status; names,
 * paths and counts are made up.
 */
const fs = require('fs');
const path = require('path');

/* The stand-in for `claude` run as a command line: `plugin list` prints the JSON file FAKE_LIST, `plugin marketplace
   list` an empty list. */
function fakeCli() {
  const fs = require('fs');
  const argv = process.argv.slice(2);
  if (argv[0] === 'plugin' && argv[1] === 'list') process.stdout.write(fs.readFileSync(process.env.FAKE_LIST, 'utf8'));
  else process.stdout.write('[]\n');
}

module.exports = async ({ eq, tmp, root }) => {
  const D = require(path.join(root, 'src', 'engines', 'claude', 'program-dialogs.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const launch = (args) => ({ command: '/fake/claude', args, env: {} });
  const listing = (answer, more = {}) => D.listPlugins({ launch, cwd: '/w', marketplaces: false, run: async () => ({ stdout: JSON.stringify(answer) }), ...more });

  /* ---------- installable plugins: install count and source ---------- */
  {
    const sha = '0123456789abcdef0123456789abcdef01234567';
    const available = [
      { pluginId: 'alpha@demo-market', name: 'alpha', description: 'In the marketplace', marketplaceName: 'demo-market', source: './plugins/alpha', installCount: 67930 },
      { pluginId: 'beta@demo-market', name: 'beta', description: 'A GitHub repo', marketplaceName: 'demo-market', source: { source: 'github', repo: 'example-owner/beta', sha } },
      { pluginId: 'gamma@demo-market', name: 'gamma', description: 'A repo at a ref', marketplaceName: 'demo-market', source: { source: 'github', repo: 'example-owner/gamma', ref: 'v2' } },
      { pluginId: 'delta@demo-market', name: 'delta', description: 'A git URL', marketplaceName: 'demo-market', version: '7.1.0', source: { source: 'url', url: 'https://github.com/example-owner/delta.git', sha }, installCount: 0 },
      { pluginId: 'eps@demo-market', name: 'eps', description: 'A folder of a repo', marketplaceName: 'demo-market', source: { source: 'git-subdir', url: 'https://github.com/example-owner/many.git', path: 'plugins/eps', ref: 'v1.5.5', sha }, installCount: 3592 },
      { pluginId: 'zeta@demo-market', name: 'zeta', description: 'From npm', marketplaceName: 'demo-market', source: { source: 'npm', package: '@example/zeta' } },
      { pluginId: 'eta@demo-market', name: 'eta', description: 'From a command', marketplaceName: 'demo-market', source: { source: 'command', command: 'example-tool plugin path', mode: 'link' }, installCount: '12' },
    ];
    const r = await listing({ installed: [], available }, { available: true });
    eq(r.available.map((p) => [p.id, p.installCount === undefined ? null : p.installCount]),
      [['alpha@demo-market', 67930], ['beta@demo-market', null], ['gamma@demo-market', null], ['delta@demo-market', 0], ['eps@demo-market', 3592], ['zeta@demo-market', null], ['eta@demo-market', null]],
      'an installable plugin has the install count the program gives, and none when the program gives no number');
    eq(r.available.map((p) => p.source), available.map((p) => p.source),
      'and its source as the program gives it: a path in its marketplace, or the kind with the repo, URL or package, the folder, the ref and the commit');
    eq(r.available.filter((p) => 'sourceIsCut' in p).length, 0, 'a source with no credential in it is not marked as cut');
    eq(r.available[3], { id: 'delta@demo-market', name: 'delta', description: 'A git URL', marketplace: 'demo-market', version: '7.1.0', installCount: 0, source: { source: 'url', url: 'https://github.com/example-owner/delta.git', sha } },
      'the fields the row had before are unchanged');
  }
  {
    const secret = [
      { pluginId: 'a@m', name: 'a', marketplaceName: 'm', source: { source: 'url', url: 'https://someone:p4ss@git.example.com/team/a.git?token=abc#top', sha: 'x' } },
      { pluginId: 'b@m', name: 'b', marketplaceName: 'm', source: { source: 'git-subdir', url: 'https://git.example.com/team/b.git?access_token=abc', path: 'b' } },
      { pluginId: 'c@m', name: 'c', marketplaceName: 'm', source: { source: 'url', url: 'someone:p4ss@git.example.com:team/c.git' } },
      { pluginId: 'd@m', name: 'd', marketplaceName: 'm', source: { source: 'url', url: 'ssh://git@git.example.com/team/d.git' } },
      { pluginId: 'e@m', name: 'e', marketplaceName: 'm', source: { source: 'url', url: 'git@git.example.com:team/e.git' } },
      { pluginId: 'f@m', name: 'f', marketplaceName: 'm', source: { source: 'url', url: 'https://tok3n@git.example.com/team/f.git' } },
    ];
    const r = await listing({ installed: [], available: secret }, { available: true });
    eq(r.available.map((p) => [p.source.url, p.sourceIsCut === true]), [
      ['https://git.example.com/team/a.git', true], ['https://git.example.com/team/b.git', true], [D.REDACTED_URL, true],
      ['ssh://git@git.example.com/team/d.git', false], ['git@git.example.com:team/e.git', false], ['https://git.example.com/team/f.git', true]],
    'a source loses a URL\'s user name, password, query and fragment, and a user:secret@host address entirely, and says it was cut; an ssh or git address with a user name alone is kept');
    eq([r.available[0].source.sha, r.available[1].source.path], ['x', 'b'], 'the source\'s other fields are kept');
  }

  /* ---------- installed plugins: load errors and notes ---------- */
  {
    const installed = [
      { id: 'broken@demo-market', version: '1.0.0', scope: 'user', enabled: true, errors: ['Manifest parse error: JSON Parse error: Unexpected EOF (in /w/plugins/broken/.claude-plugin/plugin.json)'],
        errorDetails: [{ type: 'manifest-parse-error', plugin: 'broken', path: '/w/plugins/broken/.claude-plugin/plugin.json', extra: 'dropped', size: 4 }] },
      { id: 'needs@demo-market', version: '1.0.0', scope: 'user', enabled: true,
        errors: ['Dependency "missing@demo-market" is not installed — run `claude plugin install missing@demo-market`, or check that its marketplace is added', 'Plugin directory not found at path: /w/plugins/needs.'],
        errorDetails: [{ type: 'dependency-unsatisfied', plugin: 'needs', dependency: 'missing@demo-market', needsOtherClaudeCodeVersion: true }, { type: 'generic-error' }] },
      { id: 'lost@gone-market', version: '1.0.0', scope: 'user', enabled: true, errors: ['Marketplace "gone-market" not found', 'Marketplace "gone-market" not found', 'Something else', 'And more'],
        errorDetails: [{ type: 'marketplace-not-found', marketplace: 'gone-market', registrationHidden: 'source' }, { type: 'marketplace-not-found', marketplace: 'gone-market', registrationHidden: 'somewhere-new' },
          'not an object', { plugin: 'lost' }] },
      { id: 'uneven@demo-market', version: '1.0.0', scope: 'user', enabled: true, errors: ['One', 'Two'], errorDetails: [{ type: 'generic-error' }] },
      { id: 'quiet@demo-market', version: '1.0.0', scope: 'user', enabled: true, errors: [], notes: [] },
      { id: 'noted@demo-market', version: '1.0.0', scope: 'user', enabled: true, notes: ['Default commands/ folder is ignored because the manifest sets "commands"'],
        noteDetails: [{ type: 'folder-shadowed-by-manifest', plugin: 'noted', component: 'commands', path: '/w/plugins/noted/commands' }] },
    ];
    const r = await listing(installed);
    const by = (id) => r.installed.find((p) => p.id === id);
    eq([by('broken@demo-market').errors, by('broken@demo-market').errorDetails],
      [installed[0].errors, [{ type: 'manifest-parse-error', plugin: 'broken', path: '/w/plugins/broken/.claude-plugin/plugin.json' }]],
      'a plugin that is not loaded has the program\'s words for why, and their details with only the fields Claude Code\'s panel reads');
    eq(by('needs@demo-market').errorDetails, [{ type: 'dependency-unsatisfied', plugin: 'needs', dependency: 'missing@demo-market', needsOtherClaudeCodeVersion: true }, { type: 'generic-error' }],
      'each error has its own details, in order, with whether a missing dependency needs another version of Claude Code');
    eq(by('lost@gone-market').errorDetails, [{ type: 'marketplace-not-found', marketplace: 'gone-market', registrationHidden: 'source' },
      { type: 'marketplace-not-found', marketplace: 'gone-market', registrationHidden: 'unrecognized' }, null, null],
    'why an added marketplace cannot be used is one the panel knows or "unrecognized", and details with no type are null');
    eq([by('uneven@demo-market').errors, 'errorDetails' in by('uneven@demo-market')], [['One', 'Two'], false], 'details that do not match the errors one for one are left out');
    eq(['errors', 'errorDetails', 'notes', 'noteDetails'].filter((k) => k in by('quiet@demo-market')), [], 'a plugin with no errors and no notes has neither');
    eq([by('noted@demo-market').notes, by('noted@demo-market').noteDetails, 'errors' in by('noted@demo-market')],
      [installed[5].notes, [{ type: 'folder-shadowed-by-manifest', plugin: 'noted', component: 'commands', path: '/w/plugins/noted/commands' }], false],
      'a plugin that loads with part of it not running has the program\'s notes and their details');
  }

  /* ---------- installed plugins: MCP servers and their status ---------- */
  {
    const installed = [
      { id: 'tools@demo-market', version: '0.3.0', scope: 'user', enabled: true, mcpServerNamespace: 'tools',
        mcpServers: { echo: { command: 'node', args: ['/w/echo.js'], env: { API_KEY: 'k' } }, missing: { command: '/w/none', args: [] }, copy: { command: 'node', args: ['/w/echo.js'] } } },
      { id: 'remote@demo-market', version: '1.0.0', scope: 'user', enabled: true, hasUserConfig: true, mcpServers: { api: { type: 'http', url: '${user_config.endpoint}' }, keyed: { type: 'http', url: 'https://mcp.example.com/x?key=abc' }, blank: { type: 'sse', url: '' } } },
      { id: 'odd@demo-market', version: '1.0.0', scope: 'user', enabled: true, mcpServerNamespace: 'odd', mcpServers: { ['__proto__']: { command: 'x' } } },
      { id: 'plain@demo-market', version: '1.0.0', scope: 'user', enabled: true },
    ];
    const status = { mcpServers: [
      { name: 'plugin:tools:echo', status: 'connected', serverInfo: { name: 'echo', version: '0.1.0' }, config: { type: 'stdio', command: 'node' }, transport: 'stdio', scope: 'dynamic', source: 'plugin', tools: [{ name: 'echo' }] },
      { name: 'plugin:tools:missing', status: 'failed', error: 'ENOENT: no such file or directory, posix_spawn \'stdio\'', scope: 'dynamic', source: 'plugin' },
      { name: 'plugin:remote:api', status: 'failed', error: 'URL is unset or invalid — open /plugin manage and configure remote options', scope: 'dynamic', source: 'plugin' },
      { name: 'plugin:remote:keyed', status: 'needs-auth', scope: 'dynamic', source: 'plugin' },
      { name: 'tools', status: 'connected', scope: 'user' },
    ] };
    const before = await listing(installed);
    eq([before.installed[0].mcpServerNamespace, before.installed[0].mcpServers, 'mcpStatusRead' in before, 'mcpStatusError' in before],
      ['tools', { echo: {}, missing: {}, copy: {} }, false, false],
      'a plugin lists the MCP servers it declares, under the namespace the program names them by; with no status asked for, none has a status');
    eq([before.installed[1].mcpServerNamespace, before.installed[1].mcpServers], ['remote', { api: { url: '${user_config.endpoint}' }, keyed: { url: 'https://mcp.example.com/x' }, blank: { url: '' } }],
      'with no namespace from the program it is the plugin\'s name, and a server at a URL has the URL, cut as a source is');
    eq([Object.keys(before.installed[2].mcpServers), Object.getPrototypeOf(before.installed[2].mcpServers) === Object.prototype], [['__proto__'], true], 'any server name is a key of its own');
    eq(['mcpServers', 'mcpServerNamespace'].filter((k) => k in before.installed[3]), [], 'a plugin that declares no MCP server has neither field');

    const asked = await listing(installed, { mcpStatus: status });
    eq([asked.mcpStatusRead, asked.installed[0].mcpServers, asked.installed[1].mcpServers], [true,
      { echo: { status: 'connected' }, missing: { status: 'failed', error: 'ENOENT: no such file or directory, posix_spawn \'stdio\'' }, copy: {} },
      { api: { url: '${user_config.endpoint}', status: 'failed', error: 'URL is unset or invalid — open /plugin manage and configure remote options' }, keyed: { url: 'https://mcp.example.com/x', status: 'needs-auth' }, blank: { url: '' } }],
    'with a conversation\'s mcp_status each server has the status and error the program gives it; a server the program does not run has none, and a server of the same name outside the plugin is not it');
    const ofList = await listing(installed, { mcpStatus: D.mcpOf(status) });
    const ofFn = await listing(installed, { mcpStatus: async () => status.mcpServers });
    eq([ofList.installed[0].mcpServers, ofFn.installed[0].mcpServers, ofFn.mcpStatusRead], [asked.installed[0].mcpServers, asked.installed[0].mcpServers, true],
      'the status may be given as the list the conversation\'s statusInfo() has, or as a function that reads it');
    const failed = await listing(installed, { mcpStatus: async () => { throw new Error('Claude Code is not running.'); } });
    eq([failed.mcpStatusError, 'mcpStatusRead' in failed, failed.installed[0].mcpServers], ['Claude Code is not running.', false, { echo: {}, missing: {}, copy: {} }],
      'when the status cannot be read the list says why and still lists the servers');
    const empty = await listing(installed, { mcpStatus: [] });
    eq([empty.mcpStatusRead, empty.installed[0].mcpServers], [true, { echo: {}, missing: {}, copy: {} }], 'an empty status list is read: none of the plugin\'s servers runs');
    let started = 0;
    const order = [];
    const slow = await D.listPlugins({ launch, cwd: '/w', marketplaces: false,
      mcpStatus: () => { started++; order.push('status'); return new Promise((res) => setTimeout(() => res(status), 30)); },
      run: async () => { order.push('list'); await new Promise((res) => setTimeout(res, 20)); order.push('listed'); return { stdout: JSON.stringify(installed) }; } });
    eq([started, order, slow.installed[0].mcpServers.echo], [1, ['list', 'status', 'listed'], { status: 'connected' }], 'the status is read once, while the program lists its plugins');
    const noList = await D.listPlugins({ launch: () => null, cwd: '/w', marketplaces: false, mcpStatus: async () => { throw new Error('unused'); } });
    eq([noList.error, 'mcpStatusError' in noList], ['No Claude Code program was found.', false], 'a list that fails says only that');
  }

  /* ---------- marketplaces ---------- */
  {
    const run = async (command, args) => (args.includes('marketplace')
      ? { stdout: JSON.stringify([{ name: 'm1', source: 'git', url: 'https://someone:p4ss@git.example.com/team/m.git' }, { name: 'm2', source: 'github', repo: 'example-owner/m2' }]) }
      : { stdout: '[]' });
    const r = await D.listPlugins({ launch, cwd: '/w', run });
    eq(r.marketplaces, [{ name: 'm1', source: 'git', path: 'https://git.example.com/team/m.git' }, { name: 'm2', source: 'github', path: 'example-owner/m2' }],
      'a marketplace\'s address is cut as a plugin\'s source is, so a link built from it for a plugin in it carries no credential');
  }

  /* ---------- through the engine ---------- */
  {
    const dir = tmp('plugin-rows-cli');
    const cli = path.join(dir, 'fake-claude-cli.js');
    const listFile = path.join(dir, 'list.json');
    fs.writeFileSync(cli, `'use strict';\n(${fakeCli.toString()})();\n`);
    fs.writeFileSync(listFile, JSON.stringify({
      installed: [{ id: 'tools@demo-market', version: '0.3.0', scope: 'user', enabled: true, mcpServers: { echo: { command: 'node' } }, mcpServerNamespace: 'tools',
        errors: ['Plugin directory not found at path: /w/tools.'], errorDetails: [{ type: 'generic-error' }], notes: ['A note'], noteDetails: [{ type: 'broken-wikilink', plugin: 'tools' }] }],
      available: [{ pluginId: 'alpha@demo-market', name: 'alpha', description: 'x', marketplaceName: 'demo-market', source: { source: 'github', repo: 'example-owner/alpha', sha: 'abc' }, installCount: 42 }],
    }));
    const chan = { name: 'Claude Code', program: process.execPath, args: [cli], env: { FAKE_LIST: listFile } };
    const engine = createEngine({ env: { PATH: process.env.PATH, CLAUDE_CONFIG_DIR: tmp('plugin-rows-config') }, storageDir: tmp('plugin-rows-store'), channels: () => [chan], log: () => {} });
    try {
      const r = await engine.listPlugins({ cwd: tmp('plugin-rows-work'), available: true });
      const row = r.installed[0];
      eq([row.errors, row.errorDetails, row.notes, row.noteDetails, row.mcpServerNamespace, row.mcpServers],
        [['Plugin directory not found at path: /w/tools.'], [{ type: 'generic-error' }], ['A note'], [{ type: 'broken-wikilink', plugin: 'tools' }], 'tools', { echo: {} }],
        'the engine\'s listPlugins() gives a window an installed plugin\'s errors, notes and MCP servers');
      eq([r.available[0].installCount, r.available[0].source], [42, { source: 'github', repo: 'example-owner/alpha', sha: 'abc' }], 'and an installable plugin\'s install count and source');
      const work = tmp('plugin-rows-conv');
      const c = await engine.createSession(work, {});
      const named = await engine.listPlugins({ cwd: work, conversation: c.id });
      const unnamed = await engine.listPlugins({ cwd: work, conversation: 'not-a-conversation-here' });
      eq([named.mcpStatusRead, named.installed[0].mcpServers, 'mcpStatusRead' in unnamed, 'mcpStatusError' in unnamed], [true, { echo: {} }, false, false],
        'naming a conversation whose program does not run reads its servers as not running, and naming none here asks for no status');
    } finally {
      await engine.dispose();
    }
  }
};
