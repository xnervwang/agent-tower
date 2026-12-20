// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines' settings each window's configure leaves on disk for its first folder (src/agent-host/engines-config.js,
 * no-window.js createKeeper), for a host that no window configures.
 *
 * Every field context.js pack() gives, and every field of Claude Code's and Codex's own settings, has been judged: a
 * field that appears there without being listed as kept or left out fails here. Of a channel's variables only the
 * structural ones (engines-config.js STRUCTURAL_ENV: which provider, profile, region, endpoint, model, proxy, folder of
 * conversations) are written with their values, and none whose name says it is a key or token or whose value looks
 * like a credential; OpenCode's env is not written at all, and its work plan plugin's variables are worked out again on
 * loading. Nothing else is written that looks like a credential, nor OpenCode configuration beyond the plugin list and
 * the permission rules; what is withheld is named in `withheld`, every variable by name in envNames. A channel's
 * arguments go whole or not at all.
 *
 * The file is run/<host>/engines-config/<key>.json, 0600 in a 0700 folder, with the format, the host's writer stamp and
 * the window; a folder reached through a link has the same file. A file of a newer format, or one a window of a newer
 * build wrote, is not replaced; a link is not written through. The newest settings are those of the newest build's
 * window, then the latest, of those this machine wrote (src/schedules/machine.js machineId()). loadable() gives
 * configure each channel with its kept variables, and names what cannot start as the window would have started it. A window's configure names its first folder (remote.js folder()), again when its folders
 * change, and the host's configure hook keeps them.
 */
const fs = require('fs');
const path = require('path');

const SECRETS = Object.freeze({
  anthropic: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789',
  bedrock: 'ABSKQmVkcm9ja0FQSUtleS1leGFtcGxlLXRva2VuLXZhbHVl',
  argToken: 'tok_0123456789abcdefghij',
  urlPassword: 'hunter2hunter2',
  github: 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  aws: 'AKIAABCDEFGHIJKLMNOP',
  config: 'provider-key-0123456789',
});

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const E = H('engines-config.js');
  const { pack } = H('context.js');
  const { dirs } = H('dirs.js');
  const { folderKey } = H('folder-key.js');
  const { createKeeper } = H('no-window.js');
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* ---------- every field judged ---------- */
  {
    const vscode = { workspace: { isTrusted: true, name: 'w', getConfiguration: () => ({ get: (k, d) => d, inspect: () => undefined, update: async () => {} }) },
      extensions: { getExtension: () => ({ extensionPath: '/ext' }) }, env: { remoteName: '' }, ConfigurationTarget: { Global: 1 } };
    const claude = require(path.join(root, 'chat', 'src', 'host', 'claude-settings.js')).claudeSettings(vscode, { get: () => undefined });
    const codex = require(path.join(root, 'chat', 'src', 'host', 'codex-settings.js')).codexSettings(vscode, { zone: () => 'Europe/Paris' });
    eq(Object.keys(claude).filter((k) => !E.CLAUDE_SETTINGS.includes(k)), [], 'every field of Claude Code\'s own settings is judged (kept, as listed)');
    eq(Object.keys(codex).filter((k) => !E.CODEX_SETTINGS.includes(k)), [], 'every field of Codex\'s own settings is judged (kept, as listed)');
    const packed = pack({
      opencode: { channels: () => [], storageDir: '/s', opencode: () => ({ binaryPath: '', env: {}, config: () => ({}), quietFolder: () => '', disabledProviders: [], root: '/r' }) },
      claude: { channels: () => [], claudeSettings: () => ({}) }, codex: { channels: () => [], codexSettings: () => ({}) } });
    /* The fields of pack(): each kept, or left out with its reason (engines-config.js). */
    const judged = { engine: ['channels', 'storageDir', 'opencode', 'claudeSettings', 'codexSettings'],
      opencode: ['binaryPath', 'env', 'permissions', 'configs', 'config', 'scratch', 'disabledProviders', 'root'] };
    const engineFields = [...new Set(Object.values(packed).flatMap((e) => Object.keys(e)))];
    eq(engineFields.filter((k) => !judged.engine.includes(k)), [], 'every field pack() gives an engine is judged');
    eq(Object.keys(packed.opencode.opencode).filter((k) => !judged.opencode.includes(k)), [], 'every field of OpenCode\'s packed options is judged');
    const { normalizeChannels } = require(path.join(root, 'src', 'engines', 'channels.js'));
    eq(Object.keys(normalizeChannels([{ name: 'a' }], 'A').channels[0]).sort(), ['args', 'env', 'name', 'program'], 'a channel has the fields judged: name, program, args, env');
  }

  /* ---------- what is kept ---------- */
  const engines = () => ({
    claude: {
      channels: [
        { name: 'Bedrock', program: '', args: [], env: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_PROFILE: 'work' } },
        { name: 'Direct', program: '/opt/claude/bin/claude', args: ['--api-key', SECRETS.anthropic], env: { ANTHROPIC_API_KEY: SECRETS.anthropic } },
        { name: 'Wrapper', program: '/opt/wrap', args: ['--profile', 'dev'], env: { CLAUDE_CONFIG_DIR: '/home/someone/.claude-work', NODE_EXTRA_CA_CERTS: '/etc/corp-ca.pem',
          HTTPS_PROXY: `http://me:${SECRETS.urlPassword}@proxy.example:3128`, AWS_SESSION_TOKEN: SECRETS.argToken } },
      ],
      storageDir: '/storage/claude',
      claudeSettings: { detachedEndNotices: true, initialPermissionMode: 'default', allowDangerouslySkipPermissions: false, thinkingLevel: 'default_on',
        windowName: 'proj', promptSuggestions: true, extensionPath: '/ext/claude', processWrapper: `https://me:${SECRETS.urlPassword}@wrap.example/run`,
        processWrapperSetting: 'agentTower.chat.claude.processWrapper', disableLoginPrompt: false, futureField: 'x' },
    },
    codex: {
      channels: [{ name: 'Codex', program: '', args: [`--token=${SECRETS.argToken}`], env: { CODEX_HOME: '/home/someone/.codex-work' } }],
      storageDir: '/storage/codex',
      codexSettings: { contextWindow: { 'gpt-5': 400000 }, skillsListBudget: 10, disabledSkills: ['a'], wakeUps: true, detachedEndNotices: true, followUpQueueMode: 'queue',
        reviewDelivery: 'inline', tellTimeZone: true, timeZone: 'Europe/Paris', extensionPath: '/ext/codex' },
    },
    opencode: {
      channels: [],
      storageDir: '/storage/opencode',
      opencode: { binaryPath: '/usr/local/bin/opencode', env: { AWS_PROFILE: 'work', AWS_BEARER_TOKEN_BEDROCK: SECRETS.bedrock, GITHUB_TOKEN: SECRETS.github,
        AGENT_TOWER_CHAT_HOOKS_DIR: '/root-dir/opencode-plugin/agent-work-plan/hooks', AGENT_TOWER_CHAT_HOME: '/root-dir', AGENT_TOWER_OPENCODE_ID: 'opencode' },
        permissions: true, configs: { 1: { plugin: ['file:///plug/index.js'] }, 2: { plugins: ['/plug'], permissions: [{ action: 'read', resource: '/plans/*', effect: 'allow' }],
          provider: { x: { options: { apiKey: SECRETS.config } } } } }, config: null, scratch: true, disabledProviders: ['opencode'], root: '/root-dir' },
    },
    future: { channels: [], storageDir: SECRETS.aws },
  });
  {
    const { engines: kept, withheld } = E.keep(engines());
    const text = JSON.stringify(kept);
    eq(Object.entries(SECRETS).filter(([, v]) => text.includes(v)).map(([k]) => k), [], 'no credential of any form is kept');
    eq(kept.claude.channels.map((c) => c.envNames), [['AWS_PROFILE', 'CLAUDE_CODE_USE_BEDROCK'], ['ANTHROPIC_API_KEY'], ['AWS_SESSION_TOKEN', 'CLAUDE_CONFIG_DIR', 'HTTPS_PROXY', 'NODE_EXTRA_CA_CERTS']],
      'every variable of each channel is named');
    eq(kept.claude.channels.map((c) => c.env), [{ AWS_PROFILE: 'work', CLAUDE_CODE_USE_BEDROCK: '1' }, {}, { CLAUDE_CONFIG_DIR: '/home/someone/.claude-work', NODE_EXTRA_CA_CERTS: '/etc/corp-ca.pem' }],
      'the structural ones are kept with their values; a key, a token, and a proxy whose URL holds a password are not');
    eq(kept.codex.channels[0].env, { CODEX_HOME: '/home/someone/.codex-work' }, 'Codex\'s folder of conversations is kept');
    eq(['CLAUDE_CODE_USE_BEDROCK', 'AWS_PROFILE', 'AWS_REGION', 'AWS_DEFAULT_REGION', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME'].filter((n) => !E.STRUCTURAL_ENV.includes(n)), [],
      'the provider, profile, region and conversation folder variables are on the list');
    eq([E.STRUCTURAL_ENV.filter((n) => E.NEVER_ENV.test(n)), ['ANTHROPIC_API_KEY', 'AWS_SESSION_TOKEN', 'CLIENT_SECRET', 'DB_PASSWORD', 'AWS_SHARED_CREDENTIALS_FILE', 'ANTHROPIC_AUTH_TOKEN'].filter((n) => !E.NEVER_ENV.test(n))],
      [[], []], 'no name with KEY, TOKEN, SECRET, PASSWORD, CREDENTIAL or AUTH in it is on the list');
    eq(kept.claude.channels.map((c) => c.args), [[], undefined, ['--profile', 'dev']], 'a channel\'s arguments are kept whole, or not at all when one of them is a credential');
    eq(['claude.channels[1].args', 'codex.channels[0].args', 'claude.claudeSettings.processWrapper', 'opencode.configs.2.provider', 'claude.channels[2].env.HTTPS_PROXY'].filter((f) => !withheld.includes(f)), [],
      'what is withheld for a credential is named');
    eq([kept.claude.claudeSettings.futureField, kept.future], [undefined, undefined], 'a field or an engine not listed is not kept');
    eq([kept.opencode.opencode.envNames, kept.opencode.opencode.env], [['AGENT_TOWER_CHAT_HOME', 'AGENT_TOWER_CHAT_HOOKS_DIR', 'AGENT_TOWER_OPENCODE_ID', 'AWS_BEARER_TOKEN_BEDROCK', 'AWS_PROFILE', 'GITHUB_TOKEN'], undefined],
      'OpenCode\'s variables are kept by name only, none of them with its value');
    eq(kept.opencode.opencode.configs, { 1: { plugin: ['file:///plug/index.js'] }, 2: { plugins: ['/plug'], permissions: [{ action: 'read', resource: '/plans/*', effect: 'allow' }] } },
      'of OpenCode\'s configurations, the plugin lists and the permission rules are kept');
    eq([kept.codex.codexSettings.contextWindow, kept.codex.codexSettings.timeZone, kept.claude.claudeSettings.extensionPath], [{ 'gpt-5': 400000 }, 'Europe/Paris', '/ext/claude'],
      'the settings that are no credential are kept as they are');
    const { withheld: w2 } = E.keep({ opencode: { channels: [], storageDir: '', opencode: { binaryPath: '', env: {}, config: { provider: {} } } } });
    eq(w2, ['opencode.config'], 'OpenCode\'s inline configuration given as an object is withheld whole');
    eq([E.looksSecret('/home/someone/bin/claude'), E.looksSecret('--profile'), E.looksSecret('https://example.com/a?token=abc'), E.looksSecret('--auth-token'),
      E.looksSecret('Authorization: Bearer x')], [false, false, true, true, true], 'paths and plain flags are no credential; a token query, a token flag and a header are');
  }

  /* ---------- the file ---------- */
  const base = tmp('engines-config');
  const d = dirs(base);
  const folder = path.join(base, 'work', 'proj');
  fs.mkdirSync(folder, { recursive: true });
  const link = path.join(base, 'proj-link');
  fs.symlinkSync(folder, link);
  const writer = { build: 'b1', version: '2.0.0', installed: 0, pid: 1, procStart: '1', machine: 'test', at: 1 };
  {
    const r = E.save(d, { folder, engines: engines(), from: { build: 'w1', installed: 100, version: '2.0.0' }, writer, now: () => 1000 });
    const k = folderKey(folder);
    eq([r.written, r.file], [true, path.join(d.run, 'engines-config', `${k.key}.json`)], 'the settings go to run/<host>/engines-config/<folder key>.json');
    const st = fs.statSync(r.file);
    eq([st.mode & 0o777, fs.statSync(path.dirname(r.file)).mode & 0o777], [0o600, 0o700], 'the file is 0600 in a 0700 folder');
    const data = JSON.parse(fs.readFileSync(r.file, 'utf8'));
    eq([data.format, data.writer, data.from, data.realPath, data.at], [1, writer, { build: 'w1', installed: 100, version: '2.0.0' }, k.realPath, 1000],
      'it carries its format, the host\'s writer stamp, the window and the folder\'s real path');
    const raw = fs.readFileSync(r.file, 'utf8');
    eq(Object.entries(SECRETS).filter(([, v]) => raw.includes(v)).map(([k2]) => k2), [], 'no credential is on the disk');
    eq(fs.readdirSync(path.dirname(r.file)).filter((n) => n.endsWith('.tmp')), [], 'no temporary file is left');
    const r2 = E.save(d, { folder: link, engines: engines(), from: { build: 'w1', installed: 100, version: '2.0.0' }, writer, now: () => 2000 });
    eq([r2.file, JSON.parse(fs.readFileSync(r.file, 'utf8')).at], [r.file, 2000], 'the folder reached through a link has the same file');
    const older = E.save(d, { folder, engines: { claude: { channels: [], storageDir: '/old' } }, from: { build: 'w0', installed: 50, version: '2.0.0' }, writer, now: () => 3000 });
    eq([older.written, older.why, JSON.parse(fs.readFileSync(r.file, 'utf8')).at], [false, 'newer-window', 2000], 'a window of an older build does not replace what a newer one gave');
    const newer = JSON.parse(fs.readFileSync(r.file, 'utf8'));
    newer.format = 2;
    fs.writeFileSync(r.file, JSON.stringify(newer));
    const r3 = E.save(d, { folder, engines: engines(), from: { build: 'w2', installed: 200, version: '2.0.0' }, writer, now: () => 4000 });
    eq([r3.written, r3.why, JSON.parse(fs.readFileSync(r.file, 'utf8')).format], [false, 'newer-format', 2], 'a file of a newer format is not replaced');
    eq(E.readAll(d).newer, [k.key], 'and it is not read');
    fs.unlinkSync(r.file);
    const elsewhere = path.join(base, 'elsewhere.json');
    fs.writeFileSync(elsewhere, '{}');
    fs.symlinkSync(elsewhere, r.file);
    const r4 = E.save(d, { folder, engines: engines(), from: { build: 'w1' }, writer });
    eq([r4.written, r4.why, fs.readFileSync(elsewhere, 'utf8')], [false, 'link', '{}'], 'a link in the file\'s place is not written through');
    fs.unlinkSync(r.file);
    eq(E.save(d, { folder: path.join(base, 'gone'), engines: engines() }).why, 'no-folder', 'a folder that does not exist keeps nothing');
  }

  /* ---------- the newest, and what configure gets ---------- */
  {
    const nd = dirs(tmp('engines-config-newest'));
    const a = path.join(nd.base, 'a'), b = path.join(nd.base, 'b'), c = path.join(nd.base, 'c');
    for (const f of [a, b, c]) fs.mkdirSync(f, { recursive: true });
    E.save(nd, { folder: a, engines: { claude: { channels: [{ name: 'A' }], storageDir: '' } }, from: { build: 'x', installed: 300, version: '2.0.0' }, now: () => 10 });
    E.save(nd, { folder: b, engines: { claude: { channels: [{ name: 'B' }], storageDir: '' } }, from: { build: 'y', installed: 100, version: '2.0.0' }, now: () => 99 });
    E.save(nd, { folder: c, engines: { claude: { channels: [{ name: 'C' }], storageDir: '' } }, from: { build: 'x', installed: 300, version: '2.0.0' }, now: () => 20 });
    eq(E.newest(nd).folder, c, 'the newest are those of the newest build\'s window, and of those the latest');
    const { machineId } = require(path.join(root, 'src', 'schedules', 'machine.js'));
    const other = path.join(nd.base, 'other');
    fs.mkdirSync(other, { recursive: true });
    E.save(nd, { folder: other, engines: { claude: { channels: [{ name: 'O' }], storageDir: '' } }, from: { build: 'z', installed: 900, version: '2.0.0' },
      writer: { machine: 'machine-id:0123456789abcdef0123456789abcdef' }, now: () => 500 });
    const all = E.readAll(nd);
    eq([E.newest(nd).folder, all.elsewhere.length, all.files.length], [c, 1, 3], 'settings another machine wrote, newer as they are, are not read');
    eq(E.newest(nd, { machine: 'machine-id:0123456789abcdef0123456789abcdef' }).folder, other, 'that machine reads them as its own');
    eq(E.readAll(nd).files.every((f) => !f.data.writer || !f.data.writer.machine || f.data.writer.machine === machineId()), true, 'the others are this machine\'s or carry no machine');
    eq(E.newest(dirs(tmp('engines-config-none'))), null, 'with none kept there is nothing');

    const kept = E.keep(engines());
    const plugin = { AGENT_TOWER_CHAT_HOOKS_DIR: '/root-dir/opencode-plugin/agent-work-plan/hooks', AGENT_TOWER_CHAT_HOME: '/root-dir', AGENT_TOWER_OPENCODE_ID: 'opencode' };
    const asked = [];
    const l = E.loadable({ engines: kept.engines, withheld: kept.withheld }, { AWS_PROFILE: 'work', PATH: '/bin' }, { pluginEnv: (r) => { asked.push(r); return r === '/root-dir' ? plugin : {}; } });
    eq(l.engines.claude.channels.map((x) => [x.name, x.env]), [['Bedrock', { AWS_PROFILE: 'work', CLAUDE_CODE_USE_BEDROCK: '1' }], ['Direct', {}],
      ['Wrapper', { CLAUDE_CONFIG_DIR: '/home/someone/.claude-work', NODE_EXTRA_CA_CERTS: '/etc/corp-ca.pem' }]], 'each channel goes to configure with the variables kept for it');
    eq([asked, l.engines.opencode.opencode.env], [['/root-dir'], plugin], 'OpenCode\'s options get the work plan plugin\'s variables, worked out from its root, and no others');
    eq(l.incomplete, [
      { engine: 'opencode', missing: ['AWS_BEARER_TOKEN_BEDROCK', 'GITHUB_TOKEN'], withheld: ['opencode.configs.2.provider'] },
      { engine: 'claude', channel: 'Direct', missing: ['ANTHROPIC_API_KEY'], withheld: ['args'] },
      { engine: 'claude', channel: 'Wrapper', missing: ['AWS_SESSION_TOKEN', 'HTTPS_PROXY'], withheld: ['env.HTTPS_PROXY'] },
      { engine: 'codex', channel: 'Codex', withheld: ['args'] },
    ], 'what lacks a variable neither kept nor in the environment, or was withheld, is named as incomplete; the Bedrock channel and the plugin\'s variables are not');
    const noPlugin = E.loadable({ engines: kept.engines, withheld: kept.withheld }, { AWS_PROFILE: 'work' }, { pluginEnv: () => ({}) });
    eq(noPlugin.incomplete[0].missing, ['AGENT_TOWER_CHAT_HOME', 'AGENT_TOWER_CHAT_HOOKS_DIR', 'AGENT_TOWER_OPENCODE_ID', 'AWS_BEARER_TOKEN_BEDROCK', 'GITHUB_TOKEN'],
      'with the plugin not in place, its variables cannot be worked out and count as missing');
    const proot = tmp('engines-config-plugin');
    fs.mkdirSync(path.join(proot, 'opencode-plugin', 'agent-work-plan'), { recursive: true });
    eq(E.pluginEnvOf(proot), {}, 'pluginEnvOf() gives nothing while the plugin\'s index.js is not there');
    fs.writeFileSync(path.join(proot, 'opencode-plugin', 'agent-work-plan', 'index.js'), '');
    eq(E.pluginEnvOf(proot), { AGENT_TOWER_CHAT_HOOKS_DIR: path.join(proot, 'opencode-plugin', 'agent-work-plan', 'hooks'), AGENT_TOWER_CHAT_HOME: proot, AGENT_TOWER_OPENCODE_ID: 'opencode' },
      'and once it is, the variables the window gives OpenCode for it');
    eq(l.engines.claude.claudeSettings.windowName, 'proj', 'the settings go as they were kept');
  }

  /* ---------- the window names its folder; the host keeps it ---------- */
  {
    const kd = dirs(tmp('engines-config-window'));
    const one = path.join(kd.base, 'one'), two = path.join(kd.base, 'two');
    fs.mkdirSync(one, { recursive: true });
    fs.mkdirSync(two, { recursive: true });
    const { createHost } = H('host.js');
    const remote = H('remote.js');
    const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const fake = createFakeEngine();
    const keep = createKeeper({ d: kd, writer: () => ({ build: 'h' }) });
    const heard = [];
    const host = createHost({ d: kd, version: 't', log: () => {}, idleHostMs: 600000,
      onConfigure: (params, previous, from, opts) => { heard.push({ folder: params.folder, alone: !!(opts && opts.alone) }); if (!(opts && opts.alone)) keep(params, from); },
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
    let folderNow = one;
    let changed = null;
    let w = null;
    try {
      await host.listen();
      w = remote.createBackend({ dirs: kd, version: 't', build: '', reconnectMs: 100, connectMs: 5000, notice: () => {}, start: async () => {},
        folder: () => folderNow, onDidChangeFolders: (fn) => { changed = fn; return { dispose: () => { changed = null; } }; },
        engines: { opencode: { channels: () => [{ name: 'Mine', env: { SECRET_THING: SECRETS.anthropic } }], storageDir: kd.base } } });
      await w.listSessions({});
      eq(heard[0], { folder: one, alone: false }, 'a window\'s configure names its first folder');
      const f1 = path.join(kd.run, 'engines-config', `${folderKey(one).key}.json`);
      eq([fs.existsSync(f1), fs.readFileSync(f1, 'utf8').includes(SECRETS.anthropic)], [true, false], 'the host keeps that window\'s settings for it, without the variables\' values');
      folderNow = two;
      if (changed) changed(); else bad('the window listens for its folders to change');
      await until(() => heard.length >= 2, 3000);
      eq(heard[1] && heard[1].folder, two, 'when its folders change, the window configures again with its new first folder');
      const f2 = path.join(kd.run, 'engines-config', `${folderKey(two).key}.json`);
      eq([fs.existsSync(f1), fs.existsSync(f2)], [true, true], 'each folder\'s settings are kept in a file of its own');
    } finally {
      if (w) await w.dispose();
      await host.close();
    }
  }
};
