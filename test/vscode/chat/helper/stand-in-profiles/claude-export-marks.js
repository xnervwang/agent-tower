// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window test's Export session marks
   (lib/claude-export-marks.js): initialize says the settings ask to start in Bypass permissions and the program started
   in another mode in its place, so that choosing Bypass permissions in the mode menu asks "Switch to bypass
   permissions?", as Claude Code's panel does then. */
function control(request, defaults) {
  if (!request || request.subtype !== 'initialize') return undefined;
  const r = defaults(request);
  return { ...r, bypass_auto_switch: { pause_days: 7, offers_setup: false, introduces_setup: false, has_switched: false, asks_reason: false } };
}

module.exports = { control };
