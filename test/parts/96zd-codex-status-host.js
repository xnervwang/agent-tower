// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Show Status's line for the work plan plugin when the engine runs where the plugin's own tree is not beside it, as in
 * the conversation host's copy of the engine: whether Codex's copy is the one Agent Tower ships is then judged against
 * the copy Agent Tower staged for Codex to install from, which config.toml names as the marketplace's source.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  await section('the plugin\'s line without the plugin tree beside the engine', async () => {
    const plugin = require(path.join(dir, 'plugin.js'));
    const status = require(path.join(dir, 'status.js'));
    const home = tmp('codex-status-host-home');
    const stage = tmp('codex-status-host-stage');
    /* Where the conversation host's copy of the engine would look for the plugin's tree, and finds nothing. */
    const missing = path.join(tmp('codex-status-host-copy'), 'chat', 'codex-plugin');
    const want = plugin.pluginVersion();
    const staged = path.join(stage, 'agent-work-plan');
    fs.mkdirSync(path.join(staged, '.codex-plugin'), { recursive: true });
    fs.writeFileSync(path.join(staged, '.codex-plugin', 'plugin.json'), JSON.stringify({ name: 'agent-work-plan', version: want }));
    const fit = plugin.fitOf(null, { platform: 'win32' });
    fs.writeFileSync(path.join(staged, plugin.DIGEST_FILE), `digest of the staged tree\n${fit}\n`);
    const copy = path.join(home, 'plugins', 'cache', 'agent-tower', 'agent-work-plan', want);
    fs.mkdirSync(path.join(copy, '.codex-plugin'), { recursive: true });
    fs.writeFileSync(path.join(copy, plugin.DIGEST_FILE), `digest of the staged tree\n${fit}\n`);
    const config = (more) => fs.writeFileSync(path.join(home, 'config.toml'),
      `${more}[plugins."agent-work-plan@agent-tower"]\nenabled = true\n`);
    config(`[marketplaces.agent-tower]\nsource_type = "local"\nsource = ${JSON.stringify(stage)}\n\n`);
    eq(status.pluginLine(home, { source: missing }),
      `Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want}); the same as the copy Agent Tower ships (${want})`,
      'Codex\'s copy with the digest of the copy Agent Tower staged for it is the one Agent Tower ships, whose version the line names');
    const OTHER = { launcher: ['py', '-3'], executable: 'C:/Python/python.exe', version: '3.12' };
    const withOther = status.pluginLine(home, { source: missing, python: OTHER, platform: 'win32' });
    /* As an earlier build fitted its copy, to a Python. */
    fs.writeFileSync(path.join(copy, plugin.DIGEST_FILE), 'digest of the staged tree\npy -3 -> C:/Python/python.exe\n');
    eq([status.pluginLine(home, { source: missing, python: plugin.SHIPPED_PYTHON, platform: 'win32' }), withOther],
      [`Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want}); NOT the copy Agent Tower ships (hooks that start another program than this build's launcher, reinstall to update it: Agent Tower ships ${want})`,
        `Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want}); the same as the copy Agent Tower ships (${want})`],
      'with a Python found or not, a copy fitted to the launcher is the one Agent Tower ships, and one an earlier build fitted to a Python is not');
    fs.writeFileSync(path.join(copy, plugin.DIGEST_FILE), `another digest\n${fit}\n`);
    eq(status.pluginLine(home, { source: missing }),
      `Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want}); NOT the copy Agent Tower ships (files differ: Agent Tower ships ${want})`,
      'and one with another digest is not, saying why');
    config('');
    eq(status.pluginLine(home, { source: missing }), `Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want})`,
      'with no marketplace in config.toml to compare with, the line says only what Codex loads');
    eq(status.pluginLine(home).startsWith(`Codex work plan plugin in ${home}: loaded (agent-work-plan@agent-tower ${want}); NOT the copy Agent Tower ships`), true,
      'where the plugin\'s tree is beside the engine, the copy is judged against that tree, as before');
  });
};
