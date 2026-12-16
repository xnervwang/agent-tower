// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window test's permission mode line
   (lib/t2-cards-mode.js): initialize lists the stand-in's model as one that runs auto mode (supportsAutoMode), as
   Claude Code lists its models for an account that can use auto mode. */
function control(request, defaults) {
  if (!request || request.subtype !== 'initialize') return undefined;
  const r = defaults(request);
  return { ...r, models: (r.models || []).map((m) => ({ ...m, supportsAutoMode: true })) };
}

module.exports = { control };
