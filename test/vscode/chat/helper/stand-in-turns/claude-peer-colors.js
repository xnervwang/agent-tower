// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js), `[turn:claude-peer-colors]`, used by the window test
 * of the colours of other conversations' senders (lib/claude-peer-colors.js). It answers PEERS.done, then writes into
 * the transcript messages Agent Tower passed on from three other conversations and one message a supervisor sent, each
 * answered with one line. These turns show up when the conversation is redrawn from its transcript.
 * `[turn:claude-peer-colors] long` writes a long conversation instead: the first two senders, then PEERS.filler short
 * turns from the user, then the third sender and the first one again. On a page that first draws only its latest
 * turns, the last two of these messages show, and Show older messages brings in the first two.
 * `[turn:claude-peer-colors] pin` writes the first sender's message and the second's, each answered with PEERS.steps
 * short paragraphs, long enough for the first message to be pinned over its answer, then the supervisor's message.
 */
const path = require('path');
const line = require(path.join(__dirname, '..', '..', '..', '..', '..', 'src', 'message-line.js'));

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
  steps: 40,
  later: 'The build is green once more on the release branch.',
});

function play(ctx, words) {
  ctx.answer([{ type: 'text', text: PEERS.done }], 'end_turn');
  ctx.end(PEERS.done);
  const reply = (text) => ctx.keep({ type: 'assistant', message: { model: ctx.model, id: ctx.id('msg'), type: 'message', role: 'assistant',
    content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: ctx.usage } });
  const user = (text) => ctx.keep({ type: 'user', message: { role: 'user', content: text } });
  const from = (s, words) => `${line.firstLine({ title: s.title, sourceId: 'claude-code', sessionId: s.sessionId })}\n${words}`;
  if (/^\s*pin\b/.test(String(words || ''))) {
    const [a, b] = PEERS.senders;
    user(from(a, a.words));
    reply(Array.from({ length: PEERS.steps }, (_, i) => `Step ${i + 1} of the rollout is done.`).join('\n\n'));
    user(from(b, b.words));
    reply(Array.from({ length: PEERS.steps }, (_, i) => `Page ${i + 1} of the guide is read.`).join('\n\n'));
    user(PEERS.supervisor);
    reply('I will start with the flaky tests.');
    return;
  }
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
