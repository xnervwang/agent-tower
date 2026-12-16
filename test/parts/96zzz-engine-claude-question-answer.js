// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The answer of a Claude Code question (AskUserQuestion) kept with it: the questionSettled of an answered question
 * carries the answer the page gave, by field, and one declined or cancelled none (src/engines/claude/conversation.js
 * respondQuestion); a replay of the transcript (history.js) gives an answered call's question settled, with the
 * answers the transcript's account of the call keeps in the same fields (question-answer.js); and the chat page ticks
 * those answers in the question's row either way (chat/src/ui/view-model.js, chat/media/asks.js answeredInput). The
 * program is a stand-in in this process, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7d1e5c3a-2b4f-4a6e-8c9d-0e1f2a3b4c5d';

/* A spawn that starts a stand-in program in this process; `script(api)` runs once per start, as in
   96y-engine-claude-asks.js: api.next(pred) resolves with the next message the conversation writes that `pred` takes,
   api.out(msg) writes a line to the conversation. A control request the script does not take is answered with success. */
function scripted(script) {
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51000;
    const seen = [], waiting = [];
    const api = {
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const answer = (id, response) => api.out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub) answer(m.request_id, {});
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    Promise.resolve().then(() => script(api, args)).catch(() => {});
    return c;
  };
  return { spawn };
}

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const QA = require(path.join(root, 'src', 'engines', 'claude', 'question-answer.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const A = require(path.join(root, 'chat', 'media', 'asks.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const without = ({ at, ...rest }) => rest;

  const questions = [
    { question: 'Which file name?', header: 'Name', multiSelect: false, options: [{ label: 'notes.txt', description: 'Plain notes' }, { label: 'todo.txt', description: 'A list of tasks' }] },
    { question: 'Which checks?', header: 'Checks', multiSelect: true, options: [{ label: 'lint', description: 'Style only' }, { label: 'tests' }] },
  ];

  /* What the page's question row shows filled in, as chat.js builds its boxes from the item's fields and fills them
     (A.answeredInput): the option ticked of each field, `<key>=<option>`, its Other row as `<key>=Other`, and the words
     in an Other box as `<other key>:<words>`. */
  const ticks = (item) => {
    const rid = item.requestId;
    const name = (k) => `${rid}:${k}`;
    const shown = [];
    for (const f of item.fields) {
      const type = f.type === 'choice' ? 'radio' : 'checkbox';
      for (const o of f.options || []) if (A.answeredInput({ name: name(f.key), type, value: o.value, dataset: {} }, item.answer, rid).checked) shown.push(`${f.key}=${o.value}`);
      if (!f.otherKey) continue;
      if (A.answeredInput({ name: name(f.key), type, value: '', dataset: { other: f.otherKey } }, item.answer, rid).checked) shown.push(`${f.key}=Other`);
      const words = A.answeredInput({ name: name(f.otherKey), type: 'text', value: '', dataset: {} }, item.answer, rid).value;
      if (words) shown.push(`${f.otherKey}:${words}`);
    }
    return shown;
  };
  const page = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => Date.parse('2026-12-15T12:00:00.000Z'));

  /* ---------- while it runs ---------- */
  const config = tmp('claude-qa-config');
  const cwd = tmp('claude-qa-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  /* One turn whose only call is AskUserQuestion, answered with `answer`; its events and what the program was told. */
  const askTurn = async (answer) => {
    let response = null;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-q1', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-q1', name: 'AskUserQuestion', input: { questions } }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'control_request', request_id: 'cr-q1', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: 'tu-q1' } });
      const got = await api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-q1');
      response = got.response.response;
      const allowed = response.behavior === 'allow';
      api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-q1', content: allowed ? 'answered' : String(response.message || ''), ...(allowed ? {} : { is_error: true }) }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    });
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'question') c.respondQuestion(ev.requestId, answer); });
    await withTimeout(c.send('Go.'), 10000, 'the question turn');
    c.dispose();
    return { evs, response, settled: evs.filter((e) => e.type === 'questionSettled').map(without) };
  };

  const picked = { q0: 'todo.txt', q0_custom: '', q1: ['lint', 'tests'] };
  const own = { q0: '', q0_custom: 'ideas.md', q1: ['lint'], q1_custom: 'types' };
  {
    const r = await askTurn({ action: 'accept', content: picked });
    eq(r.settled, [{ type: 'questionSettled', requestId: 'cr-q1', action: 'accept', answer: picked }],
      'an answered question\'s questionSettled carries the answer the page gave, by field');
    const q = page(r.evs).items.find((it) => it.kind === 'question');
    eq([q && q.decision, q && ticks(q)], ['answered', ['q0=todo.txt', 'q1=lint', 'q1=tests']],
      'a page drawn again from those events ticks the options chosen, one for a question with one answer and each for one with several');
    eq(QA.answerOf(questions, { questions, answers: r.response.updatedInput.answers }), { q0: 'todo.txt', q1: ['lint', 'tests'] },
      'what the program is told reads back as the same choices');
  }
  {
    const r = await askTurn({ action: 'accept', content: own });
    eq([r.settled.map((e) => e.answer), r.response.updatedInput.answers],
      [[own], { 'Which file name?': 'ideas.md', 'Which checks?': 'lint, types' }],
      'an answer of the user\'s own (Other) goes with the settling as the page gave it, beside what the program is told');
    const q = page(r.evs).items.find((it) => it.kind === 'question');
    eq(ticks(q), ['q0=Other', 'q0_custom:ideas.md', 'q1=lint', 'q1=Other', 'q1_custom:types'],
      'its row ticks Other with the words in its box, and beside the options chosen of a question with several answers');
    eq(QA.answerOf(questions, { questions, answers: r.response.updatedInput.answers }), { q0_custom: 'ideas.md', q1: ['lint'], q1_custom: 'types' },
      'what the program is told reads back as the user\'s own words and the choices beside them');
  }
  {
    const declined = await askTurn({ action: 'decline' });
    const cancelled = await askTurn({ action: 'cancel' });
    eq([declined.settled, cancelled.settled, declined.response.behavior, cancelled.response.behavior],
      [[{ type: 'questionSettled', requestId: 'cr-q1', action: 'decline' }], [{ type: 'questionSettled', requestId: 'cr-q1', action: 'cancel' }], 'deny', 'deny'],
      'a question declined or cancelled settles with no answer');
  }

  /* ---------- the answers the transcript keeps ---------- */
  {
    const style = [{ question: 'Which checks?', multiSelect: true, options: [{ label: 'lint' }, { label: 'lint, style' }, { label: 'tests' }] }];
    eq([QA.answerOf(style, { answers: { 'Which checks?': 'lint, style, tests, my own' } }), QA.answerOf(style, { answers: { 'Which checks?': 'lint, tests' } }),
      QA.answerOf(style, { answers: { 'Which checks?': 'none of these' } })],
    [{ q0: ['lint, style', 'tests'], q0_custom: 'my own' }, { q0: ['lint', 'tests'] }, { q0: [], q0_custom: 'none of these' }],
    'a question with several answers takes the options its answer starts with, the longest first, and the rest as the user\'s own');
    eq([QA.answerOf(questions, { answers: { 'Which file name?': '(notes only)', 'Which checks?': 'tests' } }),
      QA.answerOf(questions, { answers: {}, response: 'Let us talk about it first.' }), QA.answerOf(questions, { answers: { 'Something else?': 'yes' } }),
      QA.answerOf(questions, 'Error: the user declined'), QA.answerOf(questions, null)],
    [{ q1: ['tests'] }, null, null, null, null],
    'a question answered with notes only, an account where the user replied in words instead, answers to other questions and no account give nothing');
  }

  /* ---------- read again from the transcript ---------- */
  const tdir = tmp('claude-qa-replay');
  let at = Date.parse('2026-12-15T10:00:00.000Z');
  let n = 0;
  const uuid = () => `${String(++n).padStart(8, '0')}-6b6b-4c7c-8d8d-${String(n).padStart(12, '0')}`;
  const rec = (o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: SID, timestamp: new Date(at += 1000).toISOString(), uuid: uuid(), ...o });
  const typed = (words) => rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: words }] } });
  const said = (content, stop) => rec({ type: 'assistant', message: { id: `msg_${n}`, role: 'assistant', model: 'claude-fake-1', content, stop_reason: stop } });
  const call = (id, qs) => said([{ type: 'tool_use', id, name: 'AskUserQuestion', input: { questions: qs } }], 'tool_use');
  const answered = (id, content, account, isError) => rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...(isError ? { is_error: true } : {}) }] }, toolUseResult: account });
  const turn = (words, id, qs, content, account, isError) => [typed(words), call(id, qs), answered(id, content, account, isError), said([{ type: 'text', text: 'Done.' }], 'end_turn')];
  const lines = [
    ...turn('First.', 'toolu_qa1', questions, 'Your questions have been answered: "Which file name?"="ideas.md", "Which checks?"="lint, types". You can now continue with these answers in mind.',
      { questions, answers: { 'Which file name?': 'ideas.md', 'Which checks?': 'lint, types' } }),
    ...turn('Second.', 'toolu_qa2', questions, 'The user declined to answer.', 'Error: The user declined to answer.', true),
    ...turn('Third.', 'toolu_qa3', questions, 'The user did not answer the questions.', { questions, answers: {}, response: 'Let us talk about it first.' }),
    ...turn('Fourth.', 'toolu_qa4', questions, 'The user answered: "Which file name?"="notes.txt", "Which checks?"="tests". Read the answers carefully.',
      { questions, answers: { 'Which file name?': 'notes.txt', 'Which checks?': 'tests' } }),
  ];
  const file = path.join(tdir, `${SID}.jsonl`);
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  const evs = await H.historyOf(file);
  const asked = evs.filter((e) => e.type === 'question');
  eq(asked.map((e) => [e.requestId, e.toolId, e.settled, e.answer, e.message]),
    [['ask:toolu_qa1', 'toolu_qa1', 'accept', { q0_custom: 'ideas.md', q1: ['lint'], q1_custom: 'types' }, 'Which file name?\nWhich checks?'],
      ['ask:toolu_qa4', 'toolu_qa4', 'accept', { q0: 'notes.txt', q1: ['tests'] }, 'Which file name?\nWhich checks?']],
    'a replay gives an answered AskUserQuestion call its question, settled with the answers the transcript keeps, and a declined one or one answered in words instead none');
  const where = (type, id) => evs.findIndex((e) => e.type === type && (e.id === id || e.toolId === id));
  const callAt = evs.find((e) => e.type === 'toolCall' && e.id === 'toolu_qa1').at;
  eq([where('toolCall', 'toolu_qa1') < where('question', 'toolu_qa1'), where('question', 'toolu_qa1') < where('toolResult', 'toolu_qa1'), asked[0].at === callAt,
    JSON.stringify(asked[0].schema) === JSON.stringify(QA.questionForm({ questions }).schema)],
  [true, true, true, true], 'the question comes between its call and its result, at the time of the call, with the form it was asked with');
  {
    const s = page(evs);
    const rows = s.items.filter((it) => it.kind === 'question');
    const calls = s.items.filter((it) => it.kind === 'tool' && it.name === 'AskUserQuestion');
    eq(rows.map((q) => [q.decision, ticks(q)]),
      [['answered', ['q0=Other', 'q0_custom:ideas.md', 'q1=lint', 'q1=Other', 'q1_custom:types']], ['answered', ['q0=notes.txt', 'q1=tests']]],
      'a page drawn from the replay ticks the answers given, as the page did while the conversation ran');
    eq(calls.map((c) => [c.toolId, !!c.questionItem]), [['toolu_qa1', true], ['toolu_qa2', false], ['toolu_qa3', false], ['toolu_qa4', true]],
      'an answered question is drawn in the place of its call, and a call with no answers kept stays a call');
    eq(rows[0].doneAt, evs.find((e) => e.type === 'toolResult' && e.id === 'toolu_qa1').at, 'its row ends when its result came');
  }
};
