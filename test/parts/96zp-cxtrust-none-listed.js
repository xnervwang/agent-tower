// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command that trusts the work plan hooks in Codex, when no hook is waiting for trust
 * (chat/src/host/codex-work-plan.js trustFlow): it says every hook is trusted when Codex lists some of the plugin's
 * hooks, that Codex loads no plugin when Codex's plugins feature is off, and that there is nothing to trust until Codex
 * loads the plugin when none of its hooks are listed. The engine's reading of features.plugins in config.toml
 * (src/engines/codex/plugin.js readConfig) is checked too.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const H = require(path.join(root, 'chat', 'src', 'host', 'codex-work-plan.js'));
  const plugin = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));

  const server = (config) => ({ request: async (m) => (m === 'config/read' ? { config } : {}) });
  eq([(await plugin.readConfig(server({ features: { plugins: false } }))).pluginsOff, (await plugin.readConfig(server({ features: { plugins: true } }))).pluginsOff,
    (await plugin.readConfig(server({}))).pluginsOff], [true, false, false],
  'the engine takes Codex\'s plugins feature as off only when config.toml sets features.plugins = false');

  const cases = [
    ['with Codex\'s plugins feature off', { pluginsOff: true }, { total: 0, review: [] }, H.PLUGINS_OFF],
    ['with none of the plugin\'s hooks listed', {}, { total: 0, review: [] }, H.NO_HOOKS],
    ['with the plugin\'s hooks listed and all of them trusted', {}, { total: 4, review: [] }, H.ALL_TRUSTED],
  ];
  for (const [when, status, hooks, want] of cases) {
    const { vscode, control } = fake.create();
    const home = tmp('cxtrust-home');
    const e = { pluginStatus: async () => ({ home, installed: { current: true }, load: 'loaded', others: [], ...status }), pluginHooks: async () => hooks };
    const plan = H.createCodexWorkPlan({ vscode, storage: tmp('cxtrust-storage'), open: async (fn) => fn(e), find: async () => null, home: tmp('cxtrust-tower'),
      env: { CODEX_HOME: home } });
    try {
      await vscode.commands.executeCommand(H.COMMANDS.trust);
      await wait(5);
      const said = control.state.said.map((m) => m.message.replace(/^\[[^\]]*\] /, ''));
      eq(said, [want], `${when}, the command says so`);
    } finally { plan.dispose(); }
  }
};
