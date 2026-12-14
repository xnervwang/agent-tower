// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tool a listed conversation that is open in this engine waits for an approval of. Codex's thread list says that a
 * thread waits for an approval (mapper.js sessionInfoOf), not for which tool, so the row of a conversation whose chat tab
 * is closed while it goes on in the conversation host would say only "approval"; the open conversation knows the tool
 * (its waitingTool), as its page did, and Codex's own extension names it there too.
 */
function create(api) {
  return {
    sessionInfo(info) {
      const w = info && info.waitingFor;
      if (!w || w.kind !== 'permission' || w.tool) return null;
      const live = api.open && typeof api.open.get === 'function' ? api.open.get(info.id) : null;
      let tool = '';
      try { tool = live && live.waitingKind !== 'question' ? String(live.waitingTool || '').slice(0, 80) : ''; } catch (_) { tool = ''; }
      return tool && tool !== 'question' ? { waitingFor: { kind: 'permission', tool } } : null;
    },
  };
}

module.exports = { create };
