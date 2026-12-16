// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for the window test of the first message sent in a
   new home folder (lib/claude-fresh-first-send.js): initialize lists the stand-in's model as one that runs auto mode
   (supportsAutoMode), and the log (CLAUDE_STAND_IN_LOG) gets a line when the program answers initialize ({ initAt })
   and for each switch of its permission mode ({ modeSet }), among the lines of the messages it reads, in the order the
   program read them. */
const fs = require('fs');

const note = (line) => {
  if (!process.env.CLAUDE_STAND_IN_LOG) return;
  try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, ...line })}\n`); } catch (_) { /* no log */ }
};

function control(request, defaults) {
  if (!request) return undefined;
  if (request.subtype === 'set_permission_mode') { note({ modeSet: request.mode }); return undefined; }
  if (request.subtype !== 'initialize') return undefined;
  note({ initAt: Date.now() });
  const r = defaults(request);
  return { ...r, models: (r.models || []).map((m) => ({ ...m, supportsAutoMode: true })) };
}

module.exports = { control };
