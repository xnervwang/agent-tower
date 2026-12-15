// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The answers to questions the model asks with request_user_input_async in plan mode, as Codex's panel sends them
 * (src/engines/codex/async-answers.js), against the stand-in app-server with test/fake-codex/xrc-ask.js and
 * test/fake-codex/modes.js: while the turn that asked still runs, answerQuestions() steers the reply into it
 * (turn/steer, never Codex's queue) and the turn goes on with the answer; once that turn is over, the reply starts a
 * turn of trigger send_user_message_async_question; the reply's text is Codex's panel's, and the page is given the
 * questions and their answers instead of it, live and when the conversation is read again.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'xrc-ask.js'), path.join(root, 'test', 'fake-codex', 'modes.js')].join(path.delimiter);
  const { createEngine } = require(path.join(dir, 'index.js'));
  const A = require(path.join(dir, 'async-answers.js'));
  const log = path.join(tmp('codex-xrc-ask-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-xrc-ask-state'), 'state.json');
  require('fs').writeFileSync(state, '{}');
  const requests = (method) => readJsonLines(log).filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const textOf = (p) => ((p && p.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  const reply = (itemId, answer) => `${A.OPEN}\n${JSON.stringify([{ questionItemId: JSON.stringify(['request_user_input_async', itemId, 0]), question: 'Which color?', answer }])}\n${A.CLOSE}`;

  /* The reply's text and how a message reads back, without the app-server. */
  eq(A.replyPrompt([{ questionItemId: A.questionItemId('m1', 0), question: 'Which color?', answer: 'Red' }]),
    '<send_user_message_question_reply>\n[{"questionItemId":"[\\"request_user_input_async\\",\\"m1\\",0]","question":"Which color?","answer":"Red"}]\n</send_user_message_question_reply>',
    'the answers go as Codex\'s panel writes them: the JSON list between the reply\'s tags, each question named by its message and place');
  eq([A.answersOf('m1', [{ index: 0, question: 'A?', answer: '  x ' }, { index: 1, question: 'B?', answer: '' }, { index: 0, question: 'A?', answer: 'y' }]).map((a) => [a.questionItemId, a.answer]),
    A.answersOf('m1', [{ index: -1, question: 'A?', answer: 'x' }])], [[[A.questionItemId('m1', 0), 'x']], []],
  'a question without words and one given twice are left out, and the answer is trimmed');
  eq([A.replyShown(reply('m1', 'Red')), A.replyShown(`${A.OPEN}\n{"questionItemId":"q","question":"Size?","answer":"Large"}\n${A.CLOSE}`),
    A.replyShown('Red'), A.replyShown(`${A.OPEN}\nnot json\n${A.CLOSE}`)],
  [{ text: 'Which color?\nRed', questionReply: [{ question: 'Which color?', answer: 'Red' }] },
    { text: 'Size?\nLarge', questionReply: [{ question: 'Size?', answer: 'Large' }] }, null, null],
  'a reply reads back as each question over its answer, one answer alone too; any other message is not one');

  const engine = createEngine({
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state } }],
    env: process.env,
  });
  try {
    /* Plan mode, the turn that asked still running: the answer is steered into it. */
    const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await conv.setOption('collaborationMode', 'plan');
    const done = conv.send('ask and wait');
    const asked = await until(() => evs.find((e) => e.type === 'other' && e.kind === 'agentMessage'));
    eq([asked && asked.detail && asked.detail.questions, conv.status, typeof conv.answerQuestions], [[{ id: 'q0', title: 'Which color?', options: ['Red', 'Green', 'Blue'] }], 'working', 'function'],
      'the model asked while its turn goes on, and the conversation can answer it');
    const itemId = asked && asked.detail && asked.detail.itemId;
    eq(/^ask-turn-/.test(String(itemId)), true, 'the questions\' row names their message');
    const startMode = requests('turn/start').map((p) => p.collaborationMode && p.collaborationMode.mode);
    eq(startMode, ['plan'], 'the turn that asked ran in plan mode');
    const handed = await conv.answerQuestions(itemId, [{ index: 0, question: 'Which color?', answer: 'Red' }]);
    const end = await done;
    const steers = requests('turn/steer');
    eq([handed, steers.length, textOf(steers[0]), !!(steers[0] && steers[0].clientUserMessageId)], [true, 1, reply(itemId, 'Red'), true],
      'the answer is steered into the turn that asked at once, in the reply Codex\'s panel sends');
    eq([requests('thread/queue/add').length, requests('turn/start').length], [0, 1], 'it is not queued, and starts no turn of its own');
    eq(end && end.reason, 'endTurn', 'the turn that asked goes on with it and ends');
    const said = evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
    eq(said, 'Got Red.', 'the model has the answer within the same turn');
    const shown = evs.filter((e) => e.type === 'userMessage').map((e) => ({ text: e.text, questionReply: e.questionReply }));
    eq(shown, [{ text: 'ask and wait', questionReply: undefined }, { text: 'Which color?\nRed', questionReply: [{ question: 'Which color?', answer: 'Red' }] }],
      'the page is given the question and its answer, once, not the reply\'s text');
    eq([conv.status, conv.waitingKind], ['idle', ''], 'and nothing waits any more');
    eq([await conv.answerQuestions(itemId, [{ index: 0, question: 'Which color?', answer: '  ' }]), await conv.answerQuestions('', [{ index: 0, question: 'x', answer: 'y' }])], [false, false],
      'with no answer, or no message named, nothing is sent');

    /* The turn that asked is over: the answer starts a turn of Codex's trigger for it. */
    const ended = await conv.send('ask and end');
    const asked2 = evs.filter((e) => e.type === 'other' && e.kind === 'agentMessage').pop();
    eq([ended && ended.waitingFor, conv.status, conv.waitingKind], ['question', 'waiting', 'question'], 'a turn that ends after asking leaves the conversation waiting for the answer');
    const steersBefore = requests('turn/steer').length;
    const before = evs.length;
    await conv.answerQuestions(asked2.detail.itemId, [{ index: 0, question: 'Which color?', answer: 'Blue' }]);
    const turnEnd = await until(() => evs.slice(before).find((e) => e.type === 'turnEnd'));
    const starts = requests('turn/start');
    const last = starts[starts.length - 1] || {};
    eq([requests('turn/steer').length - steersBefore, textOf(last), last.turnTrigger, turnEnd && turnEnd.reason, requests('thread/queue/add').length],
      [0, reply(asked2.detail.itemId, 'Blue'), 'send_user_message_async_question', 'endTurn', 0],
      'it starts a turn of trigger send_user_message_async_question with the reply, not queued');
    eq([evs.slice(before).filter((e) => e.type === 'userMessage').map((e) => e.text), conv.status], [['Which color?\nBlue'], 'idle'],
      'that message too is shown as the question and its answer, and the wait is over');

    /* Read again, each reply reads as the question and its answer. */
    const threadId = conv.id;
    conv.dispose();
    const again = await engine.session(threadId, { cwd: '/w' });
    const history = await again.history();
    eq(history.filter((e) => e.type === 'userMessage').map((e) => [e.text, !!e.questionReply]),
      [['ask and wait', false], ['Which color?\nRed', true], ['ask and end', false], ['Which color?\nBlue', true]],
      'a replay shows every reply as its question and answer');
    eq([again.status, again.waitingKind], ['idle', ''], 'and the conversation opened again waits for nothing');
    again.dispose();
  } catch (e) { bad(`async answers threw: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
};
