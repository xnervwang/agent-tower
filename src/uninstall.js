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
 * ~/.agent-tower/backup/plans-<time>/codex/ first, and nothing is removed when they cannot be. Only while the switch
 * record's codex part gives the plugin to Agent Tower: while it is legacy, the plugin in Codex is Codex Plus's.
 *
 * A plugin already gone from Codex's folder is left alone without starting Codex, and so is one no codex program is
 * left to remove. The settings cannot be read here, so Codex is the one a channel naming no program starts (codex on
 * PATH, or the one in Codex's VS Code extension) with CODEX_HOME as this process has it. Each step is safe to run again.
 *
 * run() resolves to what it did: 'removed', 'failed', or why it left the plugin alone ('no manifest', 'other copies',
 * 'legacy', 'not installed').
 */
const os = require('os');
const path = require('path');

async function run({ extensionPath = path.resolve(__dirname, '..'), env = process.env, home = os.homedir(), agentTowerHome,
  log = (line) => console.log(line), copies = require('../chat/src/shared/installed-copies'),
  switchRecord = require('./switch-record'), plugin = require('./engines/codex/plugin'),
  names = require('./engines/codex/plugin-names'), opener = require('../chat/src/host/codex-work-plan').localOpener } = {}) {
  let id = '';
  try {
    const m = require(path.join(extensionPath, 'package.json'));
    id = m && m.publisher && m.name ? `${m.publisher}.${m.name}` : '';
  } catch (_) { /* no manifest */ }
  if (!id) return 'no manifest';
  if (!copies.plan(path.dirname(extensionPath), id, { home }).lastCopy) return 'other copies';
  if (switchRecord.isLegacy('codex', { home: agentTowerHome })) return 'legacy';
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

if (require.main === module) run().catch((e) => console.log(`the uninstall hook stopped: ${(e && e.message) || e}`));

module.exports = { run };
