// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation gives a page for the program's questions to the user (src/engines/claude/
 * conversation.js and index.js): the plan card from the ExitPlanMode request when the call itself carries no input, as
 * Claude Code 2.1.346's does; comments on the plan that keep the model planning; AskUserQuestion's options with their
 * descriptions and an answer of the user's own; and a model's description in the model list. The program is a stand-in
 * in this process (scripted() below), with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/*
 * A spawn that starts a stand-in program in this process. `script(api)` runs once per start: api.next(pred) resolves with
 * the next message the conversation writes that `pred` accepts (control traffic included), api.out(msg) writes a line to
 * the conversation, api.args the arguments it was started with. A control request the script does not take is answered
 * with success.
 */
function scripted(script, { initialize = {}, refuse = [] } = {}) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 50000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args, seen,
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
        /* It runs in the mode it was started with, as the program does. */
        const asked = args.includes('--permission-mode') ? args[args.indexOf('--permission-mode') + 1] : 'default';
        if (sub === 'initialize') { answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: asked, ...initialize }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub === 'set_permission_mode') {
          if (refuse.includes(m.request.mode)) api.out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `${m.request.mode} is not available` } });
          else { answer(m.request_id, { mode: m.request.mode }); api.out({ type: 'system', subtype: 'status', status: null, permissionMode: m.request.mode, session_id: SID, uuid: `st-${seen.length}` }); }
        }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn, starts };
}


const SID = '4c3b2a19-0f8e-4d7c-9b6a-5e4d3c2b1a09';
const PLAN = '1. Write notes.txt.\n2. Read it back.\n';
const PLAN_FILE = '/home/someone/.claude/plans/a-made-up-plan.md';

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  let seq = 0;
  const asst = (content) => ({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${++seq}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: SID });
  const result = (tool, content, isError) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content, ...(isError ? { is_error: true } : {}) }] }, parent_tool_use_id: null, session_id: SID });
  const endTurn = { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-asks-config');
  const cwd = tmp('claude-asks-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const conversation = (fake, more = {}) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, ...more });

  /* One turn whose only call is `tool` with `callInput`, asked about with `askInput`; `answer(c, ev)` answers it. */
  const askTurn = async (tool, callInput, askInput, answer, perm = 'default') => {
    let response = null;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: perm, tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out(asst([{ type: 'tool_use', id: 'tu-a', name: tool, input: callInput }]));
      api.out({ type: 'control_request', request_id: 'cr-a', request: { subtype: 'can_use_tool', tool_name: tool, input: askInput, tool_use_id: 'tu-a' } });
      const got = await api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-a');
      response = got.response.response;
      api.out(result('tu-a', response.behavior === 'allow' ? 'ok' : String(response.message || ''), response.behavior !== 'allow'));
      api.out(endTurn);
    });
    const c = conversation(fake, { permissionMode: perm });
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'permission' || ev.type === 'question') answer(c, ev); });
    await withTimeout(c.send('Go.'), 10000, `the ${tool} turn`);
    c.dispose();
    return { evs, response };
  };

  /* The plan card, from the request, when the call carries none. */
  {
    const r = await askTurn('ExitPlanMode', {}, { plan: PLAN, planFilePath: PLAN_FILE }, (c, ev) => c.respondPermission(ev.requestId, 'deny'), 'plan');
    const cards = r.evs.filter((e) => e.type === 'other' && e.kind === 'plan');
    eq(cards.map((e) => [e.id, e.text, e.detail && e.detail.file]), [['plan:tu-a', PLAN, PLAN_FILE]],
      'an ExitPlanMode call with no input of its own has its plan card put from the request\'s plan, once');
    eq(r.evs.findIndex((e) => e.type === 'other' && e.kind === 'plan') < r.evs.findIndex((e) => e.type === 'permission'), true, 'the card comes before the request it belongs to');
  }
  {
    const r = await askTurn('ExitPlanMode', { plan: PLAN }, { plan: PLAN }, (c, ev) => c.respondPermission(ev.requestId, 'deny'), 'plan');
    eq(r.evs.filter((e) => e.type === 'other' && e.kind === 'plan').map((e) => e.id), ['plan:tu-a', 'plan:tu-a'],
      'a call that carries the plan itself still has its card under the same id, which a page draws once');
  }

  /* Comments on the plan alone keep the model planning without stopping the turn. */
  {
    const comments = 'Comments on the plan:\n[Re: "notes.txt"] Call it todo.txt';
    const r = await askTurn('ExitPlanMode', {}, { plan: PLAN }, (c, ev) => c.respondPermission(ev.requestId, 'deny', { message: comments }), 'plan');
    eq([r.response.behavior, r.response.message, r.response.interrupt], ['deny', `${C.PLAN_KEEP}\n\n${comments}`, false],
      'a denial with only comments on the plan sends them after the stay-in-plan-mode words, as Claude Code\'s card does, and the turn goes on');
  }
  {
    const r = await askTurn('ExitPlanMode', {}, { plan: PLAN }, (c, ev) => c.respondPermission(ev.requestId, 'deny', { message: 'Use two steps.' }), 'plan');
    eq([r.response.message, r.response.interrupt], [`${C.DECLINED_BECAUSE} Use two steps.`, false], 'a denial with the user\'s own words is still the rejection with a reason');
  }

  /* AskUserQuestion: the options' descriptions, and an answer of the user's own. */
  const questions = [
    { question: 'Which file name?', header: 'Name', multiSelect: false, options: [{ label: 'notes.txt', description: 'Plain notes' }, { label: 'todo.txt', description: 'A list of tasks' }] },
    { question: 'Which checks?', header: 'Checks', multiSelect: true, options: [{ label: 'lint', description: 'Style only' }, { label: 'tests' }] },
  ];
  {
    const form = C.questionForm({ questions });
    eq(form.schema.properties.q0.oneOf, [{ const: 'notes.txt', title: 'notes.txt', description: 'Plain notes' }, { const: 'todo.txt', title: 'todo.txt', description: 'A list of tasks' }],
      'each option of a question comes with its title and description');
    eq([form.schema.properties.q0.enum, form.schema.properties.q1.items.enum, form.schema.properties.q1.items.anyOf.map((o) => [o.const, o.description])],
      [['notes.txt', 'todo.txt'], ['lint', 'tests'], [['lint', 'Style only'], ['tests', '']]], 'the option names stay an enum, and a question with several answers lists its options under items');
    eq([form.schema.properties.q0_custom.type, form.schema.properties.q1_custom.type, form.schema.required], ['string', 'string', ['q0', 'q1']],
      'each question has an optional string for an answer of the user\'s own');
  }
  {
    const r = await askTurn('AskUserQuestion', { questions }, { questions },
      (c, ev) => c.respondQuestion(ev.requestId, { action: 'accept', content: { q0: '', q0_custom: 'ideas.md', q1: ['lint'], q1_custom: 'types' } }));
    eq(r.response.updatedInput.answers, { 'Which file name?': 'ideas.md', 'Which checks?': 'lint, types' },
      'an answer of the user\'s own stands for a question with no option chosen, and joins the chosen ones of a question with several answers');
  }
  {
    const r = await askTurn('AskUserQuestion', { questions }, { questions },
      (c, ev) => c.respondQuestion(ev.requestId, { action: 'accept', content: { q0: 'todo.txt', q0_custom: '', q1: [] } }));
    eq(r.response.updatedInput.answers, { 'Which file name?': 'todo.txt' }, 'a chosen option is the answer, and a question left without one has none');
  }

  /* The model list keeps the description the program gives each model. */
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const store = tmp('claude-asks-store');
    fs.writeFileSync(path.join(store, 'claude-models.json'), JSON.stringify({ 'Claude Code': [
      { value: 'default', displayName: 'Default (recommended)', description: 'Opus 5.5 with 1M context', supportsEffort: true },
      { value: 'haiku', displayName: 'Haiku' }] }));
    const engine = createEngine({ env, storageDir: store, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], log: () => {} });
    eq((await engine.listModels()).map((m) => [m.invokeId, m.description]), [['default', 'Opus 5.5 with 1M context'], ['haiku', undefined]],
      'a model the program describes carries its description, and one it does not has none');
    await engine.dispose();
  }
};
