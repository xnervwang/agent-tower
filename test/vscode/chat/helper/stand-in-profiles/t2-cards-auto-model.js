// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window test's permission mode menu on a
   model that does not run auto mode (lib/t2-cards-mode.js): its answer to initialize lists the stand-in's model as
   Default, its row leaving supportsAutoMode out, and a second model that runs auto mode, as Claude Code lists an older
   model beside newer ones. On get_settings it reports Default's model as the one applied, as the stand-in does. */
const AUTO_MODEL = Object.freeze({ value: 'stand-in-auto', resolvedModel: 'claude-stand-in-auto-1', displayName: 'Stand-in auto',
  description: 'A stand-in model that runs auto mode', supportsEffort: false, supportsAutoMode: true });

function control(request, defaults) {
  if (!request || request.subtype !== 'initialize') return undefined;
  const r = defaults(request);
  const listed = (r.models || []).map((m) => { const row = { ...m }; delete row.supportsAutoMode; return row; });
  return { ...r, models: [...listed, { ...AUTO_MODEL }] };
}

module.exports = { control, AUTO_MODEL };
