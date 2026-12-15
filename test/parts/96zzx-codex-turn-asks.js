// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the questions the model asks with request_user_input_async are given while the turn that asked runs, once it has
 * ended without an answer, and when the conversation is read again (src/engines/codex/turn-asks.js), against the
 * stand-in app-server with test/fake-codex/turn-asks.js: while the turn runs their row is answered into it ('turn',
 * running), never left to the next message; a reply that names them answers them ('answered'); a turn that ends with
 * them unanswered leaves them to the next message ('message') just before its turnEnd; a replay gives each row as its
 * turns leave it, and a conversation opened while the turn that asked still runs moves the replayed row on as that
 * turn ends or a reply comes.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'turn-asks.js'), path.join(root, 'test', 'fake-codex', 'modes.js')].join(path.delimiter);
  const F = require(path.join(root, 'test', 'fake-codex', 'turn-asks.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { historyEvents, createLiveMapper } = require(path.join(dir, 'mapper.js'));
  const { markAsks } = require(path.join(dir, 'conversation.js'));
  const A = require(path.join(dir, 'async-answers.js'));
  const log = path.join(tmp('codex-turn-asks-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-turn-asks-state'), 'state.json');
  require('fs').writeFileSync(state, '{}');
  const requests = (method) => readJsonLines(log).filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const reply = (itemId, answer) => `${A.OPEN}\n${JSON.stringify([{ questionItemId: A.questionItemId(itemId, 0), question: 'Which color?', answer }])}\n${A.CLOSE}`;
  const said = (id, text) => ({ type: 'agentMessage', id, text, phase: 'final_answer' });
  const asksOf = (evs, itemId) => evs.filter((e) => e.type === 'other' && e.kind === 'agentMessage' && (!itemId || (e.detail && e.detail.itemId === itemId)));
  const states = (list) => list.map((e) => [e.answer, e.status]);
  const RED = [{ index: 0, question: 'Which color?', answer: 'Red' }];

  /* A replay, without the app-server: each row as its turns leave it. */
  {
    const thread = { id: 'th', cwd: '/w', turns: [
      { id: 't1', status: 'completed', items: [F.userItem('u1', 'ask and wait'), F.asksItem('a1'), F.userItem('s1', reply('a1', 'Red')), said('m1', 'Got Red.')] },
      { id: 't2', status: 'completed', items: [F.userItem('u2', 'ask and end'), F.asksItem('a2')] },
      { id: 't3', status: 'completed', items: [F.userItem('u3', 'B'), said('m3', 'Got B.')] },
      { id: 't4', status: 'completed', items: [F.userItem('u4', 'ask and end'), F.asksItem('a4')] },
      { id: 't5', status: 'completed', items: [F.userItem('u5', reply('a4', 'Blue')), said('m5', 'Got Blue.')] },
      { id: 't6', status: 'completed', items: [F.userItem('u6', 'ask and wait'), F.asksItem('a6'), F.userItem('s6', 'Green'), said('m6', 'Got Green.')] },
      { id: 't7', status: 'interrupted', items: [F.userItem('u7', 'ask and wait'), F.asksItem('a7')] },
      { id: 't8', status: 'inProgress', items: [F.userItem('u8', 'ask and wait'), F.asksItem('a8')] },
    ] };
    const evs = historyEvents(thread);
    eq(asksOf(evs).map((e) => [e.detail.itemId, e.turnId, e.answer, e.status]),
      [['a1', 't1', 'answered', 'done'], ['a2', 't2', 'message', 'done'], ['a4', 't4', 'answered', 'done'], ['a6', 't6', 'answered', 'done'],
        ['a7', 't7', 'message', 'done'], ['a8', 't8', 'turn', 'running']],
      'a replay gives questions answered by a reply as answered, wherever the reply is; those of a turn that ended unanswered as left to the next message; those a message of the user\'s followed in their turn as answered; and those of a turn still in progress as asked of that turn');
    const marked = markAsks(evs);
    eq([marked.events.filter((e) => e.type === 'turnEnd').map((e) => [e.turnId, e.waitingFor || null]), marked.open],
      [[['t1', null], ['t2', 'question'], ['t3', null], ['t4', 'question'], ['t5', null], ['t6', null], ['t7', 'question']], false],
      'and the conversation read again waits on none of them: not on those still asked of the turn in progress');

    /* The live mapper of a conversation opened while t8 runs takes its replayed row and moves it on. */
    const row = asksOf(evs, 'a8')[0];
    const out = [];
    const m = createLiveMapper((ev) => out.push(ev));
    if (!m.asks) bad('the live mapper keeps no questions that a replay leaves waiting');
    else {
      m.asks.note(row);
      m.handle('turn/completed', { threadId: 'th', turn: { id: 't8', status: 'completed', items: [], error: null } });
      eq(out.map((e) => (e.type === 'other' ? ['row', e.id, e.answer, e.status] : [e.type, e.turnId])), [['row', 'questions:a8', 'message', 'done'], ['turnEnd', 't8']],
        'a turn read back as in progress that then ends live leaves its questions to the next message, just before its turnEnd');
      const out2 = [];
      const m2 = createLiveMapper((ev) => out2.push(ev));
      m2.asks.note(row);
      m2.handle('item/completed', { threadId: 'th', turnId: 't8', item: F.userItem('s8', reply('a8', 'Green')) });
      m2.handle('turn/completed', { threadId: 'th', turn: { id: 't8', status: 'completed', items: [], error: null } });
      m2.asks.note(row);
      m2.handle('turn/completed', { threadId: 'th', turn: { id: 't9', status: 'completed', items: [], error: null } });
      eq(out2.filter((e) => e.type === 'other').map((e) => [e.id, e.answer, e.status]), [['questions:a8', 'answered', 'done']],
        'a reply that comes live answers the questions read back, and a replay read before Codex kept it does not ask them again');
    }
  }

  const engine = createEngine({
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state } }],
    env: process.env,
  });
  try {
    /* Asked while the turn runs: answered into it, from the card, once. */
    const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    const done = conv.send('ask and wait');
    const asked = await until(() => asksOf(evs)[0]);
    const turnId = (evs.find((e) => e.type === 'turnStart') || {}).turnId;
    eq([asked && asked.answer, asked && asked.status, asked && asked.turnId === turnId, conv.status],
      ['turn', 'running', true, 'working'], 'questions asked while their turn runs are asked of that turn, not left to the next message');
    const itemId = asked && asked.detail && asked.detail.itemId;
    await conv.answerQuestions(itemId, RED);
    const end = await done;
    eq(states(asksOf(evs, itemId)), [['turn', 'running'], ['answered', 'done']], 'the answer from the card answers them, and nothing leaves them to the next message');
    eq([end && end.reason, end && end.waitingFor, conv.status], ['endTurn', undefined, 'idle'], 'the turn ends with the answer and nothing waits');
    eq([requests('turn/steer').length, requests('thread/queue/add').length, requests('turn/start').length, evs.filter((e) => e.type === 'text').map((e) => e.delta).join('|')],
      [1, 0, 1, 'Got Red.'], 'the model has the answer once, steered into the turn, never queued');

    /* The turn ends with them unanswered: left to the next message, before its end; the card's answers still go. */
    const before = evs.length;
    const end2 = await conv.send('ask and end');
    const tail = evs.slice(before);
    const asked2 = asksOf(tail)[0];
    const item2 = asked2 && asked2.detail.itemId;
    const iEnd = tail.findIndex((e) => e.type === 'turnEnd');
    const iLeft = tail.findIndex((e) => e.type === 'other' && e.answer === 'message');
    eq([states(asksOf(tail, item2)), iLeft >= 0 && iLeft < iEnd, end2 && end2.waitingFor, conv.status, conv.waitingKind],
      [[['turn', 'running'], ['message', 'done']], true, 'question', 'waiting', 'question'],
      'a turn that ends with its questions unanswered leaves them to the next message just before its turnEnd, and the conversation waits for them');
    const before3 = evs.length;
    await conv.answerQuestions(item2, [{ index: 0, question: 'Which color?', answer: 'Blue' }]);
    await until(() => evs.slice(before3).some((e) => e.type === 'turnEnd'));
    const starts = requests('turn/start');
    eq([states(asksOf(evs.slice(before3), item2)), starts[starts.length - 1].turnTrigger, conv.status],
      [[['answered', 'done']], 'send_user_message_async_question', 'idle'], 'answers from the card after that turn go as a turn of their own and answer them');

    /* Stopped while the model waits for the answer: left to the next message too. */
    const before4 = evs.length;
    const done4 = conv.send('ask and wait');
    const asked4 = await until(() => asksOf(evs.slice(before4))[0]);
    await conv.abort();
    const end4 = await done4;
    eq([states(asksOf(evs.slice(before4), asked4 && asked4.detail.itemId)), end4 && end4.reason, end4 && end4.waitingFor, conv.status],
      [[['turn', 'running'], ['message', 'done']], 'aborted', 'question', 'waiting'], 'a turn stopped while its questions wait leaves them to the next message');
    const end5 = await conv.send('B');
    eq([end5 && end5.waitingFor, conv.status, asksOf(evs.slice(before4)).length], [undefined, 'idle', 2], 'the next message answers them, and the row is not given again');

    /* Read again: no row asked of a turn, none left waiting that a reply or a message answered. */
    const threadId = conv.id;
    conv.dispose();
    const again = await engine.session(threadId, { cwd: '/w' });
    const history = await again.history();
    eq(states(asksOf(history)), [['answered', 'done'], ['answered', 'done'], ['message', 'done']],
      'the conversation read again gives the questions answered from the card as answered and the stopped one as left to the message that then came');
    eq([again.status, again.waitingKind], ['idle', ''], 'and waits for nothing');
    again.dispose();

    /* Opened again while the turn that asked still runs. */
    const run = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const evs6 = [];
    run.on((ev) => evs6.push(ev));
    run.send('ask and wait').catch(() => {});
    await until(() => asksOf(evs6)[0]);
    const runId = run.id;
    run.dispose();
    const reopened = await engine.session(runId, { cwd: '/w' });
    const h6 = await reopened.history();
    eq([states(asksOf(h6)), reopened.status === 'waiting'], [[['turn', 'running']], false],
      'a conversation opened while the turn that asked runs reads them as asked of that turn, and does not wait on the next message');
    reopened.dispose();
  } catch (e) { bad(`questions of the turn threw: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
};
