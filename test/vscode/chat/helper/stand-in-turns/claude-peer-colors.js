// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-peer-colors]`, for the window test of
 * the colours of other conversations' senders (lib/claude-peer-colors.js): it answers PEERS.done and writes into the
 * transcript, after its own records, messages Agent Tower passed on from three other conversations, the first of them
 * twice, and one a supervisor sent, each answered with a line, as the turns they began are kept. They show once the
 * conversation is drawn again from its transcript. `[turn:claude-peer-colors] long` writes a long conversation
 * instead: the first two senders speak, then PEERS.filler short turns of the user's, then the third sender and the
 * first again, so that a page that draws only its latest turns first shows the last two and Show older messages brings
 * in the first two.
 */
const path = require('path');
const line = require(path.join(__dirname, '..', '..', '..', '..', '..', 'chat', 'src', 'shared', 'message-line.js'));

const PEERS = Object.freeze({
  done: 'Noted.',
  senders: Object.freeze([
    Object.freeze({ title: 'Alpha build', sessionId: '00000000-0000-4000-8000-00000000c0a1', words: 'The build is green on main.' }),
    Object.freeze({ title: 'Bravo docs', sessionId: '00000000-0000-4000-8000-00000000c0b2', words: 'The guide has a new page on retries.' }),
    Object.freeze({ title: 'Charlie tests', sessionId: '00000000-0000-4000-8000-00000000c0c3', words: 'Two tests are flaky on the nightly run.' }),
  ]),
  again: 'The build is still green after the merge.',
  supervisor: 'Sent by the supervisor "Lead planner" (claude:00000000-0000-4000-8000-00000000c0d4) for the user:\nPlease look at the flaky tests first.',
  filler: 300,
  later: 'The build is green once more on the release branch.',
});

function play(ctx, words) {
  ctx.answer([{ type: 'text', text: PEERS.done }], 'end_turn');
  ctx.end(PEERS.done);
  const reply = (text) => ctx.keep({ type: 'assistant', message: { model: ctx.model, id: ctx.id('msg'), type: 'message', role: 'assistant',
    content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: ctx.usage } });
  const user = (text) => ctx.keep({ type: 'user', message: { role: 'user', content: text } });
  const from = (s, words) => `${line.firstLine({ title: s.title, sourceId: 'claude-code', sessionId: s.sessionId })}\n${words}`;
  if (/^\s*long\b/.test(String(words || ''))) {
    const [a, b, c] = PEERS.senders;
    for (const s of [a, b]) { user(from(s, s.words)); reply(`Thanks, ${s.title}.`); }
    for (let i = 1; i <= PEERS.filler; i++) { user(`Note ${i} of the release checklist.`); reply(`Noted ${i}.`); }
    user(from(c, c.words));
    reply(`Thanks, ${c.title}.`);
    user(from(a, PEERS.later));
    reply('Good.');
    return;
  }
  for (const s of PEERS.senders) { user(from(s, s.words)); reply(`Thanks, ${s.title}.`); }
  user(from(PEERS.senders[0], PEERS.again));
  reply('Good.');
  user(PEERS.supervisor);
  reply('I will start with the flaky tests.');
}

module.exports = { play, PEERS };
