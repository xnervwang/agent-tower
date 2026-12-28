// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The uninstall hook's last step (src/uninstall.js run): the last copy on the machine removes the entry that starts the
 * conversation host with no window, the crontab lines and the launcher, leaving every other line of the table; it can
 * run again; another copy keeps it; a removal that fails is logged with its reason, not thrown. The table is the file
 * stand-in (src/agent-host/autostart.js TABLE_FILE); nothing here runs the real crontab program.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { run } = require(path.join(root, 'src', 'uninstall.js'));
  const run_ = run;
  const A = require(path.join(root, 'src', 'agent-host', 'autostart.js'));
  const L = require(path.join(root, 'src', 'agent-host', 'launcher.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const ID = 'xnervwang.agent-tower';

  /* An extensions folder holding this copy, marked for deletion as an editor marks the folder it is uninstalling;
     stand-ins for the two agents, which hold no plugin. */
  const setUp = (name, { otherEditor = false } = {}) => {
    const base = tmp(name);
    const home = path.join(base, 'home');
    const exts = path.join(home, '.vscode-server', 'extensions');
    const ext = path.join(exts, `${ID}-2.0.0`);
    fs.mkdirSync(ext, { recursive: true });
    fs.writeFileSync(path.join(ext, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '2.0.0' }));
    fs.writeFileSync(path.join(exts, '.obsolete'), JSON.stringify({ [`${ID}-2.0.0`]: true }));
    if (otherEditor) fs.mkdirSync(path.join(home, '.vscode-insiders', 'extensions', `${ID}-1.9.0`), { recursive: true });
    const agentTowerHome = path.join(home, '.agent-tower');
    fs.mkdirSync(agentTowerHome, { recursive: true });
    const table = path.join(base, 'crontab.txt');
    const lines = [];
    return {
      home, ext, agentTowerHome, table, lines, d: dirsOf.dirs(agentTowerHome),
      env: { PATH: '', CODEX_HOME: path.join(base, 'codex'), [A.TABLE_FILE]: table },
      opts: { log: (l) => lines.push(l), plugin: { installedVersions: () => [] }, findClaude: () => '', claudePlan: { removeSync: () => ({ outcome: 'not registered', said: '' }) } },
    };
  };

  {
    const u = setUp('uninstall-autostart');
    const user = 'MAILTO=someone@example.com\n0 3 * * * /usr/bin/backup\n';
    fs.writeFileSync(u.table, user);
    const on = await A.reconcile({ wanted: true, d: u.d, env: u.env });
    const had = [on.state, fs.existsSync(L.pathOf(u.d))];
    const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...u.opts });
    eq([had, said.autostart, fs.readFileSync(u.table, 'utf8'), fs.existsSync(L.pathOf(u.d)), u.lines],
      [['installed', true], 'removed', user, false, [`removed the entry that starts the conversation host with no window, and its launcher, from ${u.agentTowerHome}`]],
      'the last copy removes the entry\'s lines, leaving the user\'s, and the launcher, and says so');
    const again = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...u.opts });
    eq([again.autostart, u.lines.length, fs.readFileSync(u.table, 'utf8')], ['not installed', 1, user], 'run again it finds nothing to remove and says nothing');
  }

  {
    const u = setUp('uninstall-autostart-other-copy', { otherEditor: true });
    await A.reconcile({ wanted: true, d: u.d, env: u.env });
    const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...u.opts });
    eq([said.autostart, A.idOf(u.d) && fs.readFileSync(u.table, 'utf8').includes(`# agent-tower autostart ${A.idOf(u.d)}`), fs.existsSync(L.pathOf(u.d))], ['other copies', true, true],
      'another editor\'s copy keeps the entry and the launcher');
  }

  {
    const u = setUp('uninstall-autostart-newer');
    await A.reconcile({ wanted: true, d: u.d, env: u.env });
    fs.writeFileSync(L.pathOf(u.d), '#!/bin/sh\n# agent-tower launcher format=99\n');
    const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...u.opts });
    eq([said.autostart, fs.existsSync(u.table), fs.existsSync(L.pathOf(u.d))], ['removed', false, false], 'the hook removes an entry a later build made, too');
  }

  {
    const u = setUp('uninstall-autostart-fails');
    const seen = [];
    const said = await run({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...u.opts,
      autostart: async (o) => { seen.push([o.wanted, o.force, o.d.base, o.env === u.env]); return { state: 'failed', reason: 'denied: You (someone) are not allowed to use this program (crontab)', changed: false }; } });
    eq([said.autostart, seen, u.lines], ['failed', [[false, true, u.agentTowerHome, true]],
      ['the entry that starts the conversation host with no window was not removed: denied: You (someone) are not allowed to use this program (crontab)']],
    'a removal the crontab refuses is logged with its reason, the entry being asked to go, forced, for the folder of the host\'s files and with the hook\'s environment');
    const thrown = setUp('uninstall-autostart-throws');
    const broke = await run({ extensionPath: thrown.ext, env: thrown.env, home: thrown.home, agentTowerHome: thrown.agentTowerHome, ...thrown.opts, autostart: async () => { throw new Error('it broke'); } });
    eq([broke.autostart, thrown.lines], ['failed', ['the entry that starts the conversation host with no window was not removed: it broke']], 'one that throws is logged as failed, not thrown');

    const moved = setUp('uninstall-autostart-host-home');
    const elsewhere = path.join(path.dirname(moved.home), 'host-home');
    let base = '';
    await run({ extensionPath: moved.ext, env: { ...moved.env, AGENT_TOWER_HOST_HOME: elsewhere }, home: moved.home, ...moved.opts,
      autostart: async (o) => { base = o.d.base; return { state: 'absent', reason: null, changed: false }; } });
    let plain = '';
    await run({ extensionPath: moved.ext, env: moved.env, home: moved.home, ...moved.opts, autostart: async (o) => { plain = o.d.base; return { state: 'absent', reason: null, changed: false }; } });
    eq([base, plain], [elsewhere, path.join(moved.home, '.agent-tower')], 'the folder is AGENT_TOWER_HOST_HOME when that is set, else ~/.agent-tower of the home the hook runs with');
  }

  {
    /* On macOS and Windows the same step removes the LaunchAgent or the scheduled task; launchctl, schtasks, whoami and
       Windows PowerShell are stand-ins that keep what is loaded or made. */
    const C = require(path.join(root, 'src', 'agent-host', 'crontab.js'));
    for (const [platform, what] of [['darwin', 'LaunchAgent'], ['win32', 'scheduled task']]) {
      const u = setUp(`uninstall-autostart-${platform}`);
      const env = { PATH: '', CODEX_HOME: u.env.CODEX_HOME, HOME: u.home, USERPROFILE: u.home, SystemRoot: 'C:\\Windows', [C.TEST_MACHINE]: '1' };
      const held = new Set();
      const run = async (command, args) => {
        const exe = path.win32.basename(command);
        if (exe === 'whoami.exe') return { code: 0, stdout: '"d\\someone","S-1-5-21-9-1001"\r\n', stderr: '' };
        if (exe === 'powershell.exe') return { code: 0, stdout: 'ok\r\n', stderr: '' };
        if (exe === 'schtasks.exe') {
          if (args[0] === '/query') return held.has(args[2]) ? { code: 0, stdout: `agent-tower autostart ${A.idOf(u.d)} spec=${require(path.join(root, 'src', 'agent-host', 'schtasks.js')).specIn(fs.readFileSync(u.xml).subarray(2).toString('utf16le'), A.idOf(u.d))}`, stderr: '' } : { code: 1, stdout: '', stderr: 'ERROR\r\n' };
          if (args[0] === '/create') { held.add(args[2]); fs.copyFileSync(args[4], u.xml); return { code: 0, stdout: '', stderr: '' }; }
          if (args[0] === '/delete') { held.delete(args[2]); return { code: 0, stdout: '', stderr: '' }; }
        }
        if (args[0] === 'print') return { code: args[1].split('/').length === 2 || held.has(args[1].split('/').pop()) ? 0 : 113, stdout: '', stderr: '' };
        if (args[0] === 'print-disabled') return { code: 0, stdout: '', stderr: '' };
        if (args[0] === 'bootstrap') { held.add(/<string>(io\.github[^<]+)<\/string>/.exec(fs.readFileSync(args[2], 'utf8'))[1]); return { code: 0, stdout: '', stderr: '' }; }
        if (args[0] === 'bootout') { held.delete(args[1].split('/').pop()); return { code: 0, stdout: '', stderr: '' }; }
        return { code: 1, stdout: '', stderr: '' };
      };
      u.xml = path.join(path.dirname(u.home), 'task.xml');
      const backend = (o) => A.backendFor({ d: o.d, env: o.env, platform, run, home: u.home, uid: 501 });
      const on = await A.reconcile({ wanted: true, d: u.d, env, platform, node: null, backend: backend({ d: u.d, env }) });
      const had = [on.state, held.size, fs.existsSync(L.pathOf(u.d, platform))];
      const said = await run_({ extensionPath: u.ext, env, home: u.home, agentTowerHome: u.agentTowerHome, ...u.opts,
        autostart: (o) => A.reconcile({ ...o, platform, backend: backend(o) }) });
      eq([had, said.autostart, held.size, fs.existsSync(L.pathOf(u.d, platform)), u.lines.slice(-1)],
        [['installed', 1, true], 'removed', 0, false, [`removed the entry that starts the conversation host with no window, and its launcher, from ${u.agentTowerHome}`]],
        `on ${platform === 'darwin' ? 'macOS' : 'Windows'} the last copy removes the ${what} and the launcher, forced, as on Linux`);
    }
  }
};
