// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The uninstall hook's Claude Code half (src/uninstall.js runClaude): from the last copy on the machine, and only while
 * Claude Code lists agent-work-plan@agent-tower, it has Claude Code take the plugin out, its plans copied first; and a
 * stand-in claude program on PATH gets the two commands that do it.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  const outer = process.env.VSCODE_EXTENSIONS;
  delete process.env.VSCODE_EXTENSIONS;
  try {
    const { runClaude } = require(path.join(root, 'src', 'uninstall.js'));
    const plan = require(path.join(root, 'chat', 'src', 'claude-workplan'));
    const ID = 'xnervwang.agent-tower';
    const setUp = (name, { otherEditor = false, listed = true } = {}) => {
      const base = tmp(name);
      const home = path.join(base, 'home');
      const exts = path.join(home, '.vscode-server', 'extensions');
      const ext = path.join(exts, `${ID}-1.27.0`);
      fs.mkdirSync(ext, { recursive: true });
      fs.writeFileSync(path.join(ext, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '1.27.0' }));
      fs.writeFileSync(path.join(exts, '.obsolete'), JSON.stringify({ [`${ID}-1.27.0`]: true }));
      if (otherEditor) fs.mkdirSync(path.join(home, '.vscode-insiders', 'extensions', `${ID}-1.26.0`), { recursive: true });
      const config = path.join(base, 'claude-config');
      fs.mkdirSync(path.join(config, 'plugins'), { recursive: true });
      if (listed) fs.writeFileSync(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [plan.REF]: [{}] } }));
      return { home, ext, config, agentTowerHome: path.join(home, '.agent-tower'), env: { PATH: '', CLAUDE_CONFIG_DIR: config } };
    };
    const stand = (answer) => {
      const calls = [];
      const lines = [];
      return { calls, lines, opts: { log: (l) => lines.push(l), findProgram: () => '/bin/claude-stand-in',
        plan: { REF: plan.REF, listed: plan.listed, unregister: async (o) => { calls.push([o.claude, o.config, o.home]); if (answer instanceof Error) throw answer; return answer; } } } };
    };
    {
      const u = setUp('uninstall-claude-last');
      const s = stand({ ok: true, said: 'taken out', kept: '/backup/plans-x/claude' });
      const said = await runClaude({ extensionPath: u.ext, env: u.env, home: u.home, agentTowerHome: u.agentTowerHome, ...s.opts });
      eq([said, s.calls, s.lines], ['removed', [['/bin/claude-stand-in', u.config, u.agentTowerHome]],
        [`removed the work plan plugin from Claude Code in ${u.config}; its plans were copied to /backup/plans-x/claude`]],
      'the last copy has Claude Code take the plugin out of the configuration folder it runs with, and says where the plans went');
    }
    {
      const u = setUp('uninstall-claude-refused');
      const s = stand({ ok: false, said: 'no claude program was found', kept: '' });
      eq([await runClaude({ extensionPath: u.ext, env: u.env, home: u.home, ...s.opts }), s.lines],
        ['failed', ['the work plan plugin was not removed from Claude Code: no claude program was found']], 'a removal that does not happen is said, not thrown');
      const t = stand(new Error('boom'));
      eq(await runClaude({ extensionPath: u.ext, env: u.env, home: u.home, ...t.opts }), 'failed', 'nor is an error');
    }
    {
      const other = setUp('uninstall-claude-other', { otherEditor: true });
      const s = stand({ ok: true, said: '', kept: '' });
      eq([await runClaude({ extensionPath: other.ext, env: other.env, home: other.home, ...s.opts }), s.calls.length], ['other copies', 0],
        'another editor\'s copy keeps the plugin');
      const gone = setUp('uninstall-claude-gone', { listed: false });
      eq([await runClaude({ extensionPath: gone.ext, env: gone.env, home: gone.home, ...s.opts }), s.calls.length], ['not installed', 0],
        'a plugin Claude Code does not list is left alone');
    }
    if (process.platform === 'win32') note('the removal through a claude on PATH is checked where a shell script can stand in for claude');
    else {
      const u = setUp('uninstall-claude-through');
      const bin = path.join(u.home, 'bin');
      fs.mkdirSync(bin, { recursive: true });
      const log = path.join(u.home, 'claude-calls.txt');
      fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho "$@" >> ${JSON.stringify(log)}\nif [ "$2" = uninstall ]; then echo '{"plugins":{}}' > ${JSON.stringify(path.join(u.config, 'plugins', 'installed_plugins.json'))}; fi\n`, { mode: 0o755 });
      const plans = plan.planDir(u.config);
      fs.mkdirSync(plans, { recursive: true });
      fs.writeFileSync(path.join(plans, 'c1a0d000-1111-4222-8333-444455556666.json'), '{"nodes":[]}');
      const lines = [];
      const said = await runClaude({ extensionPath: u.ext, env: { ...u.env, PATH: bin }, home: u.home, agentTowerHome: u.agentTowerHome, log: (l) => lines.push(l) });
      const backups = (() => { try { return fs.readdirSync(path.join(u.agentTowerHome, 'backup')); } catch (_) { return []; } })();
      eq([said, fs.readFileSync(log, 'utf8').trim().split('\n'), backups.length === 1 && fs.existsSync(path.join(u.agentTowerHome, 'backup', backups[0], 'claude', 'c1a0d000-1111-4222-8333-444455556666.json'))],
        ['removed', [`plugin uninstall ${plan.REF}`, `plugin marketplace remove ${plan.MARKETPLACE}`], true],
        'with the claude on PATH, the plans are copied and the plugin and its marketplace are taken out of Claude Code');
    }
    {
      const home = tmp('uninstall-claude-load');
      const r = cp.spawnSync(process.execPath, ['-e', `const u = require(${JSON.stringify(path.join(root, 'src', 'uninstall.js'))}); u.runClaude({ extensionPath: '/nowhere' }).then((x) => console.log(x))`],
        { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home }, encoding: 'utf8' });
      eq([r.status, (r.stdout || '').trim()], [0, 'no manifest'], 'its own dependencies load in plain Node');
    }
  } finally {
    if (outer !== undefined) process.env.VSCODE_EXTENSIONS = outer;
  }
};
