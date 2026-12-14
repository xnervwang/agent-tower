// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
'use strict';
/*
 * Whether Agent Tower may take work over from the Plus extensions on this machine: move the switch record's parts,
 * register its own work plan plugin with Claude Code and stop Claude Code Plus's from loading, and move the
 * supervisors' table. It does so only while the setting agentTower.takeOverFromPlusExtensions is on; while it is off,
 * Agent Tower reads the switch record but writes none of these. The one exception is a machine with nothing of
 * Claude Code Plus's work plan on it: registering Agent Tower's own plugin there takes nothing over, so
 * chat/src/host/claude-work-plan.js does it with the setting off.
 */
const SECTION = 'agentTower';
const NAME = 'takeOverFromPlusExtensions';
const SETTING = `${SECTION}.${NAME}`;

function allowed(vscode) {
  try { return vscode.workspace.getConfiguration(SECTION).get(NAME, false) === true; } catch (_) { return false; }
}
const affects = (e) => !!e && typeof e.affectsConfiguration === 'function' && e.affectsConfiguration(SETTING);

module.exports = { SETTING, allowed, affects };
