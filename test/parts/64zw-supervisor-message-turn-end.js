// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor that asks a conversation it leads something with a message through Agent Tower (message.js send, the
 * message_conversation tool), or with Claude Code's SendMessage, is told when the turn that message started ends, as
 * after a message it relays (src/supervisors/notices.js `done`; typed.js arrivedFrom's `messages`; service.js started):
 * once per message; not for a message that a supervisor only observing the conversation, or a conversation that
 * supervises nothing, sent; not when the user typed in the conversation after the lead's message, as the session
 * table's lastUserAt or the user's words in the reply file's `said` say (notices.js typedOf). Such a message still does
 * not count as one the user typed (typed.js of() and latest()), and a place that did not see it arrive reads it from
 * the folder. Ids, titles and words are made up.
 */
const fs = require('fs');
const path = require('path');

const id = (n) => `64abcdef-0000-4000-8000-00000000030${n}`;
const SUP = id(1), OBS = id(2), M = id(3), X = id(4);

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const typed = require(path.join(root, 'src', 'supervisors', 'typed.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const line = require(path.join(root, 'src', 'message-line.js'));
  let clock = 2.4e12;
  const dir = tmp('sup-message-turn-end');
  const plan = path.join(dir, `${M}.json`), reply = path.join(dir, `${M}.reply.json`);
  fs.writeFileSync(plan, JSON.stringify({ nodes: [{ title: 'Port the lexer', state: 'doing' }] }));
  const rows = [{ key: SUP, title: 'Day', activity: 'stopped', running: true, open: true },
    { key: OBS, title: 'Night', activity: 'stopped', running: true, open: true },
    { key: X, title: 'Docs', activity: 'stopped', running: true, open: true },
    { key: M, title: 'Lexer', activity: 'stopped', running: true, open: true, plan, lastActiveAt: clock, endedAt: 0, lastUserAt: 0 }];
  const m = rows[3];
  /* The events of M's chat page, as window-events.js passes them on. */
  const subs = new Set();
  const emit = (ev) => { for (const fn of subs) fn({ key: M, ev: Object.assign({ type: 'userMessage', at: clock }, ev) }); };
  const last = typed.createLastTyped({ onEvent: (fn) => { subs.add(fn); return { dispose: () => subs.delete(fn) }; }, dir });
  const sent = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: () => true, noticeBatchMs: 0,
    arrivedAt: (k) => last.arrivedAt(k), arrivedFrom: (k) => last.arrivedFrom(k),
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  /* A message through Agent Tower, as src/messages.js delivers it: typed into the conversation under its first line. */
  const message = (from, title, text) => emit({ text: line.compose({ title, sourceId: keys.CLAUDE, sessionId: from, text }) });
  const turn = async () => {
    m.activity = 'working'; await step(3000);
    m.activity = 'stopped'; m.lastActiveAt = clock; m.endedAt = clock;
    await step(3000); await step(3000); await step(61000);
  };
  const ends = (k) => sent.filter(([to, t]) => to === k && t.includes(`"Lexer" (${M}) finished its turn.`)).length;
  try {
    table.setManaged(SUP, [M], { [M]: 'Lexer' }, { dir, title: 'Day', now: clock });
    await step(1000);
    table.setManaged(OBS, [M], { [M]: 'Lexer' }, { dir, title: 'Night', now: clock });
    await step(1000); await step(61000);
    eq(table.state(dir).leads[M].lead, SUP, 'set up: the first supervisor leads it, the second observes it');

    message(SUP, 'Day', 'Which tokenizer did you keep?');
    const latest = last.latest(M), typedNow = last.of(M);
    await turn();
    eq([ends(SUP), ends(OBS)], [1, 0], 'the turn a message its lead sent through Agent Tower started ends: the lead is told, the observer is not');
    eq([typedNow, latest && latest.why], [null, 'it is a message from another conversation through Agent Tower'],
      'that message still does not count as one the user typed');
    const elsewhere = typed.createLastTyped({ dir });
    const read = elsewhere.arrivedFrom(M);
    elsewhere.dispose();
    eq(read && read.messages && read.messages[SUP] > 0, true, 'a place that did not see it arrive reads when it came from the folder');

    await turn();
    eq(ends(SUP), 1, 'once per message: the next turn, with no new message, is not told of');

    message(OBS, 'Night', 'Any news on the lexer?');
    await turn();
    eq([ends(SUP), ends(OBS)], [1, 0], 'a message the observing supervisor sent through Agent Tower tells neither supervisor');

    message(X, 'Docs', 'Are the token docs ready?');
    await turn();
    eq([ends(SUP), ends(OBS)], [1, 0], 'nor does the message of a conversation that supervises nothing');

    message(SUP, 'Day', 'And the parser?');
    clock += 1000;
    message(X, 'Docs', 'One more thing about the docs.');
    await turn();
    eq(ends(SUP), 2, 'the lead\'s next message is told of, though another conversation\'s message came after it');

    message(SUP, 'Day', 'Rename the token kinds.');
    clock += 1000;
    emit({ text: 'Stop and wait for me.' });
    m.lastUserAt = clock;
    await turn();
    eq(ends(SUP), 2, 'not when the user typed in the conversation after the lead\'s message: its lastUserAt is later than the message');

    message(SUP, 'Day', 'Keep the old names.');
    fs.writeFileSync(reply, JSON.stringify({ format: 1, at: clock + 60000, lastUserAt: 0, said: [{ text: 'Leave the names to me.', at: clock + 1000 }], reply: '' }));
    clock += 2000;
    await turn();
    eq(ends(SUP), 2, 'nor when the reply file\'s `said` ends with the user\'s words, typed after the lead\'s message');
    fs.unlinkSync(reply);

    message(SUP, 'Day', 'Then keep going.');
    await turn();
    eq(ends(SUP), 3, 'the lead\'s next message, with nothing typed after it, is told of again');

    /* Claude Code's SendMessage: a synthetic message of origin 'peer', whose sender's session id Claude Code's record of
       the sending process gives (src/engines/claude/mapper.js peerSession). */
    const peer = (more) => emit(Object.assign({ text: '<cross-session-message from="Day">Did the build pass?</cross-session-message>', synthetic: true, origin: 'peer', from: 'Day' }, more));
    peer({ fromSession: SUP });
    const peerLatest = last.latest(M);
    await turn();
    eq([ends(SUP), ends(OBS), peerLatest && peerLatest.why], [4, 0, 'it is a message from another session'],
      'a message the lead sent with SendMessage, its sender named, is told of too, and is not one the user typed');
    peer({ fromSession: OBS });
    await turn();
    peer({});
    await turn();
    eq([ends(SUP), ends(OBS)], [4, 0], 'one the observer sent with SendMessage, or one whose sender is not named, is not');
  } finally { svc.dispose(); last.dispose(); }
};
