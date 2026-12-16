// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t6-asks-peer]`: messages another Claude Code
 * session sent this conversation with SendMessage, as Claude Code 2.1.346 gives them on its stream. The model runs a
 * Bash call, and a message the program took up while the call ran is replayed after its result, in the turn: a user
 * message marked isSynthetic, of origin peer, whose text is the envelope naming its sender. The model answers and the
 * turn ends. A moment later a second message comes while the conversation is idle: the program begins a turn of its
 * own for it, with the line that says what it is before the envelope and the program's own words for the model after
 * it, and the model answers it.
 */
const { VERSION } = require('../claude-stand-in');

const SENDER = Object.freeze({ address: 'release-work', name: 'Release work' });
const MID = 'The release notes are ready for review.';
const IDLE = 'Hold the merge until the nightly run is green.';
const OPENING = 'Checking the working tree first.';
const MID_REPLY = 'Noted: the release notes are ready.';
const IDLE_REPLY = 'Holding the merge.';
/* After the envelope of a message that begins a turn, the program's own words for the model. */
const AFTER = 'This message came from another Claude session. Reply with SendMessage if it asks for an answer.';
/* How long after the first turn ends the second message comes. */
const LATER_MS = 1500;

/* The program's replay of message `words` from SENDER: `opens`, a message that begins a turn of its own. */
function peerMessage(ctx, words, opens) {
  const envelope = `<cross-session-message from="${SENDER.address}" from-name="${SENDER.name}">\n${words}\n</cross-session-message>`;
  const text = opens ? `Another Claude session sent a message:\n${envelope}\n\n${AFTER}` : envelope;
  return { type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null, ...ctx.base(),
    timestamp: new Date().toISOString(), isReplay: true, isSynthetic: true, origin: { kind: 'peer', from: SENDER.address, name: SENDER.name } };
}

async function play(ctx) {
  const bash = ctx.id('toolu');
  ctx.answer([{ type: 'text', text: OPENING }, { type: 'tool_use', id: bash, name: 'Bash', input: { command: 'git status --short', description: 'Show the working tree' } }], 'tool_use');
  ctx.result(bash, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  ctx.out(peerMessage(ctx, MID, false));
  ctx.answer([{ type: 'text', text: MID_REPLY }], 'end_turn');
  ctx.end(MID_REPLY);
  setTimeout(() => {
    ctx.out({ type: 'system', subtype: 'init', model: ctx.model, permissionMode: 'default', tools: ['Bash', 'Read', 'Agent'], cwd: ctx.cwd, claude_code_version: VERSION, ...ctx.base() });
    ctx.out(peerMessage(ctx, IDLE, true));
    ctx.answer([{ type: 'text', text: IDLE_REPLY }], 'end_turn');
    ctx.end(IDLE_REPLY);
  }, LATER_MS);
}

module.exports = { play, SENDER, MID, IDLE, OPENING, MID_REPLY, IDLE_REPLY };
