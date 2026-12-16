// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-status-breaks.js:
   get_status gives STATUS, two sections whose facts are worded as the program words them for a session on a cloud
   provider, LONG among them: a value too long for one line of the Status dialog, with slashes inside its words. */
const LONG = 'not fetched — not available on Bedrock/Vertex/third-party providers';
/* The pieces Claude Code's panel cuts LONG into, a place to break between each two. */
const PIECES = Object.freeze(['not fetched — not available on Bedrock/', 'Vertex/', 'third-party providers']);
const STATUS = Object.freeze({ sections: [
  { title: 'Session', rows: [{ label: 'Version', value: '9.9.9' }, { label: 'cwd', value: '/projects/stand-in/demo' }, { label: 'API provider', value: 'Amazon Bedrock' }] },
  { title: 'Environment', rows: [{ label: 'Model', value: 'stand-in-model' }, { label: 'Setting sources', value: 'User settings' }, { label: 'Managed settings (remote)', value: LONG },
    { label: 'Organization policy', value: "not fetched: this session doesn't connect to the Anthropic API directly (Bedrock, Vertex, Foundry, or a gateway)" }] },
] });

function control(request) {
  if (request.subtype === 'get_status') return STATUS;
  return undefined;
}

module.exports = { control, STATUS, LONG, PIECES };
