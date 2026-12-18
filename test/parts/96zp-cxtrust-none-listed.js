// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the command that trusts the work plan hooks in Codex says when no hook waits for trust
 * (chat/src/host/codex-work-plan.js trustFlow): that every hook is trusted only where Codex lists some of the plugin's;
 * with Codex's plugins feature off, that Codex loads no plugin; with none of the plugin's hooks listed, that there is
 * nothing to trust until Codex loads the plugin. And how the engine reads features.plugins in config.toml
 * (src/engines/codex/plugin.js readConfig).
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const H = require(path.join(root, 'chat', 'src', 'host', 'codex-work-plan.js'));
  const plugin = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));

  const server = (config) => ({ request: async (m) => (m === 'config/read' ? { config } : {}) });
  eq([(await plugin.readConfig(server({ features: { plugins: false } }))).pluginsOff, (await plugin.readConfig(server({ features: { plugins: true } }))).pluginsOff,
    (await plugin.readConfig(server({}))).pluginsOff], [true, false, false],
  'the engine reads Codex\'s plugins feature as off only where config.toml sets features.plugins to false');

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
