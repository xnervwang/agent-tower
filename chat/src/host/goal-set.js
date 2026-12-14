// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Set Goal for a Codex conversation, as the Codex page's Goal does: an objective Codex then works toward on its own,
 * turn after turn, until the model marks it done or blocked (src/engines/codex/goals.js). The goal is made active, so a
 * goal that was paused or done takes the new objective and runs again. Pause, Resume and Clear are changeGoal() in
 * src/host/engine-source.js; this asks the same questions of the backend before it changes anything.
 */

const GOAL_PROMPT = 'The goal Codex keeps working toward on its own, turn after turn, until it is done';
const GOAL_EXAMPLE = 'For example: make every test in the repository pass';

/* The Codex engine that changes `id`'s goal, as { engine }, or { reason } saying why there is none. */
function goalEngine(backend, id) {
  if (!id) return { reason: 'There is no Codex conversation in front to set a goal for.' };
  let kind = '';
  try { kind = backend.engineOf(id); } catch (_) { kind = ''; }
  let e = null;
  try { e = typeof backend.engine === 'function' ? backend.engine('codex') : null; } catch (_) { e = null; }
  /* Before the engines run, the backend knows no conversation's engine. */
  if (kind !== 'codex' && (kind || e)) return { reason: 'Only Codex conversations have goals.' };
  if (!e || typeof e.setGoal !== 'function') return { reason: 'Codex has not started in this window yet.' };
  return { engine: e };
}

/* The objective of `id`'s goal as Codex has it now, '' without one or when it cannot be read. */
async function objectiveOf(engine, id) {
  try {
    const g = engine && typeof engine.goalOf === 'function' ? await engine.goalOf(id) : null;
    return g && typeof g.objective === 'string' ? g.objective : '';
  } catch (_) { return ''; }
}

/*
 * Sets `objective` as the goal of Codex conversation `id` through the Codex engine of `backend` (src/host/backend.js).
 * Resolves { outcome, reason }: 'done'; 'refused' when there is no Codex conversation to set it for, no objective, or
 * Codex will not (another process has the conversation open, or this Codex has no goals), with words for the user; or
 * 'failed' with the error's message. Never rejects.
 */
async function setGoalHere(backend, id, objective) {
  const ready = goalEngine(backend, id);
  if (!ready.engine) return { outcome: 'refused', reason: ready.reason };
  const text = String(objective == null ? '' : objective).trim();
  if (!text) return { outcome: 'refused', reason: 'Not set: a goal needs words saying what Codex should work toward.' };
  try {
    await ready.engine.setGoal(id, { objective: text, status: 'active' });
    return { outcome: 'done', reason: '' };
  } catch (err) {
    return { outcome: err && (err.code === 'elsewhere' || err.code === 'unsupported') ? 'refused' : 'failed',
      reason: String((err && err.message) || err).slice(0, 300) };
  }
}

module.exports = { GOAL_PROMPT, GOAL_EXAMPLE, goalEngine, objectiveOf, setGoalHere };
