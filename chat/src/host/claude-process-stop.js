// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel's Stop the old process, offered while the Claude Code engine can stop one of the processes that
 * have a conversation open (src/supervisors/process-stop.js offer()). The engine's stopProcess() answers { stopped,
 * work } (src/engines/claude/process-stop.js), and the answer goes on as it is, so that the panel says whether the
 * process stopped and the conversation hears of the background work that stopped with it.
 *
 *   offerClaudeStop({ engine, offer? })   engine() the Claude Code engine the window has loaded, or the conversation
 *                                         host's view of it, or null; offer for the checks. Returns { dispose }.
 */
function offerClaudeStop({ engine, offer = require('../../../src/supervisors/process-stop').offer } = {}) {
  const claude = () => { try { return typeof engine === 'function' ? engine() : null; } catch (_) { return null; } };
  const can = () => { const e = claude(); return !!e && typeof e.stopProcess === 'function'; };
  /* Only a Claude Code conversation's processes, so that no other agent's row offers the button. */
  return offer(async (id, p) => { const e = claude(); return e && typeof e.stopProcess === 'function' ? e.stopProcess(id, p) : false; }, { can, sourceId: 'claude-code' });
}

module.exports = { offerClaudeStop };
