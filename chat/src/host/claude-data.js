// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the work plan plugin keeps Claude Code's plans, and where the supervisors' table is. The plugin's data folder is
 * NAME in <config>/plugins/data; the work plan plugin defines it in opencode-plugin/agent-work-plan/hooks/claude_data.js,
 * a copy of the file from Agent Tower, and the name is read from that copy, so it is written only there. `names()`
 * caches it after the first read that finds it, because the file is in the extension's own folder and does not change
 * while the extension runs. The work plan plugin's index.js runs inside OpenCode as a single file and so names the
 * folders with code of its own.
 *
 * The supervisors' table is in supervisors/ of Agent Tower's shared folder (supervisors() below, claude_data.supervisors()
 * in the plugin). AGENT_TOWER_SUPERVISORS names the folder outright, for tests.
 */
const os = require('os');
const path = require('path');
const fs = require('fs');

const RULE = path.join(__dirname, '..', '..', 'opencode-plugin', 'agent-work-plan', 'hooks', 'claude_data.js');

/** { name } from the text of claude_data.js, or null when it is missing. */
function namesIn(text) {
  const m = /^const NAME = '([^'/\\]+)';\r?$/m.exec(String(text || ''));
  return m ? { name: m[1] } : null;
}

let kept = null;
/** The names in the shipped claude_data.js, or null when it cannot be read. */
function names() {
  if (kept) return kept;
  let text;
  try { text = fs.readFileSync(RULE, 'utf8'); } catch (_) { return null; }
  kept = namesIn(text);
  return kept;
}

/** Claude Code's configuration folder: CLAUDE_CONFIG_DIR, else ~/.claude. */
const configDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

/** The plugin's data folder in `parent` (plugins/data in Claude Code's configuration folder); null without the name. */
function folderIn(parent, given = names()) {
  return given ? path.join(parent, given.name) : null;
}

/** folderIn() for <config>/plugins/data, <config> being configDir(env). */
const folder = (env = process.env) => folderIn(path.join(configDir(env), 'plugins', 'data'));

const SUPERVISORS_ENV = 'AGENT_TOWER_SUPERVISORS';
/** The folder of the supervisors' table: supervisors/ in Agent Tower's shared folder, or the one the environment names. */
function supervisors(env = process.env) {
  const given = env[SUPERVISORS_ENV] || '';
  if (given && path.isAbsolute(given)) return given;
  return path.join(env.AGENT_WORK_PLAN_HOME || path.join(os.homedir(), '.agent-work-plan'), 'supervisors');
}

module.exports = { RULE, namesIn, names, configDir, folderIn, folder, supervisors, SUPERVISORS_ENV };
