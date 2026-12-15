// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent New Conversation starts while agentTower.chat.engine is auto: the first of Claude Code, Codex and OpenCode
 * whose program is on this machine, the order the Conversations list's New bar starts with (src/session-list.js
 * NEW_ORDER). An agent's program is there when its engine finds one (program()) or one of its channels names one.
 * OpenCode when none is: Agent Tower can download it.
 *
 *   pick(engines)   Promise of 'claude', 'codex' or 'opencode'; `engines` as backend.engines() gives them
 *   chosen({ model, engineOfModel, setting, auto })
 *                   the agent New Conversation starts: a Claude Code or Codex `model` (the model setting) picks its
 *                   agent; otherwise `setting` (agentTower.chat.engine) does, and at auto an OpenCode model
 *                   (provider/model, as Choose Model writes it and OpenCode Agent Plus's model setting carries over)
 *                   picks OpenCode, else `auto`, the agent pick() found
 */
const ORDER = Object.freeze(['claude', 'codex', 'opencode']);

async function here(engine) {
  try { if ((engine.channels() || []).some((c) => c && String(c.program || '').trim())) return true; } catch (_) { /* none named */ }
  try { return !!String((await engine.program()) || '').trim(); } catch (_) { return false; }
}

async function pick(engines) {
  const list = Array.isArray(engines) ? engines : [];
  for (const id of ORDER) {
    const engine = list.find((e) => e && e.id === id);
    if (engine && await here(engine)) return id;
  }
  return 'opencode';
}

function chosen({ model = '', engineOfModel, setting = 'auto', auto }) {
  const ofModel = model ? engineOfModel(model) : '';
  if (ofModel === 'claude' || ofModel === 'codex') return ofModel;
  const set = String(setting || 'auto');
  if (set === 'auto' && ofModel === 'opencode' && model.includes('/')) return 'opencode';
  return set === 'auto' ? auto : set;
}

module.exports = { ORDER, pick, chosen };
