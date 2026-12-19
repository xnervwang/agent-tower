// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation tells the program when the user declines a request, as Claude Code 2.1.347's card
 * tells it (src/engines/claude/conversation.js respondPermission): the program's own sentence for the declined call,
 * decisionClassification user_reject, with which the program records the call as refused, and byEscape for one the
 * user declined with Esc; a stop leaves the request to the program and says neither. And what refused a call without
 * asking (src/engines/claude/mapper.js failureOf, refusedByOf): the program's refused_by while the conversation runs,
 * worked out from the transcript's permissionDecision once it is opened again, as Claude Code's panel works it out.
 * The program is a stand-in in this process, the transcript records shaped as that version writes them; the ids are
 * made up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';

/* A spawn that starts a stand-in program in this process; `script(api)` runs once per start (api.next(pred) resolves
   with the next message the conversation writes that `pred` accepts, api.out(msg) writes a line to it). */
function scripted(script) {
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 51000;
    const seen = [], waiting = [];
    const api = {
      args,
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
        if (sub === 'set_permission_mode') { answer(m.request_id, { mode: m.request.mode }); continue; }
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
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  let seq = 0;
  const asst = (content) => ({ type: 'assistant', message: { model: 'claude-fake-1', id: `m-${++seq}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: SID });
  const result = (tool, content) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content, is_error: true }] }, parent_tool_use_id: null, session_id: SID });
  const ended = { type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-denial-fields-config');
  const cwd = tmp('claude-denial-fields-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const conversation = (fake) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, permissionMode: 'default' });

  /* One turn whose only call, `tool`, asks; `answer(c, ev)` answers it. The response the program got, and whether it was
     asked to interrupt. */
  const askTurn = async (tool, input, answer) => {
    let response = null, interrupted = false;
    const fake = scripted(async (api) => {
      const user = await api.next((x) => x.type === 'user');
      api.out({ type: 'system', subtype: 'init', session_id: SID, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd });
      api.out({ type: 'user', message: user.message, session_id: SID, uuid: user.uuid, isReplay: true });
      api.out(asst([{ type: 'tool_use', id: 'tu-d', name: tool, input }]));
      api.out({ type: 'control_request', request_id: 'cr-d', request: { subtype: 'can_use_tool', tool_name: tool, input, tool_use_id: 'tu-d' } });
      const got = await api.next((x) => (x.type === 'control_response' && x.response.request_id === 'cr-d') || (x.type === 'control_request' && x.request.subtype === 'interrupt'));
      if (got.type === 'control_request') {
        interrupted = true;
        api.out({ type: 'control_response', response: { subtype: 'success', request_id: got.request_id, response: {} } });
        const late = await Promise.race([api.next((x) => x.type === 'control_response' && x.response.request_id === 'cr-d'), new Promise((r) => setTimeout(() => r(null), 300))]);
        response = late ? late.response.response : null;
      } else response = got.response.response;
      api.out(result('tu-d', 'The user doesn\'t want to proceed with this tool use.'));
      api.out(ended);
    });
    const c = conversation(fake);
    c.on((ev) => { if (ev.type === 'permission') answer(c, ev); });
    await withTimeout(c.send('Go.'), 10000, `the ${tool} turn`);
    c.dispose();
    return { response, interrupted };
  };
  const bash = { command: 'mkdir -p notes/t1 && touch notes/t1/a.txt', description: 'Make notes/t1' };
  const fields = (r) => (r ? [r.behavior, r.message, r.interrupt, r.decisionClassification, r.byEscape] : null);

  /* No on the card, the box empty: the program's own sentence, the turn interrupted, decided by the user. */
  {
    const r = await askTurn('Bash', bash, (c, ev) => c.respondPermission(ev.requestId, 'deny'));
    eq(fields(r.response), ['deny', C.DENIED, true, 'user_reject', undefined], 'No sends the program\'s sentence for a declined call and says the user declined it, not with Esc');
    eq(C.DENIED, 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.',
      'the sentence is the program\'s own, as Claude Code\'s card sends it');
  }
  /* Esc: the same, with byEscape. */
  {
    const r = await askTurn('Bash', bash, (c, ev) => c.respondPermission(ev.requestId, 'deny', { byEscape: true }));
    eq(fields(r.response), ['deny', C.DENIED, true, 'user_reject', true], 'Esc says so as well');
  }
  /* No with words: the turn goes on with them, decided by the user; Esc never carries words. */
  {
    const r = await askTurn('Bash', bash, (c, ev) => c.respondPermission(ev.requestId, 'deny', { message: 'Use notes/t2.' }));
    eq(fields(r.response), ['deny', `${C.DECLINED_BECAUSE} Use notes/t2.`, false, 'user_reject', undefined], 'No with words says the user declined it, and goes on');
  }
  /* A plan kept planning with Esc, and with comments. */
  {
    const r = await askTurn('ExitPlanMode', { plan: '1. Do it.\n' }, (c, ev) => c.respondPermission(ev.requestId, 'deny', { byEscape: true }));
    eq(fields(r.response), ['deny', C.PLAN_KEEP, true, 'user_reject', true], 'Esc on the plan card keeps the model planning, said with Esc and by the user');
    const comments = 'Comments on the plan:\n[Re: "it"] Two steps';
    const k = await askTurn('ExitPlanMode', { plan: '1. Do it.\n' }, (c, ev) => c.respondPermission(ev.requestId, 'deny', { message: comments, byEscape: true }));
    eq(fields(k.response), ['deny', `${C.PLAN_KEEP}\n\n${comments}`, false, 'user_reject', true], 'comments on the plan go with Esc as the card sends them');
  }
  /* An allow says neither. */
  {
    const r = await askTurn('Bash', bash, (c, ev) => c.respondPermission(ev.requestId, 'allowOnce', { byEscape: true }));
    eq([r.response.behavior, r.response.decisionClassification, r.response.byEscape], ['allow', undefined, undefined], 'an allow carries neither');
  }
  /* Stop while the request waits: the program is asked to interrupt first; whatever answer follows is not the user's. */
  {
    const r = await askTurn('Bash', bash, (c) => setImmediate(() => c.abort()));
    eq(r.interrupted, true, 'Stop asks the program to interrupt');
    eq(r.response ? [r.response.decisionClassification, r.response.byEscape] : [undefined, undefined], [undefined, undefined], 'and does not answer the request as the user\'s');
  }

  /* refused_by while the conversation runs, as the program gives it. */
  {
    let clock = Date.parse('2026-12-16T09:00:00.000Z');
    let n = 0;
    const m = M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
    m.startTurn('t1');
    const call = (id) => ({ type: 'assistant', parent_tool_use_id: null, session_id: SID, message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: bash }] } });
    const refused = (id, meta, isError = true) => ({ type: 'user', parent_tool_use_id: null, session_id: SID, tool_use_result: 'Error: denied', tool_result_meta: [{ id, ...meta }],
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Permission to use Bash with command mkdir -p notes/t1 has been denied.', ...(isError ? { is_error: true } : {}) }] } });
    const evs = [
      call('tu-rule'), refused('tu-rule', { non_execution_kind: 'permission-rule', refused_by: 'rule', permission_decision: { decision: 'reject', source: 'config', reason_type: 'subcommandResults' } }),
      call('tu-hook'), refused('tu-hook', { non_execution_kind: 'permission-rule', refused_by: 'hook', permission_decision: { decision: 'reject', source: 'hook', reason_type: 'hook' } }),
      call('tu-dont'), refused('tu-dont', { non_execution_kind: 'permission-rule', refused_by: 'dont_ask', permission_decision: { decision: 'reject', source: 'config', reason_type: 'mode' } }),
      call('tu-plug'), refused('tu-plug', { non_execution_kind: 'permission-rule', refused_by: 'rule', rewritten_by_plugin: true }),
      call('tu-odd'), refused('tu-odd', { refused_by: 'somebody' }),
    ].flatMap((x) => { clock += 100; return m.feed(x); });
    const by = (id) => { const e = evs.find((x) => x.type === 'toolResult' && x.id === id); return e ? e.refusedBy : null; };
    eq([by('tu-rule'), by('tu-hook'), by('tu-dont'), by('tu-plug'), by('tu-odd')], ['rule', 'hook', 'dont_ask', undefined, undefined],
      'a call a rule, a hook or Don\'t ask mode refused says so; not one whose result a plugin rewrote, nor a name the program does not give');
    eq(M.failureOf({ refused_by: 'hook' }, false), null, 'a result that did not fail says nothing of it');
  }

  /* Opened again: the records as Claude Code 2.1.348 writes them for those calls. */
  {
    const rule = { toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'config', reasonType: 'subcommandResults', ruleSource: 'projectSettings', reasonCode: 'rule:projectSettings' } };
    const hook = { toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'hook', reasonType: 'hook', reasonCode: 'hook:PreToolUse' } };
    const dont = { toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'config', reasonType: 'mode', reasonCode: 'mode:dontAsk' } };
    eq([M.refusedByOf(rule), M.refusedByOf(hook), M.refusedByOf(dont)], ['rule', 'hook', 'dont_ask'], 'each is worked out from the decision the transcript keeps');
    eq([M.refusedByOf({ toolDenialKind: 'automode-blocked' }), M.refusedByOf({ ...rule, toolDenialFromHost: true }), M.refusedByOf({ ...rule, permissionDecision: { ...rule.permissionDecision, notByDenyRule: true } }),
      M.refusedByOf({ ...dont, toolDenialAfterRun: true }), M.refusedByOf({ ...hook, toolDenialAfterRun: true }), M.refusedByOf({ toolDenialKind: 'user-rejected', toolDenialBeforeRun: true })],
    ['auto_mode', '', '', '', 'hook', ''], 'auto mode by its kind; none for one the editor gave, one no deny rule made, Don\'t ask after the call ran, or one the user declined; a hook even after it ran');
    const dir = tmp('claude-denial-fields');
    const R = '8f7e6d5c-4b3a-4291-8f7e-6d5c4b3a2918';
    const file = path.join(dir, `${R}.jsonl`);
    let s = 0;
    const at = () => `2026-12-16T09:10:${String(s++).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/p', timestamp: at(), ...o });
    const lines = [];
    for (const [id, kept] of [['tu-h-rule', rule], ['tu-h-hook', hook], ['tu-h-dont', dont]]) {
      lines.push(rec({ type: 'user', uuid: `u-${id}`, message: { role: 'user', content: [{ type: 'text', text: 'Make notes/t1.' }] } }));
      lines.push(rec({ type: 'assistant', uuid: `a-${id}`, message: { id: `m-${id}`, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: bash }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } }));
      lines.push(rec({ type: 'user', uuid: `r-${id}`, toolUseResult: 'Error: denied', ...kept, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Denied.', is_error: true }] } }));
    }
    fs.writeFileSync(file, lines.join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    eq(replayed.map((e) => [e.id, e.refusedBy]), [['tu-h-rule', 'rule'], ['tu-h-hook', 'hook'], ['tu-h-dont', 'dont_ask']], 'opened again, each says what refused it, as while it ran');
  }
};
