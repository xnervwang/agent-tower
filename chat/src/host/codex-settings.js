// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's ctx.codexSettings() (src/engines/codex/index.js), read anew on each call:
 *
 *   contextWindow, skillsListBudget, disabledSkills   agentTower.chat.codex.*, as they are
 *   wakeUps              whether the wake-ups conversations set are sent (src/engines/codex/wakeup.js)
 *   detachedEndNotices   whether a conversation is told when a command it left running detached stops
 *                        (src/engines/codex/background.js)
 *
 * Both of those start a turn nobody asked for, so they are off in Restricted Mode. Otherwise the token mode decides
 * (src/shared/token-mode.js): outside Custom its table, and in Custom agentTower.chat.codex.wakeUps and
 * agentTower.chat.codex.detachedEndNotices, each on until it is turned off.
 */
const brand = require('../brand');
const tokenMode = require('../shared/token-mode');

const KEYS = Object.freeze({
  wakeUps: `${brand.prefix}.codex.wakeUps`,
  detachedEndNotices: `${brand.prefix}.codex.detachedEndNotices`,
});

/* Whether feature `id` of the token mode runs now for these pages' Codex conversations. */
function runs(vscode, id) {
  const key = KEYS[id];
  if (tokenMode.switchOf(key)) return tokenMode.effective(vscode, key) !== false;
  const by = tokenMode.onIn(tokenMode.modeNow(vscode), id);
  if (by !== null) return by;
  try { return vscode.workspace.getConfiguration(brand.prefix).get(key.slice(brand.prefix.length + 1), true) !== false; } catch (_) { return true; }
}

function codexSettings(vscode) {
  const c = vscode.workspace.getConfiguration(brand.prefix);
  const trusted = vscode.workspace.isTrusted !== false;
  return {
    contextWindow: c.get('codex.contextWindow'),
    skillsListBudget: c.get('codex.skillsListBudget'),
    disabledSkills: c.get('codex.disabledSkills'),
    wakeUps: trusted && runs(vscode, 'wakeUps'),
    detachedEndNotices: trusted && runs(vscode, 'detachedEndNotices'),
  };
}

module.exports = { codexSettings, KEYS };
