// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question (AskUserQuestion) that waited when its conversation closed with no conversation host to keep
 * it, as Claude Code's panel has it: closing the conversation does not answer the question for the user, nor interrupt
 * the turn, and the program is stopped with the call left without a result (src/engines/claude/conversation.js dispose,
 * chat/src/host/session-manager.js detach); read again from the transcript, a question at its end with no result waits
 * for an answer again, one the user answered since with a message in the panel's words is that message's answer
 * (history.js); answered on its card, the answer goes as such a message and starts a turn (respondQuestion); the words
 * are the panel's (question-answer.js earlierMessage, earlierAnswers). The program is a stand-in in this process.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = 'fa4efa4e-0000-4000-8000-00000000e301';

/* A spawn that starts a stand-in program in this process, as in 96zzz-engine-claude-question-answer.js: api.next(pred)
   resolves with the next message the conversation writes that `pred` takes, api.out(msg) writes a line to the
   conversation; `log` gets every message written to the program, and whether it was killed or its input ended. */
function scripted(script, log) {
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51300;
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
        log.push(m);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub) answer(m.request_id, {});
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { log.push({ ended: true }); c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { log.push({ killed: true }); c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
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
  const SM = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  const questions = [
    { question: 'Which file name?', header: 'Name', multiSelect: false, options: [{ label: 'notes.txt', description: 'Plain notes' }, { label: 'todo.txt' }] },
    { question: 'Which checks?', header: 'Checks', multiSelect: true, options: [{ label: 'lint' }, { label: 'tests' }] },
  ];
  const both = { 'Which file name?': 'notes.txt', 'Which checks?': 'lint, tests' };

  /* ---------- the panel's words ---------- */
  const many = 'Answering your earlier questions:\n- "Which file name?": notes.txt\n- "Which checks?": lint, tests';
  const one = 'Answering your earlier question "Which file name?": notes.txt';
  eq([QA.earlierMessage(questions, both), QA.earlierMessage(questions, { 'Which file name?': 'notes.txt' })], [many, one],
    'answers to an earlier question go in the words of Claude Code\'s panel, a line each for several');
  eq([QA.earlierAnswers(many, questions), QA.earlierAnswers(one, questions), QA.earlierAnswers('Notes, please.', questions)],
    [both, { 'Which file name?': 'notes.txt' }, null], 'and read back as the answers they give, any other words as none');

  /* ---------- read again from the transcript ---------- */
  const config = tmp('claude-earlier-config');
  const cwd = tmp('claude-earlier-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  let at = Date.parse('2026-12-15T10:00:00.000Z');
  let n = 0;
  const uuid = () => `${String(++n).padStart(8, '0')}-6b6b-4c7c-8d8d-${String(n).padStart(12, '0')}`;
  const rec = (o) => JSON.stringify({ isSidechain: false, cwd, sessionId: SID, timestamp: new Date(at += 1000).toISOString(), uuid: uuid(), ...o });
  const typed = (words) => rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: words }] } });
  const said = (content, stop) => rec({ type: 'assistant', message: { id: `msg_${n}`, role: 'assistant', model: 'claude-fake-1', content, stop_reason: stop } });
  const call = (id) => said([{ type: 'tool_use', id, name: 'AskUserQuestion', input: { questions } }], 'tool_use');
  const dir = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${SID}.jsonl`);

  fs.writeFileSync(file, `${[typed('Go.'), call('toolu_e1')].join('\n')}\n`);
  let evs = await H.historyOf(file);
  const waits = evs.filter((e) => e.type === 'question');
  eq(waits.map((e) => [e.requestId, e.toolId, e.settled, e.blocking, e.earlier]), [['ask:toolu_e1', 'toolu_e1', undefined, false, true]],
    'a question at the transcript\'s end with no result waits for an answer again, on its own: no program waits on it');
  const s = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, Date.parse('2026-12-15T12:00:00.000Z'));
  const q = s.items.find((it) => it.kind === 'question');
  const callRow = s.items.find((it) => it.kind === 'tool' && it.name === 'AskUserQuestion');
  eq([!!q && q.decision, !!callRow && callRow.questionItem === (q && q.id), VM.head(s).status], [null, true, 'idle'],
    'the page draws it as its card in place of the call, and the conversation does not wait');

  fs.writeFileSync(file, `${[typed('Go.'), call('toolu_e2'), typed(many), said([{ type: 'text', text: 'Thanks.' }], 'end_turn')].join('\n')}\n`);
  evs = await H.historyOf(file);
  const settled = evs.filter((e) => e.type === 'question');
  const msgAt = evs.findIndex((e) => e.type === 'userMessage' && e.text === many);
  eq([settled.map((e) => [e.requestId, e.settled, e.answer]), evs.findIndex((e) => e.type === 'question') < msgAt],
    [[['ask:toolu_e2', 'accept', { q0: 'notes.txt', q1: ['lint', 'tests'] }]], true],
    'one the user answered since in the panel\'s words is answered with those answers, before that message');

  /* Stopped while the question waited, the program has written records of its own after the call, as Claude Code
     2.1.358 writes them: the last prompt, its request's route and its costs, none of them the user's message. */
  const own = [JSON.stringify({ type: 'last-prompt', lastPrompt: 'Go.', leafUuid: uuid(), sessionId: SID }),
    JSON.stringify({ type: 'api-request-route', provider: 'bedrock', credential: 'cloud', sessionId: SID }),
    JSON.stringify({ type: 'cost-state', sessionId: SID, startTime: at, totalCostUSD: 0.01, totalAPIDuration: 1200, totalAPIDurationWithoutRetries: 1200, totalDuration: 1500,
      totalToolDuration: 0, totalLinesAdded: 0, totalLinesRemoved: 0, hasUnknownModelCost: false, modelUsage: {} })];
  fs.writeFileSync(file, `${[typed('Go.'), call('toolu_e4'), ...own].join('\n')}\n`);
  evs = await H.historyOf(file);
  eq(evs.filter((e) => e.type === 'question').map((e) => [e.requestId, e.blocking, e.earlier, e.settled]), [['ask:toolu_e4', false, true, undefined]],
    'one followed only by the program\'s own records, as a stopped program leaves it, still waits for an answer again');

  /* ---------- answered on its card ---------- */
  fs.writeFileSync(file, `${[typed('Go.'), call('toolu_e3')].join('\n')}\n`);
  const log = [];
  const fake = scripted(async (api) => {
    const user = await api.next((x) => x.type === 'user');
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
    api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-e3', role: 'assistant', content: [{ type: 'text', text: 'Thanks.' }] }, parent_tool_use_id: null, session_id: SID });
    api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
  }, log);
  const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, sessionId: SID, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
  const got = [];
  c.on((ev) => got.push(ev));
  const shown = await c.history();
  const earlier = shown.find((e) => e.type === 'question' && e.earlier === true);
  eq(earlier && earlier.requestId, 'ask:toolu_e3', 'the conversation gives the question that waits again with its history');
  const ok = earlier ? c.respondQuestion(earlier.requestId, { action: 'accept', content: { q0: 'notes.txt', q1: ['lint', 'tests'] } }) : false;
  await withTimeout((async () => { while (!got.some((e) => e.type === 'turnEnd')) await pause(20); })(), 10000, 'the answer\'s turn');
  const sent = log.filter((m) => m.type === 'user').map((m) => m.message.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  const done = got.filter((e) => e.type === 'questionSettled').map(({ at: when, ...rest }) => rest);
  eq([ok, sent, done], [true, [many], [{ type: 'questionSettled', requestId: 'ask:toolu_e3', action: 'accept', answer: { q0: 'notes.txt', q1: ['lint', 'tests'] } }]],
    'answered on its card, the answers go as a message in the panel\'s words, which starts a turn, and the question settles with them');
  c.dispose();

  /* ---------- closed while it waits ---------- */
  const log2 = [];
  const asking = scripted(async (api) => {
    const user = await api.next((x) => x.type === 'user');
    api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
    api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
    api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-e4', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_e4', name: 'AskUserQuestion', input: { questions } }] }, parent_tool_use_id: null, session_id: SID });
    api.out({ type: 'control_request', request_id: 'cr-e4', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: 'toolu_e4' } });
  }, log2);
  const c2 = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: asking.spawn, program: async () => '/fake/claude', elsewhere: () => null, askedStopMs: 3000 });
  const got2 = [];
  c2.on((ev) => got2.push(ev));
  c2.send('Go.');
  await withTimeout((async () => { while (!got2.some((e) => e.type === 'question')) await pause(20); })(), 10000, 'the question');
  /* As the session list closes a conversation whose last tab closed with no host to keep it (session-manager.js). */
  const closeAborts = typeof SM.abortsOnClose === 'function' ? SM.abortsOnClose(c2) : null;
  c2.dispose();
  await pause(300);
  const answeredIt = log2.some((m) => m.type === 'control_response' && m.response && m.response.request_id === 'cr-e4');
  const interrupted = log2.some((m) => m.type === 'control_request' && m.request && m.request.subtype === 'interrupt');
  eq([answeredIt, interrupted, log2.some((m) => m.killed === true), closeAborts], [false, false, true, false],
    'closed while its question waits, the program is told no answer and no interrupt, and is stopped, as Claude Code\'s panel stops it; nor does the session list stop the turn first');
};
