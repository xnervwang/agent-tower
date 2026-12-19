// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-not-typed]`, used by the window test
 * of the list of your messages on a Claude Code page (lib/claude-own-outline.js). It answers LINES.done, then writes
 * five turns into the transcript, each started by a message the user did not type and answered with one line: a
 * supervisor's message, a message of another conversation that Agent Tower passed on, one another session sent with
 * SendMessage, Agent Tower's notice of what a `claude --bg` session handed back, and a scheduled prompt whose text
 * is in the record. They appear on the page once it redraws the conversation from its transcript. 1.5 s after the
 * answer, while the program still runs, a schedule set before the program started fires: the program sends a
 * command_lifecycle message with a wakeup_source and no prompt, and answers it with LINES.after.
 */
const LINES = Object.freeze({
  done: 'Noted.',
  after: 'Checked the deploy.',
  supervisor: 'Sent by the supervisor "Lead planner" (0c0ffee0-0000-4000-8000-00000000b001) for the user:\nRun the upload tests again.',
  other: 'Message from "Build helper" (claude-code:0c0ffee0-0000-4000-8000-00000000b002), not from the user:\nThe build is green on main.',
  peerName: 'Peer chat',
  peer: 'The upload client passes again.',
  job: 'Agent Tower notice, not a message from the user: News of a `claude --bg` session this conversation started.\n'
    + '- "Docs pass" (j1a2b3c4) finished. Its result: The docs build is green.',
  cron: 'Post the count of passing tests.',
});

const envelope = (name, body) => `Another Claude session sent a message:\n<cross-session-message from="uds:/run/stand-in/peer.sock" from-name="${name}" from-mode="prompting">\n${body}\n</cross-session-message>`;

function play(ctx) {
  ctx.answer([{ type: 'text', text: LINES.done }], 'end_turn');
  ctx.end(LINES.done);
  const reply = (text) => ctx.keep({ type: 'assistant', message: { model: ctx.model, id: ctx.id('msg'), type: 'message', role: 'assistant',
    content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: ctx.usage } });
  const user = (content, more) => ctx.keep({ type: 'user', message: { role: 'user', content }, ...more });
  user([{ type: 'text', text: LINES.supervisor }], { origin: { kind: 'human' } });
  reply('The upload tests pass.');
  user(LINES.other);
  reply('Good to hear.');
  user(envelope(LINES.peerName, LINES.peer), { isMeta: true, origin: { kind: 'peer', from: 'uds:/run/stand-in/peer.sock', name: LINES.peerName }, turnOrigin: 'peer' });
  reply('Noted that too.');
  user(LINES.job);
  reply('Read the docs result.');
  user(LINES.cron, { isMeta: true, wakeupSource: 'schedule_wakeup', wakeupText: 'as_scheduled', promptSource: 'system', turnOrigin: 'scheduled' });
  reply('Twelve tests pass.');
  setTimeout(() => {
    const own = ctx.base();
    ctx.out({ type: 'command_lifecycle', command_uuid: ctx.id('fire'), state: 'started', wakeup_source: 'schedule_wakeup', session_id: own.session_id, written_at: new Date().toISOString() });
    ctx.answer([{ type: 'text', text: LINES.after }], 'end_turn');
    ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', num_turns: 1, result: LINES.after, ...ctx.base() });
  }, 1500);
}

module.exports = { play, LINES };
