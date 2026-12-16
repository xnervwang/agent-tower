// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-switch-default.js:
   it lists models as claude-default-label.js does, Claude Code on Bedrock with its Default resolving to Opus 5.5's
   inference profile, and after each set_model says what Claude Code says after one, the output of a /model it ran
   itself: "Set model to `<the model it now applies>`", the model the Default resolves to when Default was picked. */
const base = require('./claude-default-label');

const SESSION = (() => {
  const a = process.argv;
  for (const flag of ['--resume', '--session-id']) { const i = a.indexOf(flag); if (i >= 0 && a[i + 1]) return a[i + 1]; }
  return '00000000-0000-4000-8000-000000000000';
})();
let seq = 0;

function control(request, defaults) {
  const response = base.control(request, defaults);
  if (request.subtype !== 'set_model') return response;
  const model = String(request.model || 'default');
  const set = (base.MODELS.find((m) => m.value === model) || base.MODELS[0]).resolvedModel;
  /* After the answer, as the program sends it. */
  setImmediate(() => {
    process.stdout.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: `<local-command-stdout>Set model to \`${set}\`</local-command-stdout>` },
      session_id: SESSION, parent_tool_use_id: null, uuid: `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`, timestamp: new Date().toISOString(),
      isReplay: true, local_command_run: { command: 'model', args: model } })}\n`);
  });
  return response;
}

module.exports = { control };
