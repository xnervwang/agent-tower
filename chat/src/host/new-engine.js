// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent of a new conversation that names none (New Conversation, the Agent Tower Chat view's +, the empty sidebar,
 * Open in Primary Editor and the like). It is always the agent the session list's New bar shows (src/session-list.js
 * newAgent): the agent picked there in any window or, if none is picked, the one the settings give, which these pages
 * hand to the list for that (chat/index.js offerDefault). The settings of an agent's new conversations
 * (agentTower.chat.<agent>NewConversationModel, src/engines/start-choice.js) pick no agent.
 *
 * At auto the settings give the first of Claude Code, Codex, Antigravity and OpenCode whose program is on this machine,
 * the order the New bar lists its agents in (src/session-list.js NEW_ORDER). An agent's program is there when its engine
 * finds one (program()) or one of its channels names one. The default engine's, OpenCode, when none is: Agent Tower can
 * download it. Whether a program is there may not be known: an engine in the conversation host cannot say while no host
 * answers (src/engines/index.js askProgram()). An agent later in the order is not picked over one that could not say,
 * which may be there, and nothing is picked then.
 *
 *   pick(engines)   Promise of 'claude', 'codex', 'antigravity' or 'opencode', or '' when an engine before the one to
 *                   pick could not say; `engines` as backend.engines() gives them
 *   programHere(engine)
 *                   Promise of whether the program of one of those engines is there, as pick() reads it: true or false,
 *                   null when the engine could not say
 *   chosen({ listed, setting, auto })
 *                   the agent of a new conversation: `listed`, the New bar's agent as an engine id, when it is one of
 *                   ORDER; else `setting` (agentTower.chat.engine), and at auto `auto`, the agent pick() found
 *   sourceOf(engine)    the session list's source id of an engine id, '' for none of ORDER
 *   engineOfSource(id)  the engine id of a session list source id, '' for a source these pages do not run
 */
const engineRegistry = require('../../../src/engines/registry');

/* The agents a new conversation can start with, those package.json declares, in listing order (src/engines/registry.js
   settingsDeclared). */
const ORDER = engineRegistry.ids((d) => d.settingsDeclared);

async function programHere(engine) {
  try { if ((engine.channels() || []).some((c) => c && String(c.program || '').trim())) return true; } catch (_) { /* none named */ }
  try { return !!String((await (typeof engine.askProgram === 'function' ? engine.askProgram() : engine.program())) || '').trim(); } catch (_) { return null; }
}

async function pick(engines) {
  const list = Array.isArray(engines) ? engines : [];
  for (const id of ORDER) {
    const engine = list.find((e) => e && e.id === id);
    if (!engine) continue;
    const here = await programHere(engine);
    if (here === true) return id;
    if (here === null) return '';
  }
  /* None is there: the default engine's (src/engines/registry.js isDefault), whose program Agent Tower can download. */
  return engineRegistry.defaultEngine().id;
}

function chosen({ listed = '', setting = 'auto', auto } = {}) {
  if (ORDER.includes(listed)) return listed;
  const set = String(setting || 'auto');
  return ORDER.includes(set) ? set : auto;
}

const sourceOf = (engine) => (ORDER.includes(engine) ? engineRegistry.sourceIdsOf(engine)[0] : '');
const engineOfSource = (id) => { const e = engineRegistry.engineOfSource(id); return ORDER.includes(e) ? e : ''; };

module.exports = { ORDER, pick, chosen, programHere, sourceOf, engineOfSource };
