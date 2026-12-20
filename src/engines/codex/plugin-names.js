// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The names the work plan plugin for Codex goes by, and where Codex keeps what belongs to it, as Agent Tower installs it.
 * Codex names a plugin's data directory, its load setting and the keys of the trust in its hooks after the plugin and
 * its marketplace, so every one of these follows from the two names.
 *
 *   $CODEX_HOME/config.toml                       [marketplaces.<marketplace>], [plugins."<plugin>@<marketplace>"],
 *                                                 [hooks.state."<plugin>@<marketplace>:hooks/hooks.json:..."]
 *   $CODEX_HOME/plugins/cache/<marketplace>/<plugin>/<version>/   Codex's copy of the plugin
 *   $CODEX_HOME/plugins/data/<plugin>-<marketplace>/              the plans, one <thread id>.json per conversation
 *   <home>/.agent-tower/marketplace/codex/                         the marketplace Agent Tower stages for Codex
 */
const os = require('os');
const path = require('path');

const MARKETPLACE = 'agent-tower';
const PLUGIN = 'agent-work-plan';
const PLUGIN_ID = `${PLUGIN}@${MARKETPLACE}`;
const DATA_DIR = `${PLUGIN}-${MARKETPLACE}`;
/* The plugin's resources skill as Codex names it, the name a [[skills.config]] entry turns it off by (skill-settings.js). */
const RESOURCES_SKILL = `${PLUGIN}:resources`;
/* A plugin id of the same plugin from another marketplace: <plugin>@<marketplace>, the marketplace not this one. Its
   hooks are the same as this plugin's, so the two must not both be loaded. */
const isOtherCopy = (id) => typeof id === 'string' && id.startsWith(`${PLUGIN}@`) && id.length > PLUGIN.length + 1 && id !== PLUGIN_ID;

const dataRoot = (home) => path.join(home, 'plugins', 'data');
const planDir = (home) => path.join(dataRoot(home), DATA_DIR);
const cacheDir = (home, marketplace = MARKETPLACE) => path.join(home, 'plugins', 'cache', marketplace, PLUGIN);
/* <home>/.agent-tower, unless `agentTowerHome` names another folder. */
const agentTowerDir = (agentTowerHome) => agentTowerHome || path.join(os.homedir(), '.agent-tower');
const stageDir = (agentTowerHome) => path.join(agentTowerDir(agentTowerHome), 'marketplace', 'codex');
/* Where the plans are copied before Agent Tower removes its own plugin from Codex. */
const backupRoot = (agentTowerHome) => path.join(agentTowerDir(agentTowerHome), 'backup');
/* The CODEX_HOME a codex program started with `env` uses: its CODEX_HOME, else ~/.codex. */
const codexHomeIn = (env = process.env, home = os.homedir()) => (env && env.CODEX_HOME) || path.join(home, '.codex');

module.exports = { MARKETPLACE, PLUGIN, PLUGIN_ID, DATA_DIR, RESOURCES_SKILL, isOtherCopy, dataRoot, planDir, cacheDir, agentTowerDir, stageDir,
  backupRoot, codexHomeIn };
