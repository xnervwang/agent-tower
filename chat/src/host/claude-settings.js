// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's ctx.claudeSettings() (src/engines/claude/follow.js), read anew on each call:
 *
 *   detachedEndNotices   whether a conversation is told when a command it left running detached stops, or when a
 *                        `claude --bg` session it started ends or waits for an answer
 *
 * That notice starts a turn nobody asked for, so it is off in Restricted Mode. Otherwise the token mode decides
 * (src/shared/token-mode.js): outside Custom its table, and in Custom agentTower.chat.claude.detachedEndNotices, on
 * until it is turned off.
 *
 * onDidChangeSettings(vscode, fn) calls fn when it may have changed: the setting, the token mode, or the workspace being
 * trusted. The conversation host keeps the values of the window's latest configure, which the window sends again then
 * (src/agent-host/remote.js).
 */
const brand = require('../brand');
const tokenMode = require('../shared/token-mode');

const KEYS = Object.freeze({ detachedEndNotices: `${brand.prefix}.claude.detachedEndNotices` });

function runs(vscode, id) {
  const key = KEYS[id];
  if (tokenMode.switchOf(key)) return tokenMode.effective(vscode, key) !== false;
  const by = tokenMode.onIn(tokenMode.modeNow(vscode), id);
  if (by !== null) return by;
  try { return vscode.workspace.getConfiguration(brand.prefix).get(key.slice(brand.prefix.length + 1), true) !== false; } catch (_) { return true; }
}

function claudeSettings(vscode) {
  const trusted = vscode.workspace.isTrusted !== false;
  return { detachedEndNotices: trusted && runs(vscode, 'detachedEndNotices') };
}

function affects(e) {
  if (!e || typeof e.affectsConfiguration !== 'function') return false;
  return Object.values(KEYS).some((k) => e.affectsConfiguration(k)) || e.affectsConfiguration(tokenMode.SETTING);
}

function onDidChangeSettings(vscode, fn) {
  const subs = [vscode.workspace.onDidChangeConfiguration((e) => { if (affects(e)) fn(); })];
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => fn()));
  return { dispose: () => { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { claudeSettings, onDidChangeSettings, affects, KEYS };
