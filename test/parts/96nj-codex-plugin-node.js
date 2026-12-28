// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The registration src/engines/codex/plugin.js gives the work plan plugin for Codex starts Node, and only Node: every
 * hook command and the MCP server of a staged copy start the Node launcher with a .js of the plugin, none names a .py or
 * run-python.sh, on Linux and macOS and on Windows. And every script the plugin's hooks.json and .mcp.json name, and
 * every script run-event runs for an event (its TABLE), has its Node form beside it in
 * chat/codex-plugin/agent-work-plan/hooks/, so that staging the plugin as it ships can succeed and each hook finds the
 * scripts it runs.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const plugin = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js'));
  const shipped = path.join(root, 'chat', 'codex-plugin');
  const hooksOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'agent-work-plan', 'hooks', 'hooks.json'), 'utf8')).hooks || {};
  const mcpOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'agent-work-plan', '.mcp.json'), 'utf8')).mcpServers || {};
  const commands = (dir) => Object.values(hooksOf(dir)).flatMap((groups) => groups.flatMap((g) => (g.hooks || []).map((h) => h.command)));

  /* The scripts the plugin registers, by name: what each hook command and each MCP server starts. */
  const scripts = [...new Set([
    ...commands(shipped).map((c) => (/\/hooks\/([A-Za-z0-9_.-]+)\.py"/.exec(c) || [])[1] || `(a command of another form: ${c})`),
    ...Object.values(mcpOf(shipped)).map((s) => (/^\.\/hooks\/([A-Za-z0-9_.-]+)\.py$/.exec(String((s.args || [])[0])) || [])[1] || `(a server of another form: ${JSON.stringify(s)})`),
  ])].sort();
  const hooksDir = path.join(shipped, 'agent-work-plan', 'hooks');
  eq(scripts.filter((n) => !fs.existsSync(path.join(hooksDir, `${n}.js`))), [],
    `every script the plugin registers has its Node form beside it (${scripts.length} scripts: ${scripts.join(', ')})`);
  const table = [...new Set([...fs.readFileSync(path.join(hooksDir, 'run-event.js'), 'utf8').matchAll(/\['([A-Za-z0-9_.-]+)\.js', \d+\]/g)].map((m) => m[1]))].sort();
  eq([table.length > 0, table.filter((n) => !fs.existsSync(path.join(hooksDir, `${n}.js`)))], [true, []],
    `every script run-event runs has its Node form beside it (${table.length} scripts: ${table.join(', ')})`);

  /* The plugin's own hooks.json and .mcp.json, in a copy of it where every registered script has a Node form. */
  const tree = path.join(tmp('codex-node-tree'), 'codex-plugin');
  fs.cpSync(shipped, tree, { recursive: true, filter: (p) => !p.includes(`${path.sep}__pycache__`) });
  for (const n of scripts) if (/^[A-Za-z0-9_.-]+$/.test(n)) fs.writeFileSync(path.join(tree, 'agent-work-plan', 'hooks', `${n}.js`), '\n');
  const aph = path.join(tmp('codex-node-home'), 'u s', '.agent-tower');
  const NAMES_PY = /\.py(?![A-Za-z0-9_])|run-python\.sh/;
  for (const platform of ['linux', 'darwin', 'win32']) {
    const stage = path.join(tmp(`codex-node-stage-${platform}`), 'codex');
    plugin.stageMarketplace(stage, { source: tree, platform, agentTowerHome: aph });
    const launcher = plugin.launcherFor({ agentTowerHome: aph, platform });
    const word = plugin.programWord(launcher, platform);
    const got = commands(stage);
    const servers = Object.values(mcpOf(stage));
    eq([got.length, got.filter((c) => NAMES_PY.test(c)), servers.filter((s) => NAMES_PY.test(s.command) || (s.args || []).some((a) => NAMES_PY.test(a)))],
      [commands(shipped).length, [], []], `on ${platform} no hook command and no MCP server of the staged copy names a .py or run-python.sh`);
    eq([got.filter((c) => !c.startsWith(`${word} "\${PLUGIN_ROOT}/hooks/`) || !/\.js"/.test(c)), servers.filter((s) => s.command !== launcher || !/^\.\/hooks\/[A-Za-z0-9_.-]+\.js$/.test((s.args || [])[0]))],
      [[], []], `on ${platform} each hook starts the launcher with a .js of the plugin, and the MCP server is the launcher with its .js`);
  }
};
