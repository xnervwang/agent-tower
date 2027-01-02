// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation of agent `engine` can be a supervisor in this window: its source then lists 'supervise'
 * (chat/src/host/engine-source.js, agenttower-source.js), and the Supervisor panel offers to make it one
 * (src/supervisors/view.js).
 *
 * A supervisor works through what the work plan plugin gives its agent: its list each turn, its skill and, for Codex
 * and OpenCode, the supervise_* tools. The token mode's Interface features takes the plugin out of Claude Code, Codex
 * and Antigravity, and leaves OpenCode's loaded but giving nothing, not even those tools; an OpenCode conversation's
 * requests are confirmed only from their calls (shell-calls.js asksByCommand), so no agent's conversation can be a
 * supervisor then.
 *
 *   supervisesWith(engine, { unloaded, codex, antigravity })
 *     unloaded()     whether the token mode unloads the work plan plugin (src/token-mode.js unloadsPlugin)
 *     codex()        whether Codex has the work plan on and loads this copy of the plugin
 *     antigravity()  whether Antigravity does
 *
 * A check that throws counts as yes.
 */
function supervisesWith(engine, { unloaded, codex, antigravity } = {}) {
  try {
    if (unloaded()) return false;
    if (engine === 'codex') return codex();
    if (engine === 'antigravity') return antigravity();
    return true;
  } catch (_) { return true; }
}

module.exports = { supervisesWith };
