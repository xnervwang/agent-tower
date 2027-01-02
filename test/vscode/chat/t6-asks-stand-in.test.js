// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the stand-in claude program's turns that the window steps lib/t6-asks-questions.js and lib/t6-asks-peer.js
   play (helper/stand-in-turns/t6-asks-questions.js, t6-asks-peer.js), run by the Claude Code engine as the window's
   channel runs them: the events the engine gives, the rows a chat page makes of them (chat/src/ui/view-model.js), and
   the questions' transcript read again as a reload reads it (src/engines/claude/history.js). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const Q = require('./helper/stand-in-turns/t6-asks-questions');
const P = require('./helper/stand-in-turns/t6-asks-peer');
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'claude', 'index.js'));
const { historyOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const { transcriptOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'sessions.js'));
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `t6-asks-stand-in-${name}-`)));
const LIMIT_MS = 30000;
const timeout = (what) => new Promise((_, reject) => { const x = setTimeout(() => reject(new Error(`${what} did not come in ${LIMIT_MS / 1000} s`)), LIMIT_MS); x.unref(); });

/* An engine on the stand-in, in a folder and a Claude Code folder of its own, and a conversation of it. */
async function conversation(t, name) {
  const cwd = tmp(name);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp(`config-${name}`) };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp(`storage-${name}`), channels: () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }],
    log: () => {}, claudeSettings: () => ({}) });
  t.after(() => engine.dispose());
  const c = await engine.createSession(cwd, {});
  const events = [];
  return { c, cwd, env, events };
}
const page = (events) => vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }), Date.now())).items;
const replyOf = (events) => events.filter((e) => e.type === 'text').map((e) => e.delta).join('');

test('the questions turn asks with AskUserQuestion, hears the answer or the refusal, and writes a transcript a reload reads back the same', async (t) => {
  const { c, cwd, env, events } = await conversation(t, 'questions');
  let answer = null;
  c.on((ev) => {
    events.push(ev);
    if (ev.type === 'question') setImmediate(() => c.respondQuestion(ev.requestId, answer));
  });
  /* As the page sends the two-question form with Tea picked, and Other picked with Purple in its box. */
  answer = { action: 'accept', content: { q0: 'Tea', q0_custom: '', q1: '', q1_custom: 'Purple' } };
  await Promise.race([c.send('[turn:t6-asks-questions] two'), timeout('the first turn')]);
  const asked = events.find((e) => e.type === 'question');
  assert.deepStrictEqual(asked && [asked.message, Object.keys(asked.schema.properties)], ['Which drink?\nWhich color?', ['q0', 'q0_custom', 'q1', 'q1_custom']],
    'the engine gives the page a question of the two questions, each with its box for an answer of the user\'s own');
  assert.deepStrictEqual(asked.schema.properties.q0.oneOf.map((o) => [o.const, o.description]), [['Tea', 'Tea'], ['Coffee', 'Hot and strong']]);
  const reply = Q.said({ 'Which drink?': 'Tea', 'Which color?': 'Purple' });
  assert.ok(replyOf(events).endsWith(reply), replyOf(events));
  const settled = events.find((e) => e.type === 'questionSettled');
  assert.deepStrictEqual([settled.action, settled.answer], ['accept', answer.content], 'the question settles with the answer the page gave');

  events.length = 0;
  answer = { action: 'cancel' };
  await Promise.race([c.send('[turn:t6-asks-questions] one'), timeout('the second turn')]);
  /* The page closes the card by cancelling, which interrupts the turn: it stops with no reply, as claude stops it. */
  assert.ok(!replyOf(events).includes(Q.UNANSWERED) && replyOf(events).endsWith(Q.OPENING), replyOf(events));
  assert.deepStrictEqual(events.filter((e) => e.type === 'turnEnd').map((e) => e.reason), ['aborted'], 'the turn ends aborted');
  assert.deepStrictEqual(events.filter((e) => e.type === 'questionSettled').map((e) => e.action), ['cancel']);
  assert.ok(events.some((e) => e.type === 'toolResult' && e.isError === true), 'the refused call comes back as a failed call');

  const file = transcriptOf(c.id, { cwd, env });
  assert.ok(file && fs.existsSync(file), `the engine finds the transcript the stand-in wrote: ${file}`);
  const read = await historyOf(file);
  assert.deepStrictEqual(read.filter((e) => e.type === 'question').map((e) => [e.message, e.settled, e.answer]),
    [['Which drink?\nWhich color?', 'accept', { q0: 'Tea', q1_custom: 'Purple' }], ['Ship it now?', 'decline', undefined]],
    'read again, the first question is answered with Tea and Purple in Other, and the second declined');
  const rows = page(read).filter((i) => i.kind === 'question').map((i) => i.decision);
  assert.deepStrictEqual(rows, ['answered', 'dismissed'], 'a page drawn from it has the first answered and the second dismissed');
  assert.deepStrictEqual(read.filter((e) => e.type === 'turnEnd').map((e) => e.reason).slice(-1), ['aborted'], 'and the second turn stopped, as the page then says under it');
  assert.ok(page(read).every((i) => !(i.kind === 'tool' && i.name === 'AskUserQuestion' && !i.questionItem)), 'and no call of the tool stands in their place');
});

test('the peer turn gives two messages of another session, one in the turn and one that begins a turn of its own, each drawn as its sender\'s', async (t) => {
  const { c, events } = await conversation(t, 'peer');
  const ended = new Promise((resolve) => c.on((ev) => {
    events.push(ev);
    if (ev.type === 'turnEnd' && events.filter((e) => e.type === 'turnEnd').length === 2) resolve();
  }));
  await Promise.race([c.send('[turn:t6-asks-peer] go'), timeout('the first turn')]);
  await Promise.race([ended, timeout('the second turn')]);
  const peers = events.filter((e) => e.type === 'userMessage' && e.origin === 'peer');
  assert.deepStrictEqual(peers.map((e) => [e.synthetic, e.from, /<cross-session-message\b/.test(e.text)]), [[true, P.SENDER.name, true], [true, P.SENDER.name, true]],
    'each comes as a message of origin peer from the name the program gives its sender, the envelope in its text');
  const starts = events.filter((e) => e.type === 'turnStart');
  assert.deepStrictEqual(starts.map((e) => [e.unsolicited === true, e.origin || '']), [[false, ''], [true, 'peer']],
    'the first comes in the turn the user began, the second begins a turn of its own');
  const items = page(events);
  const said = items.filter((i) => i.kind === 'user' && i.sender).map((i) => [i.sender.title, i.text]);
  assert.deepStrictEqual(said, [[P.SENDER.name, P.MID], [P.SENDER.name, P.IDLE]], "the page draws each as the sender's, with the words inside the envelope only");
  assert.ok(replyOf(events).includes(P.MID_REPLY) && replyOf(events).endsWith(P.IDLE_REPLY), replyOf(events));
});
