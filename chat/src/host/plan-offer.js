// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan settings every agent's plugin reads from its config.json (plan_common.py): when a conversation without
 * a plan is offered one (agentTower.chat.workPlanOfferMinTurns, .workPlanOfferMinToolCalls), and which latest reply
 * silences the reminders (agentTower.chat.workPlanQuietWhenReplyMatches). A value of the wrong type gives the plugin's
 * own default.
 */
const KEYS = Object.freeze({
  offerMinTurns: 'agentTower.chat.workPlanOfferMinTurns',
  offerMinToolCalls: 'agentTower.chat.workPlanOfferMinToolCalls',
  quietWhenReplyMatches: 'agentTower.chat.workPlanQuietWhenReplyMatches',
});
const DEFAULTS = Object.freeze({ offerMinTurns: 3, offerMinToolCalls: 25, quietWhenReplyMatches: '' });

function offerValues(vscode) {
  const cfg = vscode.workspace.getConfiguration('agentTower.chat');
  /* At least 1, as the plugin's hooks take them (plan_common.py); a 0 would be read as no setting there. */
  const count = (name, d) => { const v = cfg.get(name, d); return Number.isInteger(v) && v >= 1 ? v : d; };
  const quiet = cfg.get('workPlanQuietWhenReplyMatches', DEFAULTS.quietWhenReplyMatches);
  return {
    offerMinTurns: count('workPlanOfferMinTurns', DEFAULTS.offerMinTurns),
    offerMinToolCalls: count('workPlanOfferMinToolCalls', DEFAULTS.offerMinToolCalls),
    quietWhenReplyMatches: typeof quiet === 'string' ? quiet.slice(0, 1000) : DEFAULTS.quietWhenReplyMatches,
  };
}

const affectsOffer = (e) => Object.values(KEYS).some((k) => e.affectsConfiguration(k));

module.exports = { offerValues, affectsOffer, KEYS, DEFAULTS };
