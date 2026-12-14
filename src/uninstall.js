// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * VS Code runs the package.json "vscode:uninstall" hook with plain Node when it deletes this extension's folder.
 * In remote development, deletion happens at the next start of the remote server. The hook has no VS Code API.
 *
 * Cleanup starts only when no editor on this machine holds a copy of Agent Tower (chat/src/shared/installed-copies.js).
 * For each agent, copy the work plan plugin's plans before removing the plugin. If the copy fails, leave that agent
 * untouched. The backup directory and removal function for each agent are:
 *   Codex        ~/.agent-tower/backup/plans-<time>/codex/    src/engines/codex/plugin.js uninstall
 *   Claude Code  ~/.agent-tower/backup/plans-<time>/claude/   chat/src/claude-workplan unregister
 *
 * If the plugin is absent from the agent's folder, skip that agent without starting its program. If no program
 * is available to remove the plugin, leave it in place. Each step is safe to run again.
 *
 * The hook cannot read VS Code settings. It uses the program a channel with no program specified would start:
 * codex or claude on PATH, or the program in that agent's VS Code extension. CODEX_HOME and CLAUDE_CONFIG_DIR
 * come from this process's environment.
 *
 *   run()   Resolves to { codex, claude }. Each value is 'removed', 'failed', or the reason the plugin was
 *           left alone: 'no manifest', 'other copies', or 'not installed'.
 */
const os = require('os');
const path = require('path');

async function run({ extensionPath = path.resolve(__dirname, '..'), env = process.env, home = os.homedir(), agentTowerHome,
  log = (line) => console.log(line), copies = require('../chat/src/shared/installed-copies'), plugin = require('./engines/codex/plugin'),
  names = require('./engines/codex/plugin-names'), opener = require('../chat/src/host/codex-work-plan').localOpener,
  claudePlan = require('../chat/src/claude-workplan'), findClaude = () => require('./engines/claude/launch').findProgram({ env, home }) } = {}) {
  let id = '';
  try {
    const m = require(path.join(extensionPath, 'package.json'));
    id = m && m.publisher && m.name ? `${m.publisher}.${m.name}` : '';
  } catch (_) { /* no manifest */ }
  if (!id) return { codex: 'no manifest', claude: 'no manifest' };
  if (!copies.plan(path.dirname(extensionPath), id, { home }).lastCopy) return { codex: 'other copies', claude: 'other copies' };

  const fromCodex = async () => {
    const codexHome = names.codexHomeIn(env, home);
    if (!plugin.installedVersions(codexHome).length) return 'not installed';
    try {
      const { kept } = await opener({ env, home: agentTowerHome })((engine) => engine.uninstallPlugin());
      log(`removed the work plan plugin from ${codexHome}${kept ? `; its plans were copied to ${kept}` : ''}`);
      return 'removed';
    } catch (e) {
      log(`the work plan plugin was not removed from ${codexHome}: ${(e && e.message) || e}`);
      return 'failed';
    }
  };
  const fromClaude = async () => {
    const config = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
    if (!claudePlan.listed(config, claudePlan.REF)) return 'not installed';
    try {
      let claude = '';
      try { claude = String(findClaude() || ''); } catch (_) { claude = ''; }
      const r = await claudePlan.unregister({ claude, env, config, home: agentTowerHome });
      if (!r.ok) { log(`the work plan plugin was not removed from ${config}: ${r.said}`); return 'failed'; }
      log(`removed the work plan plugin from ${config}${r.kept ? `; its plans were copied to ${r.kept}` : ''}`);
      return 'removed';
    } catch (e) {
      log(`the work plan plugin was not removed from ${config}: ${(e && e.message) || e}`);
      return 'failed';
    }
  };
  return { codex: await fromCodex(), claude: await fromClaude() };
}

if (require.main === module) run().catch((e) => console.log(`the uninstall hook stopped: ${(e && e.message) || e}`));

module.exports = { run };
