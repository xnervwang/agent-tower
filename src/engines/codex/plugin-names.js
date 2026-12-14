// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The names the work plan plugin for Codex goes by, and where Codex keeps what belongs to it, as Agent Tower installs it
 * and as Codex Plus left it. Codex names a plugin's data directory, its load setting and the keys of the trust in its
 * hooks after the plugin and its marketplace, so every one of these follows from the two names.
 *
 *   $CODEX_HOME/config.toml                       [marketplaces.<marketplace>], [plugins."<plugin>@<marketplace>"],
 *                                                 [hooks.state."<plugin>@<marketplace>:hooks/hooks.json:..."]
 *   $CODEX_HOME/plugins/cache/<marketplace>/<plugin>/<version>/   Codex's copy of the plugin
 *   $CODEX_HOME/plugins/data/<plugin>-<marketplace>/              the plans, one <thread id>.json per conversation
 *   <home>/.agent-tower/marketplace/codex/                         the marketplace Agent Tower stages for Codex
 */
const os = require('os');
const path = require('path');
const switchRecord = require('../../switch-record');

const MARKETPLACE = 'agent-tower';
const PLUGIN = 'agent-work-plan';
const PLUGIN_ID = `${PLUGIN}@${MARKETPLACE}`;
const DATA_DIR = `${PLUGIN}-${MARKETPLACE}`;
/* The switch record's part for Codex (src/switch-record.js). */
const PART = 'codex';

/*
 * Codex Plus's plugin, under its name and under the one it had as Codex Extras. Codex Plus moved the second into the
 * first itself, so a machine normally has only the first; both are taken over. `backup` matches the folders Codex Plus's
 * uninstall copied the plans into, <CODEX_HOME>/agent-work-plan-plans-<timestamp>/ (its src/plugin-install.js
 * savePlans), which hold only the plans.
 */
const LEGACY = Object.freeze([
  { marketplace: 'codex-plus', id: `${PLUGIN}@codex-plus`, dataDir: `${PLUGIN}-codex-plus` },
  { marketplace: 'codex-extras', id: `${PLUGIN}@codex-extras`, dataDir: `${PLUGIN}-codex-extras` },
].map((l) => Object.freeze(l)));
const LEGACY_BACKUP = /^agent-work-plan-plans-/;

const dataRoot = (home) => path.join(home, 'plugins', 'data');
const planDir = (home) => path.join(dataRoot(home), DATA_DIR);
const cacheDir = (home, marketplace = MARKETPLACE) => path.join(home, 'plugins', 'cache', marketplace, PLUGIN);
/* <home>/.agent-tower, the switch record's folder, unless `agentTowerHome` names another. */
const agentTowerDir = (agentTowerHome) => switchRecord.homeDir(agentTowerHome);
const stageDir = (agentTowerHome) => path.join(agentTowerDir(agentTowerHome), 'marketplace', 'codex');
/* Where the conversation host copies Codex Plus's plans while Codex Plus still keeps them, so that they survive its
   uninstall, which may delete its data directory (CORE-DESIGN, "how old data moves"). */
const precopyDir = (agentTowerHome) => path.join(agentTowerDir(agentTowerHome), 'migrate', PART, 'precopy');
/* Where the plans are copied before Agent Tower removes its own plugin from Codex. */
const backupRoot = (agentTowerHome) => path.join(agentTowerDir(agentTowerHome), 'backup');
/* The CODEX_HOME a codex program started with `env` uses: its CODEX_HOME, else ~/.codex. */
const codexHomeIn = (env = process.env, home = os.homedir()) => (env && env.CODEX_HOME) || path.join(home, '.codex');

module.exports = { MARKETPLACE, PLUGIN, PLUGIN_ID, DATA_DIR, PART, LEGACY, LEGACY_BACKUP, dataRoot, planDir, cacheDir,
  agentTowerDir, stageDir, precopyDir, backupRoot, codexHomeIn };
