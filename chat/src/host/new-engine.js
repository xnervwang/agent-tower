// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent of a new conversation that names none (New Conversation, the Agent Tower Chat view's +, the empty sidebar,
 * Open in Primary Editor and the like). It is always the agent the session list's New bar shows (src/session-list.js
 * newAgent): the agent picked there in any window or, if none is picked, the one the settings give, which these pages
 * hand to the list for that (chat/index.js offerDefault). agentTower.chat.model is the model of new conversations of
 * its own agent and picks no agent.
 *
 * At auto the settings give the first of Claude Code, Codex, Antigravity and OpenCode whose program is on this machine,
 * the order the New bar lists its agents in (src/session-list.js NEW_ORDER). An agent's program is there when its engine
 * finds one (program()) or one of its channels names one. OpenCode when none is: Agent Tower can download it.
 *
 *   pick(engines)   Promise of 'claude', 'codex', 'antigravity' or 'opencode'; `engines` as backend.engines() gives them
 *   programHere(engine)
 *                   Promise of whether the program of one of those engines is there, as pick() reads it
 *   chosen({ listed, setting, auto })
 *                   the agent of a new conversation: `listed`, the New bar's agent as an engine id, when it is one of
 *                   ORDER; else `setting` (agentTower.chat.engine), and at auto `auto`, the agent pick() found
 *   sourceOf(engine)    the session list's source id of an engine id, '' for none of ORDER
 *   engineOfSource(id)  the engine id of a session list source id, '' for a source these pages do not run
 */
const { isOpencode } = require('../../../src/source-ids');

const ORDER = Object.freeze(['claude', 'codex', 'antigravity', 'opencode']);
const SOURCES = Object.freeze({ claude: 'claude-code', codex: 'codex', antigravity: 'antigravity', opencode: 'opencode' });

async function programHere(engine) {
  try { if ((engine.channels() || []).some((c) => c && String(c.program || '').trim())) return true; } catch (_) { /* none named */ }
  try { return !!String((await engine.program()) || '').trim(); } catch (_) { return false; }
}

async function pick(engines) {
  const list = Array.isArray(engines) ? engines : [];
  for (const id of ORDER) {
    const engine = list.find((e) => e && e.id === id);
    if (engine && await programHere(engine)) return id;
  }
  return 'opencode';
}

function chosen({ listed = '', setting = 'auto', auto } = {}) {
  if (ORDER.includes(listed)) return listed;
  const set = String(setting || 'auto');
  return ORDER.includes(set) ? set : auto;
}

const sourceOf = (engine) => SOURCES[engine] || '';
const engineOfSource = (id) => (id === SOURCES.claude ? 'claude' : id === SOURCES.codex ? 'codex' : id === SOURCES.antigravity ? 'antigravity' : isOpencode(id) ? 'opencode' : '');

module.exports = { ORDER, pick, chosen, programHere, sourceOf, engineOfSource };
