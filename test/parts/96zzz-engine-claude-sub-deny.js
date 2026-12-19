// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code request the user turns down on the page (src/engines/claude/conversation.js respondPermission,
 * answerPlan, respondQuestion), answered as Claude Code's own panel answers it for the main conversation and for a
 * subagent, whose request names it (agent_id):
 *  - Without words (No, Esc, a question closed or declined), the main conversation's request is denied in the words of
 *    a call the user turned down and the turn stops (`interrupt: true`); a subagent's is denied in the program's words
 *    for a subagent's refused call, and nothing stops, so the subagent goes on and tries something else. A plan kept
 *    without words is "stay in plan mode" for both, stopping only the main conversation.
 *  - With the user's words, or only comments on a plan, the answer is the same for both and stops nothing.
 *  - Esc adds byEscape for both, and every denial carries the user's rejection as its classification.
 *  - The page's own No to a subagent's request still makes its refused call Declined in the agent map.
 * The program is a stand-in in this process, with made-up ids.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = 'c0ffee00-0000-4000-8000-00000000d5e1';
const AGENT = 'a1b2c3d4e5f60718';
const STOP = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
const REFUSED = 'Permission for this tool use was denied. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). Try a different approach or report the limitation to complete your task.';
const BECAUSE = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: ';
const KEEP = 'User chose to stay in plan mode and continue planning';
const COMMENTS = 'Comments on the plan:\n[Re: "step two"] Do this one first.';

/* A spawn that starts a stand-in program in this process; `script(api)` runs once per start: api.next(pred) resolves
   with the next message from the conversation that `pred` accepts, api.out(msg) writes a line to the conversation, and
   api.interrupts counts the interrupt requests the conversation sent. A control request the script does not take is
   answered with success. */
function scripted(script) {
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51300;
    const seen = [], waiting = [];
    const api = {
      interrupts: 0,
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
        if (sub === 'interrupt') api.interrupts++;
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

/* An object with its keys in order, so that two answers compare whatever order their fields were written in. */
const sorted = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : o);

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-sd-config');
  const cwd = tmp('claude-sd-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const INPUTS = {
    Bash: { command: 'rm -rf build', description: 'Remove the build folder' },
    ExitPlanMode: { plan: '# Plan\n\n1. Step one\n2. step two' },
    AskUserQuestion: { questions: [{ question: 'Which branch?', header: 'Branch', multiSelect: false, options: [{ label: 'main' }, { label: 'release' }] }] },
  };

  /*
   * One turn whose request for `tool` comes from the main conversation or, with `sub`, from a subagent its Agent call
   * started, answered on the page with `answer(conversation, event)`. The program then gives the call's result in the
   * answer's words and goes on: the subagent, when there is one, says it tries something else and hands back its
   * report, and the turn ends normally. What the program was told, how many interrupt requests it was sent, the end the
   * subagent's refused call was given, and how the turn ended.
   */
  const turn = async (tool, sub, answer) => {
    let response = null, interrupts = 0;
    const parent = sub ? 'tu-agent' : null;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      if (sub) {
        api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-a', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-agent', name: 'Agent', input: { description: 'Clean up', prompt: 'Clean up the build.', subagent_type: 'general-purpose' } }] }, parent_tool_use_id: null, session_id: SID });
      }
      api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-c', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-call', name: tool, input: INPUTS[tool] }] }, parent_tool_use_id: parent, session_id: SID });
      api.out({ type: 'control_request', request_id: 'cr-1', request: { subtype: 'can_use_tool', tool_name: tool, input: INPUTS[tool], tool_use_id: 'tu-call', ...(sub ? { agent_id: AGENT } : {}) } });
      const got = await api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-1');
      response = got.response.response;
      api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-call', content: String(response.message || ''), is_error: true }] }, parent_tool_use_id: parent, session_id: SID,
        tool_use_result: 'User rejected tool use', tool_result_meta: [{ id: 'tu-call', non_execution_kind: 'user-rejected', call_ended: 'refused', permission_decision: { decision: 'reject', source: 'user_reject' } }] });
      if (sub) {
        api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-s2', role: 'assistant', content: [{ type: 'text', text: 'That was refused, so I will try another way.' }] }, parent_tool_use_id: parent, session_id: SID });
        api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-agent', content: [{ type: 'text', text: 'Left the build folder as it was.' }] }] }, parent_tool_use_id: null, session_id: SID,
          tool_use_result: { status: 'completed', prompt: 'Clean up the build.', agentId: AGENT, content: [{ type: 'text', text: 'Left the build folder as it was.' }], totalDurationMs: 900, totalTokens: 400, totalToolUseCount: 1 } });
      }
      api.out({ type: 'assistant', message: { model: 'claude-fake-1', id: 'm-z', role: 'assistant', content: [{ type: 'text', text: 'Done for now.' }] }, parent_tool_use_id: null, session_id: SID });
      api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      interrupts = api.interrupts;
    });
    const c = C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null });
    const evs = [];
    c.on((ev) => { evs.push(ev); if (ev.type === 'permission' || ev.type === 'question') answer(c, ev); });
    await withTimeout(c.send('Clean up.'), 10000, `the turn of ${tool}`);
    c.dispose();
    const step = evs.filter((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult' && e.event.id === 'tu-call').map((e) => e.event.end || '');
    return { told: sorted(response), interrupts, subEnd: step.length ? step[step.length - 1] : null, ends: evs.filter((e) => e.type === 'turnEnd').map((e) => e.reason) };
  };

  const deny = (opts) => (c, ev) => c.respondPermission(ev.requestId, 'deny', opts);
  const close = (action) => (c, ev) => c.respondQuestion(ev.requestId, { action });
  const R = { decisionClassification: 'user_reject' };
  /* [what the user did, the tool, the answer, what the main conversation's program is told, what a subagent's is told,
     whether the subagent's call is then Declined as the page's own No] */
  const CASES = [
    ['No', 'Bash', deny(), { behavior: 'deny', message: STOP, interrupt: true, ...R }, { behavior: 'deny', message: REFUSED, interrupt: false, ...R }, true],
    ['Esc', 'Bash', deny({ byEscape: true }), { behavior: 'deny', message: STOP, interrupt: true, byEscape: true, ...R }, { behavior: 'deny', message: REFUSED, interrupt: false, byEscape: true, ...R }, true],
    ['No with words', 'Bash', deny({ message: 'not now' }), { behavior: 'deny', message: `${BECAUSE} not now`, interrupt: false, ...R }, { behavior: 'deny', message: `${BECAUSE} not now`, interrupt: false, ...R }, false],
    ['a plan kept', 'ExitPlanMode', deny(), { behavior: 'deny', message: KEEP, interrupt: true, ...R }, { behavior: 'deny', message: KEEP, interrupt: false, ...R }, true],
    ['a plan kept with words', 'ExitPlanMode', deny({ message: 'shorter' }), { behavior: 'deny', message: `${BECAUSE} shorter`, interrupt: false, ...R }, { behavior: 'deny', message: `${BECAUSE} shorter`, interrupt: false, ...R }, false],
    ['a plan kept with comments', 'ExitPlanMode', deny({ message: COMMENTS }), { behavior: 'deny', message: `${KEEP}\n\n${COMMENTS}`, interrupt: false, ...R }, { behavior: 'deny', message: `${KEEP}\n\n${COMMENTS}`, interrupt: false, ...R }, false],
    ['a question closed', 'AskUserQuestion', close('cancel'), { behavior: 'deny', message: STOP, interrupt: true, ...R }, { behavior: 'deny', message: REFUSED, interrupt: false, ...R }, true],
    ['a question declined', 'AskUserQuestion', close('decline'), { behavior: 'deny', message: STOP, interrupt: true, ...R }, { behavior: 'deny', message: REFUSED, interrupt: false, ...R }, true],
  ];
  for (const [what, tool, answer, main, sub, saidNo] of CASES) {
    const m = await turn(tool, false, answer);
    const s = await turn(tool, true, answer);
    eq(m.told, sorted(main), `${what} (${tool}), the main conversation's request: the panel's answer`);
    eq(s.told, sorted(sub), `${what} (${tool}), a subagent's request: the panel's answer, which ${sub.interrupt ? 'stops the turn' : 'stops nothing'}`);
    eq([m.interrupts, s.interrupts], [0, 0], `${what} (${tool}): no separate interrupt request is sent`);
    eq(s.ends, ['endTurn'], `${what} (${tool}): a subagent the user turned down goes on, and its turn ends normally`);
    eq(s.subEnd, saidNo ? 'Declined' : 'Stopped', `${what} (${tool}): the subagent's refused call is ${saidNo ? 'Declined, the page\'s own No' : 'Stopped, as no No of the page refused it'}`);
  }
};
