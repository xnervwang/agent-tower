// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude engine's ctx.claudeSettings() (src/engines/claude/follow.js), read anew on each call:
 *
 *   detachedEndNotices   whether a conversation is told, in a turn of its own, when a command it left running
 *                        detached stops or a `claude --bg` session it started has news (src/engines/claude/notices.js)
 *
 * That starts a turn nobody asked for, so it is off in Restricted Mode. Otherwise the token mode decides
 * (src/shared/token-mode.js): outside Custom its table, and in Custom agentTower.chat.claude.detachedEndNotices, on until
 * it is turned off.
 *
 * onDidChangeSettings(vscode, fn) calls fn when that may have changed: the setting, the token mode, or the workspace
 * being trusted. The conversation host keeps the values of the window's latest configure, which the window sends again
 * then (src/agent-host/remote.js).
 */
const brand = require('../brand');
const tokenMode = require('../shared/token-mode');

const KEYS = Object.freeze({ detachedEndNotices: `${brand.prefix}.claude.detachedEndNotices` });

function claudeSettings(vscode) {
  const trusted = vscode.workspace.isTrusted !== false;
  return { detachedEndNotices: trusted && tokenMode.effective(vscode, KEYS.detachedEndNotices) !== false };
}

/* Whether a configuration change `e` may change what claudeSettings() gives. */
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
