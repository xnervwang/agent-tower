// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The uninstall hook (src/uninstall.js): package.json names it and the package carries it; it loads in plain Node; and it
 * removes Agent Tower's work plan plugin from Codex, Claude Code and Antigravity only from the last copy on the machine,
 * and only from an agent that holds the plugin, saying where the plans went or why nothing was removed.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const pack = require(path.join(root, 'shared', 'build', 'pack-vsix.js'));
  eq([pkg.scripts && pkg.scripts['vscode:uninstall'], fs.existsSync(path.join(root, 'src', 'uninstall.js')),
    ...['src/uninstall.js', 'chat/src/shared/installed-copies.js', 'chat/src/claude-workplan/index.js', 'src/engines/claude/launch.js'].map((f) => pack.ignored(pack.ignoreRules(root), f))],
  ['node ./src/uninstall.js', true, false, false, false, false], 'package.json runs src/uninstall.js on uninstall, and the package carries it and what it reads');

  {
    const home = tmp('uninstall-load');
    const r = cp.spawnSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(root, 'src', 'uninstall.js'))}); console.log('loaded')`],
      { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: 'utf8' });
    eq([r.status, (r.stdout || '').trim()], [0, 'loaded'], 'the hook and what it requires load in plain Node, with no vscode module');
  }

  /* The copies are looked for under the given home only, not in an extensions folder this process was started from. */
  const outer = process.env.VSCODE_EXTENSIONS;
  delete process.env.VSCODE_EXTENSIONS;
  try {
    const { run } = require(path.join(root, 'src', 'uninstall.js'));
    const ID = 'xnervwang.agent-tower';
    /* A stand-in for the autostart entry's removal (src/agent-host/autostart.js), which test/parts/98zt-autostart-uninstall.js checks: none to remove. */
    const noEntry = async () => ({ state: 'absent', reason: null, changed: false });

    /* An extensions folder holding this copy, marked for deletion as an editor marks the folder it is uninstalling. */
    const setUp = (name, { marked = true, otherEditor = false } = {}) => {
      const base = tmp(name);
      const home = path.join(base, 'home');
      const exts = path.join(home, '.vscode-server', 'extensions');
      const ext = path.join(exts, `${ID}-1.27.0`);
      fs.mkdirSync(ext, { recursive: true });
      fs.writeFileSync(path.join(ext, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '1.27.0' }));
      if (marked) fs.writeFileSync(path.join(exts, '.obsolete'), JSON.stringify({ [`${ID}-1.27.0`]: true }));
      if (otherEditor) fs.mkdirSync(path.join(home, '.vscode-insiders', 'extensions', `${ID}-1.26.0`), { recursive: true });
      const agentTowerHome = path.join(home, '.agent-tower');
      fs.mkdirSync(agentTowerHome, { recursive: true });
      return { home, ext, agentTowerHome, env: { PATH: '', CODEX_HOME: path.join(base, 'codex') } };
    };
    /* Stand-ins for the plugin's files and for Codex: what Codex holds, and what removing it answers. */
    const stand = (versions, answer) => {
      const calls = [];
      const lines = [];
      return {
        calls, lines,
        opts: {
          autostart: noEntry,
          log: (l) => lines.push(l),
          plugin: { installedVersions: (h) => { calls.push(['installedVersions', h]); return versions; } },
          opener: (o) => async (fn) => {
            calls.push(['open', o.env.CODEX_HOME, o.home]);
            return fn({ uninstallPlugin: async () => { calls.push(['uninstallPlugin']); if (answer instanceof Error) throw answer; return answer; } });
          },
        },
      };
    };

    {
      const u = setUp('uninstall-last');
      const s = stand(['1.0.0'], { kept: '/backup/plans-x/codex' });
      const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      eq([said, s.calls, s.lines], [{ codex: 'removed', claude: 'not installed', antigravity: 'not installed', autostart: 'not installed' },
        [['installedVersions', u.env.CODEX_HOME], ['open', u.env.CODEX_HOME, u.agentTowerHome], ['uninstallPlugin']],
        [`removed the work plan plugin from ${u.env.CODEX_HOME}; its plans were copied to /backup/plans-x/codex`]],
      'the last copy removes the plugin from the CODEX_HOME it runs with, and says where the plans were copied');
    }

    {
      /* The scheduled commands still running are asked to stop, as no host may be left to stop them. */
      const u = setUp('uninstall-commands');
      const tasks = path.join(u.agentTowerHome, 'schedules', 'tasks');
      const claim = (id, owner, keeper) => { const dir = path.join(tasks, `${id}.running`); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify(owner)); if (keeper) fs.writeFileSync(path.join(dir, 'keeper.json'), '{}'); return dir; };
      const cmd = claim('c0c0c0c0c0c0', { kind: 'command', runId: 'c0c0c0c0c0c0-5' }, true);
      const prompt = claim('a1a1a1a1a1a1', { runId: 'a1a1a1a1a1a1-5' }, false);
      const s = stand([], { kept: '' });
      await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      eq([JSON.parse(fs.readFileSync(path.join(cmd, 'stop.json'), 'utf8')).reason, fs.existsSync(path.join(prompt, 'stop.json')), s.lines], ['uninstall', false, ['asked 1 scheduled command still running to stop']],
        'the last copy asks each scheduled command still running to stop, and says so');
    }

    {
      const u = setUp('uninstall-failed');
      const s = stand(['1.0.0'], new Error('config.toml still lists the agent-tower marketplace'));
      const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      eq([said, s.lines], [{ codex: 'failed', claude: 'not installed', antigravity: 'not installed', autostart: 'not installed' }, [`the work plan plugin was not removed from ${u.env.CODEX_HOME}: config.toml still lists the agent-tower marketplace`]],
        'a removal Codex refuses is said, not thrown');
    }

    const leftAlone = async (name, setup, versions = ['1.0.0']) => {
      const u = setUp(name, setup);
      const s = stand(versions, { kept: '' });
      const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      return [said, s.calls.some((c) => c[0] === 'open')];
    };
    eq(await leftAlone('uninstall-other-editor', { otherEditor: true }), [{ codex: 'other copies', claude: 'other copies', antigravity: 'other copies', autostart: 'other copies' }, false],
      'another editor\'s copy keeps the plugin in both agents, and Codex is not started');
    eq(await leftAlone('uninstall-update', { marked: false }), [{ codex: 'other copies', claude: 'other copies', antigravity: 'other copies', autostart: 'other copies' }, false],
      'a copy its editor has not marked for deletion, as after an update, keeps the plugin');
    eq(await leftAlone('uninstall-gone', {}, []), [{ codex: 'not installed', claude: 'not installed', antigravity: 'not installed', autostart: 'not installed' }, false],
      'a plugin Codex no longer holds is left alone without starting Codex');

    /* Antigravity: the plugin's folder in ~/.gemini/config/plugins, put there as the window puts it, goes with its entry in
       config.json, and the plans stay; another plugin's folder of the same name is left alone. */
    {
      const agy = require(path.join(root, 'src', 'engines', 'antigravity', 'plugin.js'));
      const u = setUp('uninstall-antigravity');
      const home = agy.homeIn(u.env, u.home);
      await agy.install({ home, python: null, platform: 'linux', machine: 'm1' });
      fs.writeFileSync(agy.configFile(home), JSON.stringify({ plugins: { 'agent-work-plan': { enabled: true } } }));
      const plan = path.join(agy.planDir(home), 'c0ffee00-0000-4000-8000-0000000000e5.json');
      fs.mkdirSync(path.dirname(plan), { recursive: true });
      fs.writeFileSync(plan, '{"nodes":[]}');
      const s = stand([], { kept: '' });
      const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      eq([said, fs.existsSync(agy.pluginDir(home)), fs.existsSync(plan), JSON.parse(fs.readFileSync(agy.configFile(home), 'utf8')), s.lines],
        [{ codex: 'not installed', claude: 'not installed', antigravity: 'removed', autostart: 'not installed' }, false, true, { plugins: {} },
          [`Antigravity: removed the work plan plugin from ${agy.pluginDir(home)} and its entry in ${agy.configFile(home)}; its plans stay in ${agy.planDir(home)}`]],
        'the last copy removes the plugin from Antigravity and its entry in config.json, and says the plans stay where they are');
      const v = setUp('uninstall-antigravity-foreign');
      const vhome = agy.homeIn(v.env, v.home);
      fs.mkdirSync(agy.pluginDir(vhome), { recursive: true });
      fs.writeFileSync(path.join(agy.pluginDir(vhome), 'plugin.json'), '{"name":"agent-work-plan"}');
      const t = stand([], { kept: '' });
      const left = await run({ extensionPath: v.ext, env: v.env, home: v.home, agentTowerHome: v.agentTowerHome, ...t.opts });
      eq([left.antigravity, fs.existsSync(path.join(agy.pluginDir(vhome), 'plugin.json')), t.lines.length], ['another plugin', true, 1],
        'a folder of that name that Agent Tower did not put there is left in place, and the hook says so');
    }

    /* deactivate starts the hook at once when its editor is taking this copy away, rather than leaving it until the folder
       is deleted, which in remote development is the remote server's next start. */
    {
      const { startIfUninstalling } = require(path.join(root, 'src', 'uninstall.js'));
      const started = (name, setup, more = () => {}) => {
        const u = setUp(name, setup);
        more(u);
        const spawned = [];
        const said = startIfUninstalling(u.ext, { spawn: (bin, args, opts) => { spawned.push([bin, args, opts.detached]); return { unref() {} }; } });
        return { said, spawned, ext: u.ext };
      };
      const gone = started('detach-uninstalling');
      eq([gone.said, gone.spawned], [true, [[process.execPath, [path.join(gone.ext, 'src', 'uninstall.js')], true]]],
        'a copy its editor marked for deletion, with no other copy beside it, starts src/uninstall.js in a process of its own');
      const kept = started('detach-unmarked', { marked: false });
      eq([kept.said, kept.spawned], [false, []], 'a copy nobody marked, as at a reload or a closing window, starts nothing');
      const updated = started('detach-update', {}, (v) => fs.mkdirSync(path.join(path.dirname(v.ext), `${ID}-1.28.0`)));
      eq([updated.said, updated.spawned], [false, []], 'a copy marked because a newer one was installed beside it starts nothing');
      eq(startIfUninstalling(''), false, 'no folder, nothing started');
    }

    /* Claude Code, through stand-ins for src/claude-workplan and for finding its program. */
    const STAMP = '2026-01-02T03-04-05-678Z';
    const claudeStand = (answer) => {
      const calls = [];
      const lines = [];
      return {
        calls, lines,
        opts: {
          autostart: noEntry,
          log: (l) => lines.push(l),
          plugin: { installedVersions: () => [] },
          stamp: STAMP,
          findClaude: () => { calls.push(['find']); return '/bin/claude-here'; },
          claudePlan: {
            removeSync: (o) => {
              calls.push(['removeSync', o.claude, o.config, o.home, o.stamp]);
              if (answer instanceof Error) throw answer;
              return answer;
            },
          },
        },
      };
    };
    {
      const u = setUp('uninstall-claude');
      const config = path.join(u.home, '.claude');
      const said = `agent-work-plan@agent-tower was taken out of ${config}; its plans were copied to /backup/plans-x/claude`;
      const s = claudeStand({ outcome: 'removed', kept: '/backup/plans-x/claude', said });
      const r = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      eq([r, s.calls, s.lines], [{ codex: 'not installed', claude: 'removed', antigravity: 'not installed', autostart: 'not installed' },
        [['find'], ['removeSync', '/bin/claude-here', config, u.agentTowerHome, STAMP]], [`Claude Code: ${said}`]],
      'the last copy takes the plugin out of the Claude Code folder of the home it runs with, through the claude program found, and logs where the plans went');

      const other = setUp('uninstall-claude-dir');
      const dir = path.join(other.home, 'elsewhere-claude');
      const t = claudeStand({ outcome: 'copy failed', kept: '', said: 'the plans could not be copied (no space)' });
      const failed = await run({ extensionPath: other.ext, env: { ...other.env, CLAUDE_CONFIG_DIR: dir }, home: other.home, ...t.opts });
      eq([failed, t.calls[1].slice(2, 4), t.lines], [{ codex: 'not installed', claude: 'copy failed', antigravity: 'not installed', autostart: 'not installed' }, [dir, path.join(other.home, '.agent-tower')],
        ['Claude Code: the plans could not be copied (no space)']],
      'with CLAUDE_CONFIG_DIR set it is that folder, ~/.agent-tower is the default backup home, and a removal that did not happen is logged, not thrown');

      const results = [];
      for (const outcome of ['removed', 'not registered', 'no claude program', 'not writable', 'copy failed', 'failed']) {
        const c = claudeStand({ outcome, kept: '', said: outcome });
        const got = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...c.opts });
        results.push([outcome, got.claude, c.lines.length]);
      }
      eq(results, [['removed', 'removed', 1], ['not registered', 'not installed', 0], ['no claude program', 'no claude program', 1],
        ['not writable', 'not writable', 1], ['copy failed', 'copy failed', 1], ['failed', 'failed', 1]],
      'each outcome of the removal gives the hook\'s answer for Claude Code, and only a plugin Claude Code does not list goes unlogged');

      const thrown = claudeStand(new Error('settings.json is not JSON'));
      const broke = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...thrown.opts });
      eq([broke, thrown.lines], [{ codex: 'not installed', claude: 'failed', antigravity: 'not installed', autostart: 'not installed' }, [`Claude Code: the work plan plugin was not removed from ${config}: settings.json is not JSON`]],
        'a removal that throws is logged as failed, not thrown');
    }

    /* This copy in an extensions folder of its own outside the home folder, as VS Code started with --extensions-dir or
       a portable VS Code keeps it, marked for deletion, with no agent's extension anywhere yet. */
    const ownFolder = (name) => {
      const base = tmp(name);
      const home = path.join(base, 'home');
      const exts = path.join(base, 'portable', 'data', 'extensions');
      const ext = path.join(exts, `${ID}-1.27.0`);
      fs.mkdirSync(ext, { recursive: true });
      fs.mkdirSync(home, { recursive: true });
      fs.writeFileSync(path.join(ext, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '1.27.0' }));
      fs.writeFileSync(path.join(exts, '.obsolete'), JSON.stringify({ [`${ID}-1.27.0`]: true }));
      return { base, home, exts, ext, agentTowerHome: path.join(home, '.agent-tower'), env: { PATH: '', CODEX_HOME: path.join(base, 'codex') } };
    };

    /* The claude program the hook finds by itself (no findClaude given), seen by a stand-in removal: the one in Claude
       Code's extension beside this copy, in the editor's own extensions folder, which VS Code started with
       --extensions-dir or a portable VS Code keeps outside the home folder's; else, as before, the newest under the home
       folder's extension folders. */
    {
      const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
      const claudeCode = (dir, version) => {
        const bin = path.join(dir, `anthropic.claude-code-${version}-linux-x64`, 'resources', 'native-binary');
        fs.mkdirSync(bin, { recursive: true });
        fs.writeFileSync(path.join(bin, exe), '');
        return path.join(bin, exe);
      };
      const found = async (u) => {
        let got = null;
        const r = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, autostart: noEntry, log: () => {}, stamp: STAMP,
          plugin: { installedVersions: () => [] }, claudePlan: { removeSync: (o) => { got = o.claude; return { outcome: 'not registered', said: '' }; } } });
        return [r.claude, got];
      };

      const beside = ownFolder('uninstall-claude-beside');
      const program = claudeCode(beside.exts, '2.1.353');
      eq(await found(beside), ['not installed', program],
        "Claude Code's extension beside this copy, in an extensions folder outside the home folder's, gives the program the hook takes the plugin out with");

      const two = ownFolder('uninstall-claude-beside-two');
      claudeCode(two.exts, '2.1.9');
      const newer = claudeCode(two.exts, '2.1.353');
      eq(await found(two), ['not installed', newer], 'of two versions beside it, the newer one');

      const marked = ownFolder('uninstall-claude-beside-marked');
      claudeCode(marked.exts, '2.1.353');
      fs.writeFileSync(path.join(marked.exts, '.obsolete'), JSON.stringify({ [`${ID}-1.27.0`]: true, 'anthropic.claude-code-2.1.353-linux-x64': true }));
      const atHome = claudeCode(path.join(marked.home, '.vscode', 'extensions'), '2.1.300');
      eq(await found(marked), ['not installed', atHome], 'one beside it that the editor marked for deletion is passed over, for the one under the home folder');

      const none = ownFolder('uninstall-claude-none-beside');
      const home = claudeCode(path.join(none.home, '.vscode', 'extensions'), '2.1.300');
      eq(await found(none), ['not installed', home], 'with none beside it, the newest under the home folder\'s extension folders, as before');
    }

    /* The codex program the hook starts by itself (the window's own opener, no opener given), seen by a stand-in for
       starting it: the one in Codex's extension beside this copy, for the same reason; else, as before, the one in the
       newest Codex extension under the home folder's extension folders. That search reads the home folder of this
       process, so the check's own home stands in for it during the call. */
    {
      const { localOpener } = require(path.join(root, 'chat', 'src', 'host', 'codex-work-plan.js'));
      const plat = { linux: 'linux', darwin: 'macos', win32: 'windows' }[process.platform] || process.platform;
      const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch] || process.arch;
      const exe = process.platform === 'win32' ? 'codex.exe' : 'codex';
      const codexExt = (dir, version) => {
        const bin = path.join(dir, `openai.chatgpt-${version}-linux-x64`, 'bin', `${plat}-${arch}`);
        fs.mkdirSync(bin, { recursive: true });
        fs.writeFileSync(path.join(bin, exe), '');
        return path.join(bin, exe);
      };
      const set = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
      const started = async (u) => {
        let got = null;
        const was = [process.env.HOME, process.env.USERPROFILE];
        set('HOME', u.home);
        set('USERPROFILE', u.home);
        try {
          const r = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, autostart: noEntry, log: () => {}, stamp: STAMP,
            plugin: { installedVersions: () => ['1.0.0'] }, findClaude: () => '', claudePlan: { removeSync: () => ({ outcome: 'not registered', said: '' }) },
            opener: (o) => localOpener({ ...o, start: async (spec) => { got = spec.program; throw new Error('not started'); } }) });
          return [r.codex, got];
        } finally {
          set('HOME', was[0]);
          set('USERPROFILE', was[1]);
        }
      };

      const beside = ownFolder('uninstall-codex-beside');
      const program = codexExt(beside.exts, '26.1215.41732');
      eq(await started(beside), ['failed', program],
        "Codex's extension beside this copy, in an extensions folder outside the home folder's, gives the codex program the hook starts to take the plugin out");

      const two = ownFolder('uninstall-codex-beside-two');
      codexExt(two.exts, '26.1209.30000');
      const newer = codexExt(two.exts, '26.1215.41732');
      eq(await started(two), ['failed', newer], 'of two versions of Codex\'s extension beside it, the newer one');

      const marked = ownFolder('uninstall-codex-beside-marked');
      codexExt(marked.exts, '26.1215.41732');
      fs.writeFileSync(path.join(marked.exts, '.obsolete'), JSON.stringify({ [`${ID}-1.27.0`]: true, 'openai.chatgpt-26.1215.41732-linux-x64': true }));
      const atHome = codexExt(path.join(marked.home, '.vscode', 'extensions'), '26.1209.30000');
      eq(await started(marked), ['failed', atHome], 'a Codex extension beside it that the editor marked for deletion is passed over, for the one under the home folder');

      const none = ownFolder('uninstall-codex-none-beside');
      const home = codexExt(path.join(none.home, '.vscode', 'extensions'), '26.1209.30000');
      eq(await started(none), ['failed', home], 'with no Codex extension beside it, the one under the home folder\'s extension folders, as before');
    }

    /* Through the window's own opener, with the codex on PATH a stand-in app-server: the plugin installed as the
       window installs it, then removed by the hook, its plan copied first. */
    if (process.platform === 'win32') note('the removal through a codex on PATH is checked where a shell script can stand in for codex');
    else {
      const u = setUp('uninstall-through-codex');
      const names = require(path.join(root, 'src', 'engines', 'codex', 'plugin-names.js'));
      const bin = path.join(u.home, 'bin');
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(root, 'test', 'fake-codex-app-server.js'))} "$@"\n`, { mode: 0o755 });
      const env = { ...u.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'plugin.js') };
      fs.mkdirSync(u.env.CODEX_HOME, { recursive: true });
      const { localOpener } = require(path.join(root, 'chat', 'src', 'host', 'codex-work-plan.js'));
      await localOpener({ env, home: u.agentTowerHome })((e) => e.installPlugin({ python: null }));
      const plan = path.join(names.planDir(u.env.CODEX_HOME), '01a2b3c4-0000-7000-8000-000000000001.json');
      fs.mkdirSync(path.dirname(plan), { recursive: true });
      fs.writeFileSync(plan, '{"nodes":[{"title":"kept"}]}');
      const installed = fs.existsSync(names.cacheDir(u.env.CODEX_HOME));
      const lines = [];
      const said = await run({ extensionPath: u.ext, env, home: u.home, agentTowerHome: u.agentTowerHome, autostart: noEntry, log: (l) => lines.push(l) });
      const backups = (() => { try { return fs.readdirSync(u.env.CODEX_HOME).filter((n) => n.startsWith('agent-work-plan-plans-')); } catch (_) { return []; } })();
      const copied = backups.length === 1 && fs.existsSync(path.join(u.env.CODEX_HOME, backups[0], path.basename(plan)));
      eq([installed, said.codex, fs.existsSync(names.cacheDir(u.env.CODEX_HOME)), copied, /its plans were copied to /.test(lines.join('\n'))],
        [true, 'removed', false, true, true], 'with the codex on PATH, the hook removes the plugin the window installed and copies its plans first');
    }

    /* Through src/claude-workplan, with the claude on PATH a stand-in that keeps Claude Code's records of its plugins and
       marketplaces: the plugin registered as the window registers it, with one plan, then the hook run. */
    if (process.platform === 'win32') note('the removal through a claude on PATH is checked where a shell script can stand in for claude');
    else {
      const cw = require(path.join(root, 'chat', 'src', 'claude-workplan', 'index.js'));
      const registered = async (name) => {
        const u = setUp(name);
        const config = path.join(u.home, '.claude');
        const bin = path.join(u.home, 'bin');
        fs.mkdirSync(bin);
        const calls = path.join(bin, 'calls.log');
        fs.writeFileSync(path.join(bin, 'claude.js'), `const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), dir = ${JSON.stringify(path.join(config, 'plugins'))};
fs.appendFileSync(${JSON.stringify(calls)}, args.join(' ') + '\\n');
const rd = (f, empty) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (_) { return empty; } };
const wr = (f, v) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, f), JSON.stringify(v)); };
if (args[0] === 'plugin' && args[1] === 'install') { const r = rd('installed_plugins.json', { plugins: {} }); r.plugins[args[2]] = []; wr('installed_plugins.json', r); }
if (args[0] === 'plugin' && args[1] === 'uninstall') {
  const r = rd('installed_plugins.json', { plugins: {} }); delete r.plugins[args[2]]; wr('installed_plugins.json', r);
  fs.rmSync(${JSON.stringify(cw.planDir(config))}, { recursive: true, force: true });
}
if (args[1] === 'marketplace' && args[2] === 'add') { const m = rd('known_marketplaces.json', {}); m[${JSON.stringify(cw.MARKETPLACE)}] = { source: args[3] }; wr('known_marketplaces.json', m); }
if (args[1] === 'marketplace' && args[2] === 'remove') { const m = rd('known_marketplaces.json', {}); delete m[args[3]]; wr('known_marketplaces.json', m); }
process.exit(0);
`);
        fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(bin, 'claude.js'))} "$@"\n`, { mode: 0o755 });
        const env = { ...u.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
        await cw.register({ claude: path.join(bin, 'claude'), env, config, home: u.agentTowerHome, python: null });
        const plan = path.join(cw.planDir(config), '0b6a1c52-1111-4c7e-9d3a-0000000000a1.json');
        fs.mkdirSync(path.dirname(plan), { recursive: true });
        fs.writeFileSync(plan, '{"nodes":[{"title":"kept"}]}');
        const ran = () => fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean);
        return { u, config, env, plan, ran, before: [cw.listed(config, cw.REF), cw.marketKnown(config), fs.existsSync(cw.marketDir(u.agentTowerHome))] };
      };
      const STAMP = '2026-01-02T03-04-05-678Z';

      {
        const r = await registered('uninstall-through-claude');
        const lines = [];
        const said = await run({ extensionPath: r.u.ext, env: r.env, home: r.u.home, agentTowerHome: r.u.agentTowerHome, stamp: STAMP, autostart: noEntry, log: (l) => lines.push(l) });
        const kept = path.join(r.u.agentTowerHome, 'backup', `plans-${STAMP}`, 'claude', path.basename(r.plan));
        const copied = fs.existsSync(kept) && fs.readFileSync(kept, 'utf8') === '{"nodes":[{"title":"kept"}]}';
        eq([r.before, said.claude, cw.listed(r.config, cw.REF), cw.marketKnown(r.config), fs.existsSync(r.plan), copied, fs.existsSync(cw.marketDir(r.u.agentTowerHome)),
          r.ran().slice(-2), lines.length === 1 && lines[0].startsWith('Claude Code: ') && lines[0].includes(`its plans were copied to ${path.dirname(kept)}`)],
        [[true, true, true], 'removed', false, false, false, true, false, [`plugin uninstall ${cw.REF}`, `plugin marketplace remove ${cw.MARKETPLACE}`], true],
        'with the claude on PATH, the hook copies the plans, takes the plugin and its marketplace out of Claude Code, and deletes the marketplace folder');
      }

      {
        const r = await registered('uninstall-claude-no-program');
        const lines = [];
        const n = r.ran().length;
        const said = await run({ extensionPath: r.u.ext, env: r.env, home: r.u.home, agentTowerHome: r.u.agentTowerHome, stamp: STAMP, findClaude: () => '', autostart: noEntry, log: (l) => lines.push(l) });
        eq([said.claude, cw.listed(r.config, cw.REF), fs.existsSync(r.plan), fs.existsSync(cw.marketDir(r.u.agentTowerHome)), r.ran().length - n, lines.length],
          ['no claude program', true, true, false, 0, 1],
          'with no claude program found, the registration and the plans stay, and the marketplace folder is deleted so that Claude Code does not load the plugin');
      }

      if (typeof process.getuid === 'function' && process.getuid() === 0) note('a Claude Code folder the hook cannot write is checked by a user other than root');
      else {
        const r = await registered('uninstall-claude-read-only');
        const plugins = path.join(r.config, 'plugins');
        const lines = [];
        const n = r.ran().length;
        fs.chmodSync(plugins, 0o555);
        let said;
        try {
          said = await run({ extensionPath: r.u.ext, env: r.env, home: r.u.home, agentTowerHome: r.u.agentTowerHome, stamp: STAMP, autostart: noEntry, log: (l) => lines.push(l) });
        } finally { fs.chmodSync(plugins, 0o755); }
        eq([said.claude, cw.listed(r.config, cw.REF), fs.existsSync(r.plan), fs.existsSync(cw.marketDir(r.u.agentTowerHome)), r.ran().length - n,
          fs.existsSync(path.join(r.u.agentTowerHome, 'backup')), lines.length === 1 && lines[0].includes(plugins)],
        ['not writable', true, true, false, 0, false, true],
        'a Claude Code folder the removal cannot write is left as it is, with nothing run and nothing copied, and the marketplace folder is deleted');
      }
    }
  } finally {
    if (outer !== undefined) process.env.VSCODE_EXTENSIONS = outer;
  }
};
