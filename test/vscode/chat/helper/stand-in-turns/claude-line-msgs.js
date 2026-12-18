// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-line-msgs]`, for the window test of
 * the messages that fold to one line (lib/claude-wake-line.js): it answers LINES.done, and writes into the transcript,
 * after its own records, the turns that messages nobody typed began, each answered with a line, as Claude Code keeps
 * them: a scheduled wake-up's long prompt and a short one, a CronCreate task's prompt that fired, another conversation's
 * message, a supervisor's notice another
 * conversation passed on, and an event from outside the conversation; the short wake-up's answer begins with a thought
 * with words. They show once the conversation is drawn again from its transcript.
 */
const LINES = Object.freeze({
  done: 'Noted.',
  wake: ['Check the nightly build of the upload client and look at which of its tests failed since yesterday, and whether '
    + 'the failures are the same as the ones the retry change was meant to fix.',
  'If they are, write down the test names and the first line of each failure in the retry notes, and tell me which of '
    + 'the two retry rules the failures point to. If they are not, say what changed in the build since the last green run.',
  'Do not change any code while doing this, and keep the report to a few lines.'].join('\n\n'),
  shortWake: 'Look at the deploy again.',
  cron: 'Post the count of passing tests.',
  thought: 'The deploy was started an hour ago, so it should have finished by now.',
  peerName: 'Build helper',
  peer: 'The build of the upload client is green again on main.',
  notice: 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n'
    + '- "Release notes" (claude:00000000-0000-4000-8000-0000000000aa) finished its turn.',
  event: 'The nightly build failed on main.',
  eventSource: 'ci',
});

const envelope = (name, body) => `Another Claude session sent a message:\n<cross-session-message from="uds:/run/stand-in/peer.sock" from-name="${name}" from-mode="prompting">\n${body}\n</cross-session-message>`;

function play(ctx) {
  ctx.answer([{ type: 'text', text: LINES.done }], 'end_turn');
  ctx.end(LINES.done);
  const reply = (text, thought) => ctx.keep({ type: 'assistant', message: { model: ctx.model, id: ctx.id('msg'), type: 'message', role: 'assistant',
    content: [...(thought ? [{ type: 'thinking', thinking: thought, signature: 'stand-in-signature' }] : []), { type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: ctx.usage } });
  const user = (content, more) => ctx.keep({ type: 'user', message: { role: 'user', content }, ...more });
  user(LINES.wake, { isMeta: true, wakeupSource: 'loop_wakeup', turnOrigin: 'scheduled' });
  reply('The nightly build had two failures.');
  user(LINES.shortWake, { isMeta: true, wakeupSource: 'loop_wakeup', turnOrigin: 'scheduled' });
  reply('The deploy is done.', LINES.thought);
  user(LINES.cron, { isMeta: true, wakeupSource: 'schedule_wakeup', turnOrigin: 'scheduled' });
  reply('Twelve tests pass.');
  user(envelope(LINES.peerName, LINES.peer), { origin: { kind: 'peer', from: 'uds:/run/stand-in/peer.sock', name: LINES.peerName } });
  reply('Good to hear.');
  user(envelope('Agent Tower', LINES.notice), { origin: { kind: 'peer', from: 'uds:/run/stand-in/tower.sock', name: 'Agent Tower' } });
  reply('I will look at it.');
  user(`<channel source="${LINES.eventSource}">${LINES.event}</channel>`, { origin: { kind: 'channel' } });
  reply('I will look at the build.');
}

module.exports = { play, LINES };
