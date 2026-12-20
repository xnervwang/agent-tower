// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether an agent's conversations keep a brief in their work plans now, for the engine sources' 'brief' feature
 * (engine-source.js deps.brief), so that clicking the row of one in the Conversations view shows where it stands.
 *
 * Claude Code's plugin keeps one while the token mode gives it the plan and the brief (claude-work-plan.js values()).
 * Codex's plugin is written its config.json from the same switches (src/engines/codex/plugin.js settingsValues), and
 * keeps one while that turns both on; while another extension's copy of the plugin keeps the plans (plansFrom), that
 * copy's own settings decide, which this window does not read, so it says none. Antigravity's plugin keeps one while
 * the values the window writes for it (antigravity-work-plan.js values()) turn both on.
 */

function keepsBrief(engine, { claudePlan, codexPlan, settingsValues, antigravityPlan } = {}) {
  if (engine === 'claude') {
    const v = claudePlan.values();
    return v.enabled === true && v.brief === true;
  }
  if (engine === 'codex') {
    if ((codexPlan.plansFrom() || []).length) return false;
    const v = settingsValues(codexPlan.settings());
    return v.enabled === true && v.brief === true;
  }
  if (engine === 'antigravity' && antigravityPlan) {
    const v = antigravityPlan.values();
    return v.enabled === true && v.brief === true;
  }
  return false;
}

module.exports = { keepsBrief };
