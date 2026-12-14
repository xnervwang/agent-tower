// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's own settings and information as the engine gives them to a page (src/engines/codex/settings.js), against the
 * stand-in app-server with test/fake-codex/settings.js: the skills for `$`, the MCP servers, hooks and plugins with the
 * changes Codex's settings page makes to them, AGENTS.md and the memories, config.toml, signing out and feedback, each
 * sent as Codex's page sends it; what /status shows (account.js statusInfo); the model provider named in the account rows
 * and the information box when it takes no OpenAI sign-in; a skill or plugin picked in the message box going with the
 * message; Show Status saying how far the work plan plugin is taken over; and the skill list beside the plans written,
 * as Codex Plus writes it, only once the conversation has had a turn, and judged again as that turn ends. The changes are
 * read again from an engine started afresh, as after a reload.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const settingsFake = path.join(root, 'test', 'fake-codex', 'settings.js');
  const accountFake = path.join(root, 'test', 'fake-codex', 'account.js');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const load = (name) => { try { return require(path.join(dir, name)); } catch (e) { return { loadError: e.message }; } };
  const settings = load('settings.js');
  const account = require(path.join(dir, 'account.js'));
  const status = require(path.join(dir, 'status.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { PLUGIN_ID, HOOK_KEY } = require(settingsFake);

  const log = path.join(tmp('codex-settings-log'), 'requests.jsonl');
  const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const home = tmp('codex-settings-home');
  const stateFile = path.join(tmp('codex-settings-state'), 'config.json');
  fs.writeFileSync(stateFile, JSON.stringify({ config: { mcp_servers: { echo: { command: '/bin/echo-mcp', args: ['--stdio'], enabled: true, env: { TOKEN: 'secret' } }, gone: { url: 'https://mcp.example.com/x' } } } }));
  const child = '01a2cccc-0000-7000-8000-000000000009';
  const first = '01a20000-0000-7000-8000-000000000001';
  const main = { limitId: 'codex', limitName: null, planType: 'pro', rateLimitReachedType: null, credits: null,
    primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: 1797200000 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: 1797700000 } };
  const spark = { limitId: 'codex_spark', limitName: 'gpt_spark', primary: { usedPercent: 3, windowDurationMins: 2880, resetsAt: null }, secondary: null };
  const chatgpt = { account: { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'pro' }, requiresOpenaiAuth: true },
    rateLimits: { rateLimits: main, rateLimitsByLimitId: { codex: main, codex_spark: spark }, ordinaryUsageAllowed: true }, usage: { summary: { lifetimeTokens: 10 }, dailyUsageBuckets: [] } };
  const channel = (env = {}) => ({ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: [accountFake, settingsFake].join(path.delimiter), FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: stateFile, CODEX_HOME: home, ...env } });
  const engineWith = (env, more = {}) => createEngine({ channels: () => [channel(env)], env: process.env, home: tmp('codex-settings-userhome'), ...more });

  /* ── what the parts make of Codex's answers ── */
  await section('the shapes', async () => {
    eq(typeof settings.create, 'function', `the settings part is there (${settings.loadError || 'loaded'})`);
    if (typeof settings.create !== 'function') return;
    eq(['agent-work-plan@codex-plus', 'my_tool-kit@x', ''].map(settings.pluginWords), ['Agent Work Plan', 'My Tool Kit', ''],
      'a skill\'s plugin is named as Codex\'s `$` list names it: the id before the "@", each word capitalised');
    const skills = settings.skillsOf({ skills: [
      { name: 'demo', description: 'Long text', shortDescription: 'Short', path: '/a/SKILL.md', scope: 'user', enabled: true },
      { name: 'p:s', description: 'From a plugin', path: '/b/SKILL.md', scope: 'user', enabled: true, pluginId: 'agent-work-plan@agent-tower' },
      { name: 'sys', description: 'Built in', path: '/c/SKILL.md', scope: 'system', enabled: true, interface: { displayName: 'System skill' } },
      { name: 'repo', description: 'Repo', path: '/d/SKILL.md', scope: 'repo', enabled: true },
      { name: 'adm', description: 'Admin', path: '/e/SKILL.md', scope: 'admin', enabled: true },
      { name: 'off', description: 'Off', path: '/f/SKILL.md', scope: 'user', enabled: false },
      { name: 'demo', description: 'Long text', path: '/a/SKILL.md', scope: 'user', enabled: true },
    ] });
    eq(skills.map((s) => [s.name, s.displayName, s.description, s.source.kind, s.source.label]), [
      ['demo', 'demo', 'Short', 'local', 'Local file'], ['p:s', 'p:s', 'From a plugin', 'plugin', 'From Agent Work Plan'],
      ['sys', 'System skill', 'Built in', 'builtIn', 'Built-in'], ['repo', 'repo', 'Repo', 'project', 'Project'], ['adm', 'adm', 'Admin', 'admin', 'Admin installed'],
    ], 'the `$` list has the skills Codex has on, once each, with the one line it shows and where each comes from in Codex\'s words');
    eq([skills[0].longDescription, skills[0].mention], ['Long text', { kind: 'skill', name: 'demo', path: '/a/SKILL.md' }],
      'and each keeps its whole description and the mention the message box sends for it');
    const plugins = settings.pluginsOf([{ name: 'm', path: '/m.json', plugins: [
      { id: 'a@m', name: 'a', installed: true, enabled: true, localVersion: '2.0.0', source: { type: 'local' }, interface: { displayName: 'Plugin A', shortDescription: 'Does A' } },
      { id: 'b@m', name: 'b', installed: true, enabled: false, interface: null },
      { id: 'c@m', name: 'c', installed: false, enabled: false },
      { id: PLUGIN_ID, name: 'agent-work-plan', installed: true, enabled: true },
    ] }]);
    eq(plugins.map((p) => [p.id, p.displayName, p.installed, p.enabled, p.ours, p.mention && p.mention.path]), [
      ['a@m', 'Plugin A', true, true, false, 'plugin://a@m'], ['b@m', 'b', true, false, false, null], ['c@m', 'c', false, false, false, null],
      [PLUGIN_ID, 'agent-work-plan', true, true, true, `plugin://${PLUGIN_ID}`]],
    'a plugin that is installed and loads has the mention the "+" menu puts in the message; Agent Tower\'s own is marked');
    eq([settings.memoryConfigOf({}), settings.memoryConfigOf({ memories: { generate_memories: false, no_memories_if_mcp_or_web_search: true } }),
      settings.memoryConfigOf({ memories: { disable_on_external_context: false, no_memories_if_mcp_or_web_search: true } })], [
      { generate: true, use: true, disableOnExternalContext: false }, { generate: false, use: true, disableOnExternalContext: true },
      { generate: true, use: true, disableOnExternalContext: false }],
    'the memories table is read with Codex\'s page\'s defaults, the older key standing in only when the newer one is not set');
    const srv = settings.serverOf('x', { command: 'run', args: ['-v'], env: { K: 'v' }, enabled: false }, null, null);
    eq([srv.enabled, srv.transport, srv.status, 'env' in srv, srv.args], [false, 'stdio', 'disabled', false, ['-v']],
      'a configured server is described without its environment, and one turned off says so before Codex reports it');
  });

  await section('what /status shows', async () => {
    eq(typeof account.statusOf, 'function', 'the account part gives what /status shows');
    if (typeof account.statusOf !== 'function') return;
    eq([300, 10080, 2880, 120, 45, 0, null].map(account.limitLabel), ['5 hour limit', 'Weekly limit', '2 days usage limit', '2 hr usage limit', '45 min usage limit', 'Rate limit', 'Rate limit'],
      'a window is named as Codex\'s /status names it');
    const st = account.statusOf({ state: { read: true, account: { type: 'chatgpt' }, limits: main, byId: chatgpt.rateLimits.rateLimitsByLimitId, allowed: true },
      sessionId: 's1', threadIds: ['c1', 's1'], usage: { last: { inputTokens: 100000 }, window: 400000 } });
    eq([st.limits.map((l) => [l.label, l.usedPercent, l.remainingPercent, l.resetsAt, l.section]), st.context, st.threadIds, st.why], [
      [['5 hour limit', 42, 58, 1797200000000, ''], ['Weekly limit', 7, 93, 1797700000000, ''], ['2 days usage limit', 3, 97, 0, 'gpt-spark limit:']],
      { used: 100000, window: 400000, percentLeft: 75 }, ['c1'], ''],
    'each window has the share left and when it resets, another limit\'s under its heading, the context left, and the subagents');
    eq([account.statusOf({ state: { read: true, account: { type: 'apiKey' } } }).why, account.statusOf({ state: { read: false } }).why],
      ['Codex reads rate limits only for a ChatGPT sign-in', 'Codex has not been read yet'], 'without limits it says why');
  });

  await section('the model provider', async () => {
    eq(typeof account.providerOf, 'function', 'the account part reads the model provider');
    if (typeof account.providerOf !== 'function') return;
    eq([account.providerOf({ model_provider: 'made', model_providers: { made: { name: 'Made-up model' } } }),
      account.providerOf({ model_provider: 'amazon-bedrock', model_providers: { 'amazon-bedrock': { name: '', aws: { region: 'us-west-2' } } } }),
      account.providerOf({}), account.providerOf(null)], [
      { id: 'made', name: 'Made-up model', region: '' }, { id: 'amazon-bedrock', name: 'Amazon Bedrock', region: 'us-west-2' },
      { id: 'openai', name: 'OpenAI (ChatGPT sign-in or an API key)', region: '' }, null],
    'the provider is config.toml\'s name for it, else Codex Plus\'s, with its region');
    const rows = (st) => account.viewOf({ state: { read: true, ...st } }).rows.map((r) => `${r.label}: ${r.value}`);
    eq([rows({ account: null, requiresOpenaiAuth: false, provider: { id: 'made', name: 'Made-up model', region: '' } }),
      rows({ account: { type: 'amazonBedrock' }, provider: { id: 'amazon-bedrock', name: 'Amazon Bedrock', region: 'us-west-2' } }),
      rows({ account: null, requiresOpenaiAuth: false })],
    [['Account: Made-up model'], ['Sign-in: Amazon Bedrock · us-west-2'], ['Sign-in: Not needed']],
    'a provider that takes no OpenAI sign-in is named in place of "Not needed", and Bedrock\'s region is shown');
  });

  await section('Show Status: the takeover', async () => {
    eq(typeof status.takeoverLine, 'function', 'Show Status has a takeover line');
    if (typeof status.takeoverLine !== 'function') return;
    const ath = tmp('codex-settings-ath');
    const h = tmp('codex-settings-takeover-home');
    eq(status.takeoverLine(h, ath), `Codex work plan plugin takeover in ${h}: not taken over: Codex Plus keeps the plugin (the switch record's codex part is legacy), so Agent Tower installs nothing into Codex`,
      'without a switch record the plugin is Codex Plus\'s');
    fs.writeFileSync(path.join(ath, 'switch.json'), JSON.stringify({ format: 1, parts: { codex: { state: 'agent-tower', since: 1, by: 'check' } } }));
    const legacyPlans = path.join(h, 'plugins', 'data', 'agent-work-plan-codex-plus');
    fs.mkdirSync(legacyPlans, { recursive: true });
    fs.writeFileSync(path.join(legacyPlans, `${first}.json`), '{"rows":[]}');
    eq(status.takeoverLine(h, ath), `Codex work plan plugin takeover in ${h}: taken over: Agent Tower keeps the plugin (the switch record's codex part is agent-tower); the plans of 1 conversation in Codex Plus's plan folders are still to be copied`,
      'once taken over it says so, and counts the plans of Codex Plus\'s still to be copied');
  });

  const has = typeof settings.create === 'function';

  /* ── a skill or a plugin picked in the message box, and /status: live, then reopened ── */
  let convId = '';
  await section('a picked skill or plugin, and /status', async () => {
    const engine = engineWith({ FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(chatgpt), FAKE_CODEX_CHILD: `${first}:${child}` });
    try {
      const conv = await engine.createSession('/w');
      convId = conv.id;
      const r = await conv.send('hi', { mentions: [{ kind: 'skill', name: 'demo', path: '/home/u/.codex/skills/demo/SKILL.md' }, { kind: 'plugin', name: 'Work plan', path: `plugin://${PLUGIN_ID}` }, { kind: 'plugin', name: '' }] });
      eq([r && r.type, sent('turn/start').pop().input], ['turnEnd', [{ type: 'text', text: 'hi', text_elements: [] },
        { type: 'skill', name: 'demo', path: '/home/u/.codex/skills/demo/SKILL.md' }, { type: 'mention', name: 'Work plan', path: `plugin://${PLUGIN_ID}` }]],
      'a skill and a plugin picked in the message box go with the message as Codex\'s page sends them');

      const si = typeof engine.statusInfo === 'function' ? await engine.statusInfo(conv.id) : { limits: [] };
      eq([si.sessionId, si.threadIds, si.context, si.limits.map((l) => `${l.label} ${l.remainingPercent}% left`)],
        [conv.id, [child], { used: 120, window: 400000, percentLeft: 100 }, ['5 hour limit 58% left', 'Weekly limit 93% left', '2 days usage limit 97% left']],
        '/status has the conversation, its subagents, the context left and each limit with the share left');
    } finally { await engine.dispose(); }
    const again = engineWith({ FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(chatgpt), FAKE_CODEX_RESUME_USAGE: '1' });
    try {
      const reads = sent('account/rateLimits/read').length;
      const conv = await again.session(convId, { cwd: '/w' });
      await conv.send('again', { mentions: [{ kind: 'skill', name: 'demo', path: '/s/SKILL.md' }] });
      eq(sent('turn/start').pop().input.slice(1), [{ type: 'skill', name: 'demo', path: '/s/SKILL.md' }], 'a reopened conversation sends a picked skill the same way');
      const si = typeof again.statusInfo === 'function' ? await again.statusInfo(conv.id) : { limits: [] };
      eq([si.limits.length, si.context && si.context.percentLeft, sent('account/rateLimits/read').length > reads], [3, 100, true],
        '/status in a reopened conversation reads the limits anew and has the context Codex gave as it opened it');
    } finally { await again.dispose(); }
  });

  /* ── live: read, change, hear ── */
  if (has) await section('live', async () => {
    fs.writeFileSync(path.join(home, 'AGENTS.md'), 'Be brief.\n');
    fs.writeFileSync(path.join(home, 'AGENTS.override.md'), '  \n');
    const engine = engineWith({ FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(chatgpt), FAKE_CODEX_CHILD: `${first}:${child}` });
    const heard = [];
    const sub = engine.onDidChangeCodexSettings((ev) => heard.push(ev));
    try {
      const names = ['skillList', 'mcpServers', 'setMcpServerEnabled', 'hookList', 'setHookState', 'pluginList', 'setPluginEnabled', 'personalization', 'saveInstructions',
        'setMemories', 'resetMemories', 'configFile', 'signOut', 'feedbackKinds', 'sendFeedback', 'saveFeedback', 'statusInfo'];
      eq([names.filter((n) => !engine.remoteCalls.includes(n)), engine.remoteEvents.includes('onDidChangeCodexSettings'), engine.remoteCalls.includes('_accountSettled')], [[], true, false],
        'each call reaches a window through the conversation host, and the change event with them; the information box\'s own call does not');

      const sk = await engine.skillList({ cwd: '/w' });
      eq([sk.skills.map((s) => `${s.name} (${s.source.label})`), sk.errors, sent('skills/list').pop()], [
        ['demo (Local file)', 'agent-work-plan:maintain (From Agent Work Plan)', 'imagegen (Built-in)', 'repo-skill (Project)'],
        [{ path: '/home/u/.codex/skills/bad/SKILL.md', message: 'missing description' }], { cwds: ['/w'] }],
      'skills/list for the folder gives the skills Codex has on, with where each comes from, and the skills it could not read');

      /* The other parts of the engine read the MCP tools' titles for the conversations of the section before. */
      const mark = requests().length;
      const mcp = await engine.mcpServers({});
      eq([mcp.servers.map((s) => [s.name, s.enabled, s.configured, s.pluginId, s.transport, s.tools.map((t) => t.name), s.toolsError]),
        requests().slice(mark).filter((r) => r.method === 'mcpServerStatus/list').map(({ params: p }) => [p.detail, p.cursor || '', p.threadId || ''])], [
        [['echo', true, true, null, 'stdio', ['echo'], null], ['gone', true, true, null, 'http', [], null], ['work_plan', true, false, PLUGIN_ID, '', ['plan_read'], null],
          ['broken', true, false, null, '', [], 'MCP startup failed: No such file or directory (os error 2)']],
        [['toolsAndAuthOnly', '', ''], ['toolsAndAuthOnly', 'page2', '']]],
      'the MCP servers are config.toml\'s and the plugins\' with their tools, read a page at a time as Codex\'s page reads them');
      eq(JSON.stringify(mcp).includes('secret'), false, 'and nothing of a server\'s environment is given');

      const conv = await engine.createSession('/w');
      await conv._server.request('fake/notify', { method: 'mcpServer/startupStatus/updated', params: { threadId: conv.id, name: 'broken', status: 'failed', error: 'no such file' } });
      await conv._server.request('fake/notify', { method: 'skills/changed', params: {} });
      eq(heard.map((e) => [e.what, e.name || '', e.status || '']), [['mcpServers', 'broken', 'failed'], ['skills', '', '']],
        'an MCP server\'s start and a change of the skills are heard as they come');
      const withConv = await engine.mcpServers({ sessionId: conv.id });
      eq([sent('mcpServerStatus/list').slice(-2).map((p) => p.threadId), withConv.servers.map((s) => [s.name, s.status, s.startup && s.startup.status])],
        [[conv.id, conv.id], [['echo', 'connected', undefined], ['gone', null, undefined], ['work_plan', 'connected', undefined], ['broken', 'failed', 'failed']]],
        'for an open conversation the state is the one it runs with, with the last start Codex reported');

      heard.length = 0;
      const off = await engine.setMcpServerEnabled({ name: 'echo', enabled: false });
      eq([sent('config/value/write').pop(), off.status, heard.map((e) => e.what)],
        [{ keyPath: 'mcp_servers.echo.enabled', value: false, mergeStrategy: 'upsert', filePath: null, expectedVersion: null }, 'ok', ['mcpServers']],
        'turning an MCP server off writes what Codex\'s page writes');
      eq((await engine.mcpServers({ sessionId: conv.id })).servers.filter((s) => s.name === 'echo').map((s) => [s.enabled, s.status]), [[false, 'disabled']],
        'and the list says it is off');

      const hooks = await engine.hookList({ cwd: '/w' });
      eq([hooks.hooks.map((h) => [h.key, h.trustStatus, h.enabled, h.pluginId]), hooks.warnings, sent('hooks/list').pop()], [
        [[HOOK_KEY, 'untrusted', true, PLUGIN_ID], ['user:hooks.json:stop:0:0', 'untrusted', true, null]], ['a warning'], { cwds: ['/w'] }],
      'hooks/list gives each hook with its trust');
      await engine.setHookState({ hooks: [{ key: HOOK_KEY, trustedHash: 'sha256:abc', enabled: true }, { key: 'user:hooks.json:stop:0:0', enabled: false }] });
      eq(sent('config/batchWrite').pop(), { edits: [
        { keyPath: `hooks.state.${JSON.stringify(HOOK_KEY)}.enabled`, value: true, mergeStrategy: 'upsert' },
        { keyPath: `hooks.state.${JSON.stringify(HOOK_KEY)}.trusted_hash`, value: 'sha256:abc', mergeStrategy: 'upsert' },
        { keyPath: 'hooks.state."user:hooks.json:stop:0:0".enabled', value: false, mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null, reloadUserConfig: true },
      'trusting and turning off hooks writes what Codex\'s page writes');
      eq((await engine.hookList({ cwd: '/w' })).hooks.map((h) => [h.trustStatus, h.enabled]), [['trusted', true], ['untrusted', false]], 'and the hooks say so');

      const pl = await engine.pluginList({ cwd: '/w' });
      eq([pl.plugins.map((p) => [p.id, p.enabled, !!p.mention]), pl.errors, sent('plugin/list').pop()], [
        [[PLUGIN_ID, true, true], ['spare@agent-tower', false, false]], [{ path: '/bad/marketplace.json', message: 'not JSON' }], { cwds: ['/w'], marketplaceKinds: ['local'] }],
      'plugin/list of the local marketplaces gives the plugins, the loaded ones with their mention');
      await engine.setPluginEnabled({ id: PLUGIN_ID, enabled: false });
      eq(sent('config/batchWrite').pop(), { edits: [{ keyPath: `plugins.${JSON.stringify(PLUGIN_ID)}.enabled`, value: false, mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null, reloadUserConfig: true },
        'turning a plugin off writes plugins.<id>.enabled');

      const pers = await engine.personalization({});
      eq([pers.instructions, pers.memories], [{ path: path.join(home, 'AGENTS.md'), exists: true, contents: 'Be brief.\n', hasOverride: false, overridePath: path.join(home, 'AGENTS.override.md') },
        { available: true, enabled: false, featureEnabled: false, generate: true, use: true, fromToolAssisted: true, consolidatedThreads: 3, ready: true }],
      'AGENTS.md of the CODEX_HOME, a blank override not counting, and the memories off while the feature is');
      await engine.saveInstructions({ contents: 'Be thorough.\n' });
      const mem = await engine.setMemories({ enabled: true, fromToolAssisted: false });
      const writes = sent('config/batchWrite').slice(-3);
      eq([fs.readFileSync(path.join(home, 'AGENTS.md'), 'utf8'), writes, mem.enabled, mem.fromToolAssisted], ['Be thorough.\n', [
        { edits: [{ keyPath: 'features.memories', value: true, mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null },
        { edits: [{ keyPath: 'memories.generate_memories', value: true, mergeStrategy: 'upsert' }, { keyPath: 'memories.use_memories', value: true, mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null, reloadUserConfig: true },
        { edits: [{ keyPath: 'memories.disable_on_external_context', value: true, mergeStrategy: 'upsert' }, { keyPath: 'memories.no_memories_if_mcp_or_web_search', value: null, mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null, reloadUserConfig: true }],
      true, false], 'saving AGENTS.md writes the file, and the memory switches write what Codex\'s page writes');
      await engine.resetMemories({});
      eq(sent('memory/reset').length, 1, 'deleting the memories is memory/reset');

      const cf = await engine.configFile({});
      const made = await engine.configFile({ create: true });
      eq([cf, made, fs.readFileSync(path.join(home, 'config.toml'), 'utf8')], [{ path: path.join(home, 'config.toml'), exists: false, created: false },
        { path: path.join(home, 'config.toml'), exists: true, created: true }, ''], 'config.toml\'s path, made empty when asked, as Codex\'s Open config.toml does');
      fs.writeFileSync(path.join(home, 'config.toml'), 'model = "x"\n');
      eq([await engine.configFile({ create: true }), fs.readFileSync(path.join(home, 'config.toml'), 'utf8')],
        [{ path: path.join(home, 'config.toml'), exists: true, created: false }, 'model = "x"\n'], 'and one that is there is left as it is');

      eq((await engine.feedbackKinds()).map((k) => k.id), ['bug', 'bad-result', 'good-result', 'safety_check', 'research-failure', 'other'], 'the kinds of Codex\'s Share feedback');
      let refused = '';
      try { await engine.sendFeedback({ sessionId: conv.id, classification: 'bug', reason: '  ' }); } catch (e) { refused = e.message; }
      eq([refused.includes('details'), sent('feedback/upload').length], [true, 0], 'feedback without its details is not sent');
      const fb = await engine.sendFeedback({ sessionId: conv.id, classification: 'bad-result', reason: 'It went wrong', includeLogs: true });
      eq([sent('feedback/upload').pop(), fb], [{ classification: 'bad-result', reason: 'It went wrong', threadId: conv.id, includeLogs: true }, { feedbackId: conv.id }],
        'feedback goes as feedback/upload with the conversation\'s thread');
      const zip = path.join(tmp('codex-settings-zip'), 'report.zip');
      const saved = await engine.saveFeedback({ sessionId: conv.id, classification: 'other', reason: 'Keep it here', savePath: zip });
      eq([saved.savedPath, fs.existsSync(zip), sent('feedback/save').pop().includeLogs], [zip, true, false], 'and kept on this machine with feedback/save');

      await engine._accountSettled('');
      const before = engine.accountInfo('').rows.map((r) => r.value);
      /* Codex says it signed out in a notification after its answer to account/logout. */
      const changed = new Promise((resolve) => {
        const timer = setTimeout(() => resolve('no change'), 15000);
        const d = engine.onDidChangeAccountInfo(() => { clearTimeout(timer); d.dispose(); resolve('changed'); });
      });
      await engine.signOut({});
      await changed;
      eq([before[0], sent('account/logout').length, engine.accountInfo('').rows.map((r) => `${r.label}: ${r.value}`)[0]],
        ['someone@example.com', 1, 'Sign-in: Not signed in'], 'signing out is account/logout, and the account part hears Codex sign out');

    } finally {
      sub.dispose();
      await engine.dispose();
    }
  });

  /* ── reopened: what was written is what an engine started afresh reads ── */
  if (has) await section('reopened', async () => {
    const engine = engineWith({ FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(chatgpt), FAKE_CODEX_RESUME_USAGE: '1' });
    try {
      const conv = await engine.session(convId, { cwd: '/w' });
      eq([(await engine.mcpServers({ sessionId: conv.id })).servers.filter((s) => s.name === 'echo').map((s) => [s.enabled, s.status]),
        (await engine.hookList({ sessionId: conv.id })).hooks.map((h) => h.trustStatus), sent('hooks/list').pop(),
        (await engine.pluginList({ sessionId: conv.id })).plugins.map((p) => [p.enabled, !!p.mention]),
        (await engine.personalization({ sessionId: conv.id })).memories.enabled, (await engine.personalization({})).instructions.contents],
      [[[false, 'disabled']], ['trusted', 'untrusted'], { cwds: ['/w'] }, [[false, false], [false, false]], true, 'Be thorough.\n'],
      'after a reload the MCP server is still off, the hook trusted, the plugin off and gives no mention, the memories on and AGENTS.md as saved, read for the conversation\'s folder');
    } finally { await engine.dispose(); }
  });

  /* ── the provider in the account rows and the information box ── */
  await section('the provider, live and reopened', async () => {
    const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    st.config.model_provider = 'made';
    st.config.model_providers = { made: { name: 'Made-up model', base_url: 'http://127.0.0.1:9/v1' } };
    fs.writeFileSync(stateFile, JSON.stringify(st));
    const none = JSON.stringify({ account: { account: null, requiresOpenaiAuth: false } });
    for (const pass of ['live', 'reopened']) {
      const engine = engineWith({ FAKE_CODEX_ACCOUNT_STATE: none });
      try {
        const conv = pass === 'live' ? await engine.createSession('/w') : await engine.session(convId, { cwd: '/w' });
        const info = await conv.info();
        eq([(info.find((r) => r.label === 'Account') || {}).value, (typeof engine._accountSettled === 'function' ? await engine._accountSettled(conv.id) : engine.accountInfo(conv.id)).rows.map((r) => `${r.label}: ${r.value}`)],
          ['Made-up model', ['Account: Made-up model']], `${pass}: the information box and Account & usage name the provider, not "Reading" or "Not needed"`);
      } finally { await engine.dispose(); }
    }
  });

  /* ── the skill list beside the plans: not before the first turn, and judged from Codex's own list as it ends ── */
  await section('the skill list after the first turn', async () => {
    const leftovers = path.join(root, 'test', 'fake-codex', 'leftovers.js');
    const ath = tmp('codex-settings-skills-ath');
    fs.writeFileSync(path.join(ath, 'switch.json'), JSON.stringify({ format: 1, parts: { codex: { state: 'agent-tower', since: 1 } } }));
    const codexHome = tmp('codex-settings-skills-home');
    const md = path.join(tmp('codex-settings-skills'), 'deploy', 'SKILL.md');
    fs.mkdirSync(path.dirname(md), { recursive: true });
    fs.writeFileSync(md, '---\nname: deploy\ndescription: Deploys the site\n---\n');
    const rollout = path.join(tmp('codex-settings-skills-rollout'), 'rollout.jsonl');
    const env = { FAKE_CODEX_EXTRA: leftovers, FAKE_CODEX_LOG: log, CODEX_HOME: codexHome, FAKE_CODEX_SKILL_LIST: JSON.stringify([{ name: 'deploy', path: md, enabled: true, description: 'Deploys the site' }]),
      FAKE_CODEX_ROLLOUT: rollout };
    const make = () => createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], env: process.env, agentTowerHome: ath });
    const fileOf = (id) => path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower', `${id}.skills`);
    const read = (id) => { try { return JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); } catch (_) { return null; } };
    /* Codex's list in the rollout, as Codex writes it at the turn's start. */
    const catalog = JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text',
      text: `<skills_instructions>\n- deploy: Deploys the site (file: ${md})\n</skills_instructions>` }] } });
    let id = '';
    const engine = make();
    try {
      const conv = await engine.createSession('/w');
      id = conv.id;
      await engine._writeSkillList(id);
      eq(fs.existsSync(fileOf(id)), false, 'before the first turn no list is written, so the first message gets no note of the search, as with Codex Plus');
      fs.writeFileSync(rollout, `${catalog}\n`);
      await conv.send('hi');
      for (let i = 0; i < 300 && !(read(id) && /last gave the model/.test(read(id).why)); i++) await wait(10);
      const got = read(id);
      eq(got && [got.fits, got.why], [true, 'the list Codex last gave the model has all 1 skill(s) with whole descriptions'],
        'as the first turn ends the list is written at once, judged from the list Codex gave the model');
    } finally { await engine.dispose(); }
    fs.rmSync(fileOf(id));
    const again = make();
    try {
      const conv = await again.session(id, { cwd: '/w' });
      await again._writeSkillList(conv.id);
      const got = read(conv.id);
      eq(got && got.fits, true, 'a conversation opened again, which has had turns, gets its list judged from Codex\'s own as it opens');
    } finally { await again.dispose(); }
  });

  /* ── a write another layer overrides ── */
  if (has) await section('overridden', async () => {
    const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    fs.writeFileSync(stateFile, JSON.stringify({ ...st, overridden: true }));
    const engine = engineWith({});
    try {
      let said = '';
      try { await engine.setPluginEnabled({ id: PLUGIN_ID, enabled: true }); } catch (e) { said = e.message; }
      eq(/overrides this setting/.test(said), true, 'a write another layer of Codex\'s configuration overrides says so');
    } finally { await engine.dispose(); }
  });
};
