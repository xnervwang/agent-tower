// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice a chat page of an OpenCode or Antigravity conversation shows on top of its message box while that agent's
 * program waits for the turns running to end before it starts again with settings that changed (restartState() of
 * chat/src/opencode and chat/src/antigravity/handle.js): what it says, its Restart now button, and when the pages are
 * told again. In the conversation host the state comes with the meta the host sends each window
 * (src/agent-host/remote.js engineView), so a page opened, a window reloaded or a connection made again shows it while
 * the wait lasts, and no page shows it once the program has started again or the settings went back.
 *
 * createEngineRestart({ engine(id), onChange(engineId), log }):
 *   stateOf(engineId)   { pending, text, action } for a page of that engine's conversation; pending false for an
 *                       engine with no such wait (Claude Code's and Codex's start each conversation's program again on
 *                       their own), and for one the window cannot reach yet
 *   now(engineId)       the engine's restartNow(), which stops the turns running and starts the program again:
 *                       Promise of whether it did
 *   dispose()
 * onChange(engineId) is called when the state of that engine changed, for the pages to be told (chat-panel.js
 * postEngineRestart()).
 */
const brand = require('../brand');
const engineRegistry = require('../../../src/engines/registry');

const ACTION = 'Restart now';
/* For each engine: what the program it restarts is called, what it waits for and what changed. The work it waits for
   is that of every conversation the program runs, the other windows' too while it runs in the conversation host, so
   the words say that Restart now stops it beyond this tab. */
const WAITS = Object.freeze({
  opencode: Object.freeze({ program: 'OpenCode', work: 'a turn, a background command or a subagent', stops: 'that work', changed: 'the settings or environment that changed' }),
  antigravity: Object.freeze({ program: 'agy', work: 'a turn', stops: 'those turns', changed: 'the channels that changed' }),
});
/* The notice for engine `id`: the program restarts once no conversation of that engine runs what it waits for. */
const textOf = (id) => {
  const label = engineRegistry.labelOf(id) || id;
  const w = WAITS[id] || { program: label, work: 'a turn', stops: 'those turns', changed: 'the settings that changed' };
  return `${brand.displayName} restarts ${w.program} once no ${label} conversation is running ${w.work}, so that ${w.program} uses ${w.changed}. `
    + `${ACTION} stops ${w.stops} in every ${label} conversation, not only this one.`;
};

function createEngineRestart({ engine, onChange = () => {}, log = () => {} } = {}) {
  const heard = new WeakSet();
  const subs = [];
  let disposed = false;
  const engineOf = (id) => { try { return typeof engine === 'function' ? engine(id) || null : null; } catch (_) { return null; } };
  /* Listens to the engine object `e` of `id` once: the router may give another one after a reconnection. */
  function follow(id, e) {
    if (!e || heard.has(e) || typeof e.onDidChangeRestart !== 'function') return;
    heard.add(e);
    try {
      const d = e.onDidChangeRestart(() => { if (!disposed) onChange(id); });
      if (d && typeof d.dispose === 'function') subs.push(d);
    } catch (err) { log(`following ${engineRegistry.labelOf(id) || id}'s restart: ${(err && err.message) || err}`); }
  }
  return {
    stateOf(id) {
      const label = engineRegistry.labelOf(id) || '';
      if (!label || disposed) return { pending: false, text: '', action: '' };
      const e = engineOf(id);
      follow(id, e);
      let pending = false;
      try { pending = !!e && typeof e.restartState === 'function' && !!(e.restartState() || {}).pending; } catch (_) { pending = false; }
      return { pending, text: pending ? textOf(id) : '', action: pending ? ACTION : '' };
    },
    async now(id) {
      const e = engineRegistry.labelOf(id) ? engineOf(id) : null;
      if (!e || typeof e.restartNow !== 'function') return false;
      log(`${engineRegistry.labelOf(id)}: Restart now`);
      return (await e.restartNow()) === true;
    },
    dispose() {
      disposed = true;
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createEngineRestart, ACTION, textOf };
