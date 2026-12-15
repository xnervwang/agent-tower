// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a Codex conversation waits for the answer to questions the model asks with request_user_input_async, against
 * the stand-in app-server with test/fake-codex/ask-wait.js: while the turn that asked runs it is working, not waiting,
 * and the answer from Codex's card goes into that turn once; from the end of a turn that leaves them unanswered,
 * however it ended, it waits until the user's next message; and a conversation read again, its replay ending inside
 * the turn that asked, does not wait yet.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'ask-wait.js'), path.join(root, 'test', 'fake-codex', 'modes.js')].join(path.delimiter);
  const F = require(path.join(root, 'test', 'fake-codex', 'ask-wait.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { historyEvents } = require(path.join(dir, 'mapper.js'));
  const { markAsks } = require(path.join(dir, 'conversation.js'));
  const A = require(path.join(dir, 'async-answers.js'));
  const log = path.join(tmp('codex-ask-wait-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-ask-wait-state'), 'state.json');
  require('fs').writeFileSync(state, '{}');
  const requests = (method) => readJsonLines(log).filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const reply = (itemId, answer) => `${A.OPEN}\n${JSON.stringify([{ questionItemId: A.questionItemId(itemId, 0), question: 'Which color?', answer }])}\n${A.CLOSE}`;
  const said = (id, text) => ({ type: 'agentMessage', id, text, phase: 'final_answer' });
  const asksOf = (evs) => evs.filter((e) => e.type === 'other' && e.kind === 'agentMessage');
  const waitingOf = (c) => [c.status, c.waitingKind];

  /* A replay, without the app-server. */
  {
    const thread = { id: 'th', cwd: '/w', turns: [
      { id: 't1', status: 'completed', items: [F.userItem('u1', 'ask and wait'), F.asksItem('a1'), F.userItem('s1', reply('a1', 'Red')), said('m1', 'Got Red.')] },
      { id: 't2', status: 'completed', items: [F.userItem('u2', 'ask and end'), F.asksItem('a2')] },
      { id: 't3', status: 'completed', items: [F.userItem('u3', 'B'), said('m3', 'Got B.')] },
      { id: 't4', status: 'interrupted', items: [F.userItem('u4', 'ask and wait'), F.asksItem('a4')] },
      { id: 't5', status: 'inProgress', items: [F.userItem('u5', 'ask and wait'), F.asksItem('a5')] },
    ] };
    const r = markAsks(historyEvents(thread));
    eq(r.events.filter((e) => e.type === 'turnEnd').map((e) => [e.turnId, e.waitingFor || null]), [['t1', null], ['t2', 'question'], ['t3', null], ['t4', 'question']],
      'a replay waits on questions from the end of the turn that left them unanswered, stopped or not, until the user\'s next message');
    eq([r.open, r.asked], [false, true], 'and, ending inside the turn that asked, does not wait on them yet: they are asked of that turn');
  }

  const engine = createEngine({
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state } }],
    env: process.env,
  });
  try {
    /* Asked while the turn runs: working, and the card's answer goes into the turn once. */
    const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    const done = conv.send('ask and wait');
    const asked = await until(() => asksOf(evs)[0]);
    eq(waitingOf(conv), ['working', ''], 'while the turn that asked runs the conversation is working, not waiting for an answer');
    await conv.answerQuestions(asked && asked.detail.itemId, [{ index: 0, question: 'Which color?', answer: 'Red' }]);
    const end = await done;
    eq([end && end.waitingFor, ...waitingOf(conv)], [undefined, 'idle', ''], 'the turn ends with the answer and nothing waits');
    eq([requests('turn/steer').length, requests('thread/queue/add').length, requests('turn/start').length, evs.filter((e) => e.type === 'text').map((e) => e.delta).join('|')],
      [1, 0, 1, 'Got Red.'], 'the model has the answer once, steered into the turn that asked, never queued');

    /* The turn ends with them unanswered: waiting until an answer comes. */
    const end2 = await conv.send('ask and end');
    eq([end2 && end2.waitingFor, ...waitingOf(conv)], ['question', 'waiting', 'question'], 'a turn that ends with its questions unanswered leaves the conversation waiting for them');
    const item2 = asksOf(evs).pop().detail.itemId;
    const before = evs.length;
    await conv.answerQuestions(item2, [{ index: 0, question: 'Which color?', answer: 'Blue' }]);
    await until(() => evs.slice(before).some((e) => e.type === 'turnEnd'));
    eq(waitingOf(conv), ['idle', ''], 'the answer from the card, as a turn of its own, ends the wait');

    /* Stopped while the model waits for the answer. */
    const done3 = conv.send('ask and wait');
    const n3 = asksOf(evs).length;
    await until(() => asksOf(evs).length > n3);
    eq(waitingOf(conv), ['working', ''], 'asked again while that turn runs: working');
    await conv.abort();
    const end3 = await done3;
    eq([end3 && end3.reason, end3 && end3.waitingFor, ...waitingOf(conv)], ['aborted', 'question', 'waiting', 'question'], 'a turn stopped while its questions wait leaves them to the next message');
    const end4 = await conv.send('B');
    eq([end4 && end4.waitingFor, ...waitingOf(conv)], [undefined, 'idle', ''], 'which ends the wait');
    const id1 = conv.id;
    conv.dispose();
    const again = await engine.session(id1, { cwd: '/w' });
    await again.history();
    eq(waitingOf(again), ['idle', ''], 'read again, that conversation waits for nothing');
    again.dispose();

    /* Read again while the turn that asked still runs. */
    const run = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const evs5 = [];
    run.on((ev) => evs5.push(ev));
    run.send('ask and wait').catch(() => {});
    await until(() => asksOf(evs5)[0]);
    const id2 = run.id;
    run.dispose();
    const reopened = await engine.session(id2, { cwd: '/w' });
    const h = await reopened.history();
    eq([asksOf(h).length, ...waitingOf(reopened)], [1, 'idle', ''],
      'a conversation read again while the turn that asked runs shows the questions and does not wait for the next message');
    reopened.dispose();
  } catch (e) { bad(`waiting for questions threw: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
};
