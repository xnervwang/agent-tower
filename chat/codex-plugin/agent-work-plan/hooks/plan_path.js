// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/plan_path.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Where this conversation keeps its work plan, and the few facts about it that more than one script needs.
 *
 * Shared rather than written into each: one hook reads the file, another watches its timestamp, a third reads a mark the
 * first leaves beside it, and the command that changes a row writes it - so two copies of any of this that drifted apart
 * would leave one of them looking at a path, a state or a mark that nobody writes, and nothing would say so.
 *
 * It is two modules, whose names are gathered here so that every script requires this one: plan_common.js, the same for
 * every agent, and plan_agent.js, what this agent does its own way. Each name not starting with an underscore is taken,
 * plan_agent's first, then plan_common's over them, each with the value it has when this module loads.
 */
const plan_agent = require('./plan_agent');
const plan_common = require('./plan_common');

for (const mod of [plan_agent, plan_common]) {
  for (const name of Object.keys(mod)) if (!name.startsWith('_')) module.exports[name] = mod[name];
}
