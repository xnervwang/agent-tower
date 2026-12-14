// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin's limits that every agent's hooks read from config.json (plan_common.py DEFAULTS), from the
 * chat pages' settings:
 *
 *   offerMinTurns          agentTower.chat.workPlanOfferMinTurns: how many messages the user has sent before a
 *                          conversation with no plan is offered one
 *   offerMinToolCalls      agentTower.chat.workPlanOfferMinToolCalls: how many tool calls one turn makes before that
 *   quietWhenReplyMatches  agentTower.chat.workPlanQuietWhenReplyMatches: a regular expression for the latest reply;
 *                          a match keeps the hooks around a compaction quiet
 *
 * A count that is not a whole number of at least 1 is the default.
 */
const brand = require('../brand');

const KEYS = Object.freeze({
  offerMinTurns: `${brand.prefix}.workPlanOfferMinTurns`,
  offerMinToolCalls: `${brand.prefix}.workPlanOfferMinToolCalls`,
  quietWhenReplyMatches: `${brand.prefix}.workPlanQuietWhenReplyMatches`,
});
const DEFAULTS = Object.freeze({ offerMinTurns: 3, offerMinToolCalls: 25, quietWhenReplyMatches: '' });
const MAX_PATTERN = 500;

function values(vscode) {
  const c = vscode.workspace.getConfiguration(brand.prefix);
  const count = (name, d) => { const n = Number(c.get(name, d)); return Number.isInteger(n) && n >= 1 ? n : d; };
  const q = c.get('workPlanQuietWhenReplyMatches', DEFAULTS.quietWhenReplyMatches);
  return {
    offerMinTurns: count('workPlanOfferMinTurns', DEFAULTS.offerMinTurns),
    offerMinToolCalls: count('workPlanOfferMinToolCalls', DEFAULTS.offerMinToolCalls),
    quietWhenReplyMatches: typeof q === 'string' ? q.slice(0, MAX_PATTERN) : DEFAULTS.quietWhenReplyMatches,
  };
}

/* Whether a configuration change touches one of them. */
const affects = (e) => Object.values(KEYS).some((k) => e.affectsConfiguration(k));

module.exports = { values, affects, KEYS, DEFAULTS };
