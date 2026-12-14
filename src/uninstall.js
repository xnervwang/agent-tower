// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The uninstall hook (package.json "vscode:uninstall"). VS Code runs it with plain Node when it deletes this
 * extension's folder, which in remote development is the next start of the remote server; there is no VS Code API here.
 *
 * Once no editor on this machine holds a copy of Agent Tower (chat/src/shared/installed-copies.js), it removes Agent
 * Tower's work plan plugin from Codex (src/engines/codex/plugin.js uninstall): the plugin's plans are copied to
 * ~/.agent-tower/backup/plans-<time>/codex/ first, and nothing is removed when they cannot be.
 *
 * A plugin already gone from Codex's folder is left alone without starting Codex, and so is one no codex program is
 * left to remove. The settings cannot be read here, so Codex is the one a channel naming no program starts (codex on
 * PATH, or the one in Codex's VS Code extension) with CODEX_HOME as this process has it. Each step is safe to run again.
 *
 * run() resolves to what it did: 'removed', 'failed', or why it left the plugin alone ('no manifest', 'other copies',
 * 'not installed').
 *
 * runClaude() does the same for Claude Code (chat/src/claude-workplan unregister()): from the last copy, and only while
 * Claude Code lists agent-work-plan@agent-tower, it copies the plans to ~/.agent-tower/backup/plans-<time>/claude/ and
 * has the claude program on PATH, or one Claude Code installed, take the plugin out, in the configuration folder
 * CLAUDE_CONFIG_DIR names or ~/.claude. It resolves the same way.
 */
const os = require('os');
const path = require('path');

async function run({ extensionPath = path.resolve(__dirname, '..'), env = process.env, home = os.homedir(), agentTowerHome,
  log = (line) => console.log(line), copies = require('../chat/src/shared/installed-copies'), plugin = require('./engines/codex/plugin'),
  names = require('./engines/codex/plugin-names'), opener = require('../chat/src/host/codex-work-plan').localOpener } = {}) {
  let id = '';
  try {
    const m = require(path.join(extensionPath, 'package.json'));
    id = m && m.publisher && m.name ? `${m.publisher}.${m.name}` : '';
  } catch (_) { /* no manifest */ }
  if (!id) return 'no manifest';
  if (!copies.plan(path.dirname(extensionPath), id, { home }).lastCopy) return 'other copies';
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
}

/* The copy being uninstalled is the last one on the machine (copies.plan), or '' when it cannot tell which it is. */
function lastCopy(extensionPath, copies, home) {
  let id = '';
  try {
    const m = require(path.join(extensionPath, 'package.json'));
    id = m && m.publisher && m.name ? `${m.publisher}.${m.name}` : '';
  } catch (_) { /* no manifest */ }
  if (!id) return 'no manifest';
  return copies.plan(path.dirname(extensionPath), id, { home }).lastCopy ? '' : 'other copies';
}

async function runClaude({ extensionPath = path.resolve(__dirname, '..'), env = process.env, home = os.homedir(), agentTowerHome,
  log = (line) => console.log(line), copies = require('../chat/src/shared/installed-copies'), plan = require('../chat/src/claude-workplan'),
  findProgram = require('./engines/claude/launch').findProgram } = {}) {
  const why = lastCopy(extensionPath, copies, home);
  if (why) return why;
  const config = env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
  if (!plan.listed(config, plan.REF)) return 'not installed';
  try {
    const r = await plan.unregister({ claude: findProgram({ env, home }), env, config, home: agentTowerHome || path.join(home, '.agent-tower') });
    if (!r.ok) { log(`the work plan plugin was not removed from Claude Code: ${r.said}`); return 'failed'; }
    log(`removed the work plan plugin from Claude Code in ${config}${r.kept ? `; its plans were copied to ${r.kept}` : ''}`);
    return 'removed';
  } catch (e) {
    log(`the work plan plugin was not removed from Claude Code: ${(e && e.message) || e}`);
    return 'failed';
  }
}

if (require.main === module) {
  run().catch((e) => console.log(`the uninstall hook stopped: ${(e && e.message) || e}`))
    .then(() => runClaude()).catch((e) => console.log(`the uninstall hook stopped: ${(e && e.message) || e}`));
}

module.exports = { run, runClaude };
