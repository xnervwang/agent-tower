// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Passes two settings to the Claude Code engine's setRemember method in src/engines/claude/index.js:
 *   agentTower.chat.rememberModelPerConversation
 *   agentTower.chat.rememberEffortPerConversation
 * Both default to true. Each keeps the model or effort picked on a chat page for that conversation.
 *
 * backend.engine('claude') returns null until the backend creates its engines. When the engines run in the
 * conversation host, setRemember is callable only after the host reports that the Claude Code engine offers it.
 * Until the engine accepts the settings, any session list change triggers a retry. This includes retries after
 * a failed call.
 *
 * Sends both values again when either setting changes or when a session list change names no single conversation.
 * The latter event occurs when the window reconnects to a conversation host, whose engine starts with both settings on.
 *
 * createClaudeRemember({ vscode, section, engine, onDidChangeSessions, log }) returns { tell(), dispose() }.
 *   vscode                    VS Code API for reading settings and watching for changes.
 *   section                   Settings section. Defaults to 'agentTower.chat'.
 *   engine()                  Returns the backend's Claude Code engine or null (backend.engine('claude')).
 *   onDidChangeSessions(fn)   Optional backend subscription. Returns { dispose }; fn(e) gets e.sessionId
 *                             when only one conversation changed.
 *   log                       Logging callback.
 *   tell()                    Sends the settings if the engine is present. Returns whether the engine was present.
 *   dispose()                 Stops listening for changes.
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
