// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin for Claude Code when Agent Tower is uninstalled (chat/src/claude-workplan/index.js removeSync)
 * and in Show Status (chat/src/claude-workplan/status.js, the Claude Code engine's statusRows). The claude program is a
 * stand-in that keeps Claude Code's records as Claude Code 2.1.346 does: `plugin uninstall` takes the plugin out of
 * installed_plugins.json and settings.json and deletes its data folder, `plugin marketplace remove` takes the
 * marketplace out of known_marketplaces.json and settings.json. Session ids are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = (n) => `${String(n).padStart(8, '0')}-2222-4333-8444-${String(n).padStart(12, '0')}`;

module.exports = async ({ eq, note, tmp, root }) => {
  const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
  const status = require(path.join(root, 'chat', 'src', 'claude-workplan', 'status.js'));
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
  const exists = (p) => fs.existsSync(p);

  /* The stand-in claude program in `dir`, for Claude Code folder `config`; `fail` names a command it fails. */
  function fakeClaude(dir, config, { fail = '' } = {}) {
    const log = path.join(dir, 'calls.log');
    const body = `const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), config = ${JSON.stringify(config)};
fs.appendFileSync(${JSON.stringify(log)}, args.join(' ') + '\\n');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const wr = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
const plugins = path.join(config, 'plugins', 'installed_plugins.json'), known = path.join(config, 'plugins', 'known_marketplaces.json');
const settings = path.join(config, 'settings.json');
if (${JSON.stringify(fail)} && args.join(' ').startsWith(${JSON.stringify(fail)})) { console.error('it failed'); process.exit(1); }
if (args[1] === 'uninstall') {
  const r = rd(plugins, { plugins: {} }); delete r.plugins[args[2]]; wr(plugins, r);
  const s = rd(settings, {}); if (s.enabledPlugins) delete s.enabledPlugins[args[2]]; wr(settings, s);
  fs.rmSync(path.join(config, 'plugins', 'data', ${JSON.stringify(cw.DATA)}), { recursive: true, force: true });
  console.log('Successfully uninstalled'); process.exit(0);
}
if (args[1] === 'marketplace' && args[2] === 'remove') {
  const k = rd(known, {}); delete k[args[3]]; wr(known, k);
  const s = rd(settings, {}); if (s.extraKnownMarketplaces) delete s.extraKnownMarketplaces[args[3]]; wr(settings, s);
  console.log('Successfully removed'); process.exit(0);
}
process.exit(3);
`;
    let file;
    if (process.platform !== 'win32') {
      file = path.join(dir, 'claude');
      fs.writeFileSync(file, `#!${process.execPath}\n${body}`, { mode: 0o755 });
    } else {
      fs.writeFileSync(path.join(dir, 'claude.js'), body);
      file = path.join(dir, 'claude.cmd');
      fs.writeFileSync(file, `@"${process.execPath}" "%~dp0claude.js" %*\r\n`);
    }
    return { file, calls: () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } } };
  }

  /* A Claude Code folder with the plugin registered as `plugin marketplace add` and `plugin install` leave it, the
     marketplace folder staged under `home`, and one conversation's plan with its closed rows and bytecode beside it. */
  function setup(name, { enabled = true, plans = true } = {}) {
    const config = tmp(`${name}-config`), home = tmp(`${name}-home`), bin = tmp(`${name}-bin`);
    const market = cw.marketDir(home);
    write(path.join(market, '.claude-plugin', 'marketplace.json'), '{"name":"agent-tower"}');
    write(path.join(market, cw.PLUGIN, '.claude-plugin', 'plugin.json'), '{"name":"agent-work-plan","version":"1.0.0"}');
    write(path.join(market, cw.STAGED_BY), '{"version":"9.8.7","installed":0}\n');
    write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [cw.REF]: [{ scope: 'user', version: '1.0.0' }] } }));
    write(path.join(config, 'plugins', 'known_marketplaces.json'), JSON.stringify({ [cw.MARKETPLACE]: { source: { source: 'directory', path: market }, installLocation: market } }));
    write(path.join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: enabled }, extraKnownMarketplaces: { [cw.MARKETPLACE]: { source: { source: 'directory', path: market } } } }));
    const dir = cw.planDir(config);
    write(path.join(dir, 'config.json'), '{"enabled":true}\n');
    if (plans) {
      write(path.join(dir, `${SID(1)}.json`), '{"nodes":[{"title":"Keep me"}]}');
      write(path.join(dir, `${SID(1)}.reply.json`), '{}');
      write(path.join(dir, 'closed', `${SID(1)}.json`), '{"nodes":[]}');
      write(path.join(dir, 'pycache', 'plan_common.cpython-312.pyc'), 'bytecode');
    }
    return { config, home, bin, market, dir, claude: fakeClaude(bin, config) };
  }
  const records = (config) => [cw.listed(config, cw.REF), cw.marketKnown(config), (json(path.join(config, 'settings.json')) || {}).enabledPlugins || {}];
  const STAMP = '2026-12-14T01-02-03-004Z';

  /* The way the uninstall hook runs: the plans copied, the plugin and its marketplace taken out, the folder deleted. */
  {
    const t = setup('removed');
    const r = cw.removeSync({ claude: t.claude.file, config: t.config, home: t.home, stamp: STAMP });
    const kept = path.join(t.home, 'backup', `plans-${STAMP}`, 'claude');
    eq([r.outcome, r.kept], ['removed', kept], 'removeSync takes the plugin out and says where the plans were copied');
    eq([fs.readFileSync(path.join(kept, `${SID(1)}.json`), 'utf8'), exists(path.join(kept, `${SID(1)}.reply.json`)), exists(path.join(kept, 'closed', `${SID(1)}.json`)),
      exists(path.join(kept, 'config.json')), exists(path.join(kept, 'pycache'))], ['{"nodes":[{"title":"Keep me"}]}', true, true, true, false],
    'the plans folder is copied whole, the closed rows with it, and the hooks\' bytecode left out');
    const told = fs.readFileSync(path.join(kept, cw.BACKUP_NOTE), 'utf8');
    eq([/work plans from Agent Tower's work plan plugin for Claude Code/.test(told), told.includes(cw.planDir(t.config))], [true, true],
      'a note beside them says what they are and where they go back to');
    eq(t.claude.calls(), [`plugin uninstall ${cw.REF}`, `plugin marketplace remove ${cw.MARKETPLACE}`], 'the plugin goes first, then its marketplace');
    eq([...records(t.config), exists(t.dir), exists(t.market), exists(path.dirname(t.market))], [false, false, {}, false, false, false],
      'Claude Code no longer lists either, its plans folder is gone with the plugin, and the marketplace folder and its empty parent are deleted');
    const again = cw.removeSync({ claude: t.claude.file, config: t.config, home: t.home, stamp: STAMP });
    eq([again.outcome, t.claude.calls().length], ['not registered', 2], 'running it again finds nothing registered and runs nothing');
  }

  /* The copy cannot be made: the registration and the plans stay, and the plugin's folder goes, so it is not loaded. */
  {
    const t = setup('copyfail');
    write(path.join(t.home, 'backup', `plans-${STAMP}`, 'claude', 'there.txt'), 'x');
    const r = cw.removeSync({ claude: t.claude.file, config: t.config, home: t.home, stamp: STAMP });
    eq([r.outcome, r.kept, t.claude.calls(), records(t.config)[0], exists(path.join(t.dir, `${SID(1)}.json`)), exists(t.market)],
      ['copy failed', '', [], true, true, false], 'when the plans cannot be copied, nothing is run, the plugin stays registered with its plans, and its folder is deleted so that no Claude Code loads it');
  }

  /* A Claude Code folder the commands cannot write: nothing is run, since an uninstall there can delete the plans and
     fail after; the plugin's folder goes, so it is not loaded. */
  if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) {
    note('a folder that cannot be written is not checked here: on Windows and as root a mode does not stop writes');
  } else {
    const t = setup('locked');
    fs.chmodSync(path.join(t.config, 'plugins'), 0o555);
    let r;
    try { r = cw.removeSync({ claude: t.claude.file, config: t.config, home: t.home, stamp: STAMP }); } finally { fs.chmodSync(path.join(t.config, 'plugins'), 0o755); }
    eq([r.outcome, t.claude.calls(), exists(path.join(t.home, 'backup')), exists(path.join(t.dir, `${SID(1)}.json`)), exists(t.market), r.said.includes(path.join(t.config, 'plugins'))],
      ['not writable', [], false, true, false, true], 'with part of Claude Code\'s folder read only, nothing is copied or run, its folder is deleted so that it is not loaded, and the line names what cannot be written');
  }

  /* The uninstall fails: the plans are copied, the folder stays, the marketplace is not removed. */
  {
    const t = setup('unfails');
    const claude = fakeClaude(t.bin, t.config, { fail: 'plugin uninstall' });
    const r = cw.removeSync({ claude: claude.file, config: t.config, home: t.home, stamp: STAMP });
    eq([r.outcome, !!r.kept, claude.calls(), records(t.config)[0], exists(t.market), /it failed/.test(r.said)],
      ['failed', true, [`plugin uninstall ${cw.REF}`], true, true, true], 'a failed uninstall leaves the plugin registered with its folder, after the plans were copied, and says what claude said');
  }

  /* No claude program: the registration and the plans stay, and the folder goes, so no Claude Code loads it. */
  {
    const t = setup('noclaude');
    const r = cw.removeSync({ claude: '', config: t.config, home: t.home, stamp: STAMP });
    eq([r.outcome, r.kept, records(t.config)[0], exists(path.join(t.dir, `${SID(1)}.json`)), exists(t.market), exists(path.join(t.home, 'backup'))],
      ['no claude program', '', true, true, false, false], 'with no claude program, only the marketplace folder is deleted');
  }

  /* Neither registered: the folder alone goes. A plans folder with no conversation's file is not copied. */
  {
    const t = setup('none', { plans: false });
    const r = cw.removeSync({ claude: t.claude.file, config: t.config, home: t.home, stamp: STAMP });
    eq([r.outcome, r.kept, exists(path.join(t.home, 'backup'))], ['removed', '', false], 'a plans folder with no conversation\'s file in it is not copied');
    const config = tmp('none2-config'), home = tmp('none2-home');
    write(path.join(cw.marketDir(home), cw.PLUGIN, '.claude-plugin', 'plugin.json'), '{}');
    const claude = fakeClaude(tmp('none2-bin'), config);
    eq([cw.removeSync({ claude: claude.file, config, home }).outcome, claude.calls(), exists(cw.marketDir(home))], ['not registered', [], false],
      'with nothing registered, nothing is run and the marketplace folder is deleted');
  }

  /* The program a channel naming none starts, found on PATH, when none is given. */
  {
    const t = setup('onpath');
    const r = cw.removeSync({ env: { PATH: t.bin, PATHEXT: '.CMD;.EXE' }, config: t.config, home: t.home, stamp: STAMP });
    eq([r.outcome, t.claude.calls().length], ['removed', 2], 'without a program given, the claude on PATH is the one run');
  }

  /* Show Status: the plugin's line. */
  {
    const t = setup('status');
    const line = status.pluginLine(t.config);
    eq(line, `Claude Code work plan plugin in ${t.config}: loaded (${cw.REF} 1.0.0, from ${path.join(t.market, cw.PLUGIN)}, staged by Agent Tower 9.8.7)`,
      'a plugin registered, enabled and in its marketplace folder is loaded, from that folder');
    write(path.join(t.market, cw.STAGED_BY), '{"version":"9.8.7","installed":0,"id":"34db0a2da164.20261220T031512345Z"}\n');
    eq(status.pluginLine(t.config), `Claude Code work plan plugin in ${t.config}: loaded (${cw.REF} 1.0.0, from ${path.join(t.market, cw.PLUGIN)}, staged by Agent Tower 9.8.7 (build 34db0a2da164.20261220T031512345Z))`,
      'a note with its package\'s build id names the build that staged the copy by it as well');
    write(path.join(t.market, cw.STAGED_BY), '{"version":"9.8.7","installed":0}\n');
    write(path.join(t.dir, 'config.json'), '{"enabled":true,"brief":false,"tellTimeZone":true}');
    eq(status.tokenLine(t.config), 'Token mode in Claude Code conversations: their work plan plugin is Agent Tower\'s; work plan on, time-zone note on, conversation brief off, resource registration on, scheduled-task tools on',
      'the token mode\'s line says what config.json has the hooks add');
    write(path.join(t.dir, 'config.json'), '{"enabled":false,"brief":true,"tellTimeZone":false}');
    eq(/work plan off, time-zone note off, conversation brief off, resource registration on, scheduled-task tools on$/.test(status.tokenLine(t.config)), true, 'the brief is in the plan\'s note, so it is off with the work plan');
    write(path.join(t.dir, 'config.json'), JSON.stringify({ enabled: true, extensionMarkers: [path.join(t.home, 'gone')] }));
    eq(/names only editors' folders that are gone, so its hooks add none of work plan, time-zone note, conversation brief, resource registration, scheduled-task tools$/.test(status.tokenLine(t.config)), true,
      'a config.json whose editors are all gone has the hooks add nothing');
    fs.unlinkSync(path.join(t.dir, 'config.json'));
    eq(/work plan on, time-zone note on, conversation brief on, resource registration on, scheduled-task tools on \(no .*config\.json yet: the hooks' defaults\)$/.test(status.tokenLine(t.config)), true, 'with no config.json the hooks\' defaults are on');
    write(path.join(t.dir, 'config.json'), '{"enabled":true,"brief":true,"tellTimeZone":true}');
    eq([status.tokenLine(t.config, { detachedEndNotices: true }), status.lines([t.config], { detachedEndNotices: false })[1]],
      ['Token mode in Claude Code conversations: their work plan plugin is Agent Tower\'s; work plan on, time-zone note on, conversation brief on, resource registration on, scheduled-task tools on, notices when a detached command stops on',
        'Token mode in Claude Code conversations: their work plan plugin is Agent Tower\'s; work plan on, time-zone note on, conversation brief on, resource registration on, scheduled-task tools on, notices when a detached command stops off'],
      'the notices the engine sends when a detached command stops are said after the plugin\'s features, when the engine gives whether they are on');
    fs.unlinkSync(path.join(t.dir, 'config.json'));

    write(path.join(t.config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: false, 'agent-work-plan@other': true } }));
    write(path.join(t.dir, cw.UNLOADED_MARKER), 'x');
    eq(status.pluginLine(t.config), `Claude Code work plan plugin in ${t.config}: INSTALLED BUT NOT LOADED (settings.json sets enabledPlugins."${cw.REF}" to false: the token mode Interface features turned it off); agent-work-plan@other, the same plugin from another marketplace, is loaded there instead`,
      'one the token mode turned off says so, and another copy Claude Code loads is named');
    eq(status.tokenLine(t.config), 'Token mode in Claude Code conversations: Agent Tower\'s work plan plugin is not loaded there, so none of work plan, time-zone note, conversation brief, resource registration, scheduled-task tools come from it',
      'nothing comes from a plugin that is not loaded');
    eq(/come from it; notices when a detached command stops on$/.test(status.tokenLine(t.config, { detachedEndNotices: true })), true,
      'the engine\'s notices are said with a plugin that is not loaded, as they do not come from it');
    fs.unlinkSync(path.join(t.dir, cw.UNLOADED_MARKER));
    write(path.join(t.dir, cw.YIELDED_MARKER), 'x');
    eq(/: Agent Tower turned it off beside another copy Claude Code loads\)/.test(status.pluginLine(t.config)), true, 'one turned off beside another copy says so');
    fs.unlinkSync(path.join(t.dir, cw.YIELDED_MARKER));
    eq(/: turned off by Stop Loading the Work Plan Plugin in Claude Code, or in Claude Code itself\)/.test(status.pluginLine(t.config)), true, 'one turned off without a mark was turned off by hand');

    write(path.join(t.config, 'settings.json'), JSON.stringify({ enabledPlugins: { [cw.REF]: true } }));
    fs.renameSync(t.market, `${t.market}-aside`);
    eq(status.pluginLine(t.config), `Claude Code work plan plugin in ${t.config}: registered, but no copy of it is in ${t.market}, so Claude Code does not load it`,
      'a registered plugin whose marketplace folder is gone is not loaded');
    write(path.join(t.config, 'plugins', 'installed_plugins.json'), '{"plugins":{}}');
    eq(status.pluginLine(t.config), `Claude Code work plan plugin in ${t.config}: not installed: the ${cw.MARKETPLACE} marketplace is registered (${t.market}), but installed_plugins.json does not list ${cw.REF}`,
      'a marketplace registered without the plugin is not installed');
    const empty = tmp('status-empty');
    eq(status.lines([empty, empty]), [`Claude Code work plan plugin in ${empty}: not installed (installed_plugins.json does not list ${cw.REF})`,
      'Token mode in Claude Code conversations: Agent Tower\'s work plan plugin is not loaded there, so none of work plan, time-zone note, conversation brief, resource registration, scheduled-task tools come from it'],
    'each folder is given once');
    eq(status.lines([empty, t.config]).filter((l) => l.startsWith('Token mode')).map((l) => l.slice(0, l.indexOf(': '))),
      [`Token mode in Claude Code conversations in ${empty}`, `Token mode in Claude Code conversations in ${t.config}`],
      'with two folders, each token mode line names its folder');
  }

  /* The engine's statusRows gives them after its program's line, for its channels' Claude Code folder. */
  {
    const t = setup('engine');
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: t.config }, storageDir: tmp('engine-store'), channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], log: () => {} });
    const rows = await engine.statusRows();
    eq([rows.length, /^Claude Code: /.test(rows[0]), rows[1], /^Token mode in Claude Code conversations: their work plan plugin is Agent Tower's; work plan on/.test(rows[2])],
      [3, true, status.pluginLine(t.config), true], 'Show Status gets the program\'s line, then the plugin\'s and the token mode\'s');
    await engine.dispose();
  }
};
