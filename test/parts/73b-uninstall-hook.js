// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The uninstall hook (src/uninstall.js): package.json names it and the package carries it; it loads in plain Node; and it
 * removes Agent Tower's work plan plugin from Codex only from the last copy on the machine, only while the switch record
 * gives the plugin to Agent Tower, and only when Codex holds the plugin, saying where the plans went or why nothing was
 * removed.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const pack = require(path.join(root, 'shared', 'build', 'pack-vsix.js'));
  eq([pkg.scripts && pkg.scripts['vscode:uninstall'], fs.existsSync(path.join(root, 'src', 'uninstall.js')),
    pack.ignored(pack.ignoreRules(root), 'src/uninstall.js'), pack.ignored(pack.ignoreRules(root), 'chat/src/shared/installed-copies.js')],
  ['node ./src/uninstall.js', true, false, false], 'package.json runs src/uninstall.js on uninstall, and the package carries it and what it reads');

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
    const record = require(path.join(root, 'src', 'switch-record.js'));
    const ID = 'xnervwang.agent-tower';

    /* An extensions folder holding this copy, marked for deletion as an editor marks the folder it is uninstalling, and a
       switch record whose codex part is `state`. */
    const setUp = (name, { state = 'agent-tower', marked = true, otherEditor = false } = {}) => {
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
      if (state) fs.writeFileSync(path.join(agentTowerHome, record.FILE), JSON.stringify({ format: 1, parts: { codex: { state } } }));
      return { home, ext, agentTowerHome, env: { PATH: '', CODEX_HOME: path.join(base, 'codex') } };
    };
    /* Stand-ins for the plugin's files and for Codex: what Codex holds, and what removing it answers. */
    const stand = (versions, answer) => {
      const calls = [];
      const lines = [];
      return {
        calls, lines,
        opts: {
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
      eq([said, s.calls, s.lines], ['removed',
        [['installedVersions', u.env.CODEX_HOME], ['open', u.env.CODEX_HOME, u.agentTowerHome], ['uninstallPlugin']],
        [`removed the work plan plugin from ${u.env.CODEX_HOME}; its plans were copied to /backup/plans-x/codex`]],
      'the last copy removes the plugin from the CODEX_HOME it runs with, and says where the plans were copied');
    }

    {
      const u = setUp('uninstall-failed');
      const s = stand(['1.0.0'], new Error('config.toml still lists the agent-tower marketplace'));
      const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      eq([said, s.lines], ['failed', [`the work plan plugin was not removed from ${u.env.CODEX_HOME}: config.toml still lists the agent-tower marketplace`]],
        'a removal Codex refuses is said, not thrown');
    }

    const leftAlone = async (name, setup, versions = ['1.0.0']) => {
      const u = setUp(name, setup);
      const s = stand(versions, { kept: '' });
      const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      return [said, s.calls.some((c) => c[0] === 'open')];
    };
    eq(await leftAlone('uninstall-other-editor', { otherEditor: true }), ['other copies', false],
      'another editor\'s copy keeps the plugin, and Codex is not started');
    eq(await leftAlone('uninstall-update', { marked: false }), ['other copies', false],
      'a copy its editor has not marked for deletion, as after an update, keeps the plugin');
    eq(await leftAlone('uninstall-legacy', { state: 'legacy' }), ['legacy', false],
      'while the switch record leaves Codex\'s plugin to Codex Plus, nothing is removed');
    eq(await leftAlone('uninstall-no-record', { state: '' }), ['legacy', false],
      'and so with no switch record at all');
    eq(await leftAlone('uninstall-gone', {}, []), ['not installed', false],
      'a plugin Codex no longer holds is left alone without starting Codex');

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
      const said = await run({ extensionPath: u.ext, env, home: u.home, agentTowerHome: u.agentTowerHome, log: (l) => lines.push(l) });
      const backups = (() => { try { return fs.readdirSync(names.backupRoot(u.agentTowerHome)); } catch (_) { return []; } })();
      const copied = backups.length === 1 && fs.existsSync(path.join(names.backupRoot(u.agentTowerHome), backups[0], 'codex', path.basename(plan)));
      eq([installed, said, fs.existsSync(names.cacheDir(u.env.CODEX_HOME)), copied, /its plans were copied to /.test(lines.join('\n'))],
        [true, 'removed', false, true, true], 'with the codex on PATH, the hook removes the plugin the window installed and copies its plans first');
    }
  } finally {
    if (outer !== undefined) process.env.VSCODE_EXTENSIONS = outer;
  }
};
