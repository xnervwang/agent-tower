// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * agentTower.chat.rememberModelPerConversation and agentTower.chat.rememberEffortPerConversation, for the Claude Code
 * engine (src/engines/claude/index.js setRemember): whether a model and an effort picked in a chat page stay with the
 * conversation, each on by default.
 *
 * The engine is told once it is there: once the backend has made its engines and, with the conversation host, once the
 * host has said its engine takes setRemember. Until then each change of the session list tries again. It is told again
 * at each change of either setting, and each time the session list changes as a whole, as when the window connects to
 * a conversation host again, whose engine starts with both on.
 *
 * createClaudeRemember({ vscode, section, engine, onDidChangeSessions, log }) returns { tell(), dispose() }:
 *   section                   the settings section, 'agentTower.chat' by default
 *   engine()                  the backend's Claude Code engine, or null (backend.engine('claude'))
 *   onDidChangeSessions(fn)   optional, the backend's: { dispose }; fn(e) with e.sessionId when one conversation changed
 *   tell()                    tells the engine now when it is there, and returns whether it was
 */
const KEYS = Object.freeze({ model: 'rememberModelPerConversation', effort: 'rememberEffortPerConversation' });

function createClaudeRemember({ vscode, section = 'agentTower.chat', engine, onDidChangeSessions, log = () => {} } = {}) {
  let disposed = false;
  /* Whether the engine has taken the values; a call that fails leaves it false, so that the next change tries again. */
  let told = false;
  let asked = 0;
  const values = () => {
    const c = vscode.workspace.getConfiguration(section);
    return { model: c.get(KEYS.model, true) !== false, effort: c.get(KEYS.effort, true) !== false };
  };
  const tell = () => {
    if (disposed) return false;
    let e = null;
    try { e = typeof engine === 'function' ? engine() : null; } catch (_) { e = null; }
    if (!e || typeof e.setRemember !== 'function') return false;
    const n = ++asked;
    const v = values();
    told = true;
    Promise.resolve().then(() => e.setRemember(v)).catch((err) => {
      if (n === asked) told = false;
      log(`telling Claude Code whether picks stay with their conversation: ${(err && err.message) || err}`);
    });
    return true;
  };
  const subs = [];
  subs.push(vscode.workspace.onDidChangeConfiguration((ev) => {
    if (Object.values(KEYS).some((k) => ev.affectsConfiguration(`${section}.${k}`))) tell();
  }));
  if (typeof onDidChangeSessions === 'function') {
    try {
      const d = onDidChangeSessions((ev) => { if (!told || !(ev && ev.sessionId)) tell(); });
      if (d) subs.push(typeof d === 'function' ? { dispose: d } : d);
    } catch (_) { /* told at the settings' changes only */ }
  }
  tell();
  return {
    tell,
    dispose() {
      disposed = true;
      for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createClaudeRemember, KEYS };
