// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things a Claude Code conversation tells the program about a request, as Claude Code's own panel tells it
 * (src/engines/claude/conversation.js):
 *  - A refusal with the user's words is the program's sentence for a refusal with a reason, which ends in ": ", then a
 *    space and the words, so that two spaces stand after its colon; the same for the main conversation's request, a
 *    subagent's and a plan's. The words are read back from the call's result in that form and in the earlier one, with
 *    a single space (mapper.js resultOutcome, question-answer.js declinedBy).
 *  - Stop while a request waits sends the program an interrupt and no answer to the request: the program withdraws
 *    the requests the interrupt makes needless (control_cancel_request) and each settles as it is withdrawn; one it
 *    does not withdraw, such as a background subagent's, keeps waiting for the user after the turn ends.
 * The program is a stand-in in this process, with made-up ids.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = 'c0ffee00-0000-4000-8000-00000000a5c1';
const AGENT = 'a9b8c7d6e5f40312';
const REFUSED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).';
const LEAD = `${REFUSED} The user provided the following reason for the rejection:`;

/* A spawn that starts a stand-in program in this process; `script(api)` runs once per start: api.next(pred) resolves
   with the next message from the conversation that `pred` accepts, api.out(msg) writes a line to the conversation. A
   control request the script does not take is answered with success. */
function scripted(script) {
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51400;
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
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn };
}

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const QA = require(path.join(root, 'src', 'engines', 'claude', 'question-answer.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-stop-asks-config');
  const cwd = tmp('claude-stop-asks-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const INPUTS = {
    Bash: { command: 'rm -rf build', description: 'Remove the build folder' },
    ExitPlanMode: { plan: '# Plan\n\n1. Step one\n2. Step two' },
    AskUserQuestion: { questions: [{ question: 'Which branch?', header: 'Branch', multiSelect: false, options: [{ label: 'main' }, { label: 'release' }] }] },
  };
  const conversation = (fake) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, permissionMode: 'default' });

  /*
   * One turn whose only call, `tool`, asks, from the main conversation or with `sub` a subagent's (agent_id);
   * `act(c, ev)` acts on the request once it shows. Should the conversation interrupt instead of answering, the program
   * answers the interrupt, withdraws the request when `withdraws` (control_cancel_request), waits a moment for an answer
   * that should not come, and ends the turn stopped. What the program was told for the request (null for nothing), whether
   * it was asked to interrupt, the settled events, and the conversation's status once the turn ended.
   */
  const turn = async (tool, act, { sub = false, withdraws = true } = {}) => {
    let told = null, interrupted = false;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-c', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-s', name: tool, input: INPUTS[tool] }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'control_request', request_id: 'cr-s', request: { subtype: 'can_use_tool', tool_name: tool, input: INPUTS[tool], tool_use_id: 'tu-s', ...(sub ? { agent_id: AGENT } : {}) } });
      const got = await api.next((x) => (x.type === 'control_response' && x.response.request_id === 'cr-s') || (x.type === 'control_request' && x.request.subtype === 'interrupt'));
      if (got.type === 'control_request') {
        interrupted = true;
        if (withdraws) api.out({ type: 'control_cancel_request', request_id: 'cr-s' });
        const late = await Promise.race([api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-s'), new Promise((r) => setTimeout(() => r(null), 300))]);
        told = late ? late.response.response : null;
        api.out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] }, parent_tool_use_id: null, session_id: SID });
        api.out({ type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
        return;
      }
      told = got.response.response;
      api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-s', content: String(told.message || ''), is_error: true }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    });
    const c = conversation(fake);
    const settled = [];
    c.on((ev) => {
      if (ev.type === 'permissionSettled' || ev.type === 'questionSettled') settled.push(ev.type);
      if (ev.type === 'permission' || ev.type === 'question') act(c, ev);
    });
    await withTimeout(c.send('Go.'), 10000, `the ${tool} turn`);
    const status = c.status;
    c.dispose();
    return { told, interrupted, settled, status };
  };
  const words = (opts) => (c, ev) => c.respondPermission(ev.requestId, 'deny', opts);
  const stop = (c) => setImmediate(() => c.abort());

  /* A refusal with the user's words: ": " and a space of its own before the words, as the panel joins them. */
  {
    eq(C.DECLINED_BECAUSE.endsWith('rejection: '), true, 'the program\'s sentence for a refusal with a reason ends in a colon and a space');
    const main = await turn('Bash', words({ message: 'use a dry run first' }));
    eq([main.told && main.told.message, main.told && main.told.interrupt], [`${LEAD}  use a dry run first`, false], 'the main conversation\'s: two spaces after the colon, and nothing stops');
    const sub = await turn('Bash', words({ message: 'use a dry run first' }), { sub: true });
    eq([sub.told && sub.told.message, sub.told && sub.told.interrupt], [`${LEAD}  use a dry run first`, false], 'a subagent\'s: the same');
    const plan = await turn('ExitPlanMode', words({ message: 'fewer steps' }));
    eq(plan.told && plan.told.message, `${LEAD}  fewer steps`, 'a plan kept with words: the same');
  }
  /* The words are read back in that form and in the one with a single space. */
  {
    const entry = { non_execution_kind: 'user-rejected' };
    for (const space of [' ', '  ']) {
      const said = `${LEAD}${space}use a dry run first`;
      eq(M.resultOutcome(said, { isError: true, tool: 'Bash', entry }), { outcome: 'declined', reason: 'use a dry run first' }, `the engine reads the words after ${space.length} space(s)`);
      eq(QA.declinedBy(said), true, `a question's refusal with words after ${space.length} space(s) reads as declined`);
    }
  }

  /* Stop while the request waits: an interrupt, and no answer; the request settles once the program withdraws it. */
  {
    const r = await turn('Bash', stop);
    eq(r.interrupted, true, 'Stop asks the program to interrupt');
    eq(r.told, null, 'and sends no answer to the request, as Claude Code\'s panel sends none');
    eq(r.settled, ['permissionSettled'], 'the request settles once the program withdraws it');
    eq(r.status, 'idle', 'and the conversation waits on nothing once the turn ended');
    const q = await turn('AskUserQuestion', stop);
    eq([q.interrupted, q.told, q.settled], [true, null, ['questionSettled']], 'a question waiting: no answer either, settled as it is withdrawn');
    const s = await turn('Bash', stop, { sub: true });
    eq([s.interrupted, s.told, s.settled], [true, null, ['permissionSettled']], 'a subagent\'s request the program withdraws: the same');
    const kept = await turn('Bash', stop, { sub: true, withdraws: false });
    eq([kept.interrupted, kept.told, kept.settled, kept.status], [true, null, [], 'waiting'], 'one the program does not withdraw keeps waiting for the user after the turn ends');
  }
};
