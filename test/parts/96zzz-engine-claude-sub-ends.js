// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a call made by a subagent ends in the agent map's list of that subagent's tool calls, as Claude Code's panel
 * works it out (src/engines/claude/call-end.js callEnd, mapper.js, history.js):
 *  - A call the user turned down (kind user-rejected, or, when a message answers only that call, the program's account
 *    "User rejected tool use") is Blocked when the settings refused it, or when there is no decision and the program's
 *    words say it needs an approval; Declined when the user answered No to it on the page, or when its entry says it
 *    never ran and its kind does not come from the account; otherwise Stopped.
 *  - A call with no kind is Not run, Blocked or Failed: the stop line, a refusal sentence, a cancellation beside a
 *    failed call and a refused_by alone are Failed.
 *  - A permission rule's refusal is Declined when the result is one of the program's refusal sentences or the user's
 *    own answer, Stopped when the request was withdrawn, and Blocked otherwise.
 *  - Read back from a subagent's transcript, the entry is the one Claude Code's host gives a subagent: it holds only
 *    the settings' decision for a call the user turned down, and before_run only for the first refused call in the last
 *    reply of a background subagent the user did not stop.
 * The program's output and transcript records are shaped as Claude Code 2.1.35x writes them; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const CE = require(path.join(root, 'src', 'engines', 'claude', 'call-end.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const STOP = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const RAN = `${STOP} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written.`;
  const SAID = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: not this';
  const REFUSED = 'Permission for this tool use was denied. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). Try a different approach or report the limitation to complete your task.';
  const LINE = '[Request interrupted by user for tool use]';
  const ACCOUNT = 'User rejected tool use';
  const end = (text, entry = null, more = {}) => CE.callEnd({ tool: 'Bash', text, isError: true, entry, ...more });
  const kind = (k, x = {}) => ({ id: 't', non_execution_kind: k, ...x });

  eq([end(STOP, kind('user-rejected')), end(SAID, kind('user-rejected')), end(STOP, kind('user-rejected'), { saidNo: true }), end(RAN, kind('user-rejected'), { saidNo: true })],
    ['Stopped', 'Stopped', 'Declined', 'Stopped'], 'a call the user turned down is Declined only when the user answered No to it on the page, and Stopped when the program says it ran');
  eq([end(STOP, null, { account: ACCOUNT }), end(STOP, { id: 't', stop_kind: 'user-rejected' }), end(STOP, null, { account: ACCOUNT, saidNo: true }), end(STOP, null, { account: 'Error: x' })],
    ['Stopped', 'Stopped', 'Declined', 'Failed'], 'when its entry names no kind, the program\'s account or stop_kind gives a turned-down call its kind');
  eq([end(STOP, kind('user-rejected', { before_run: true })), end(STOP, kind('user-rejected', { before_run: true }), { account: ACCOUNT }), end(STOP, { id: 't', stop_kind: 'user-rejected', before_run: true })],
    ['Declined', 'Stopped', 'Stopped'], 'a call whose entry says it never ran is Declined, unless its kind comes from the program\'s account');
  eq([end(STOP, kind('user-rejected', { permission_decision: { decision: 'reject', source: 'config' } })), end('This command requires approval', kind('user-rejected')),
    end('You haven\'t granted it yet.', null, { account: ACCOUNT }), end('This command requires approval', kind('user-rejected', { permission_decision: { decision: 'reject', source: 'user_reject' } })),
    end(STOP, kind('user-rejected', { permission_decision: { decision: 'reject', source: 'config', reason_type: 'rule' } }))],
  ['Blocked', 'Blocked', 'Blocked', 'Stopped', 'Stopped'], 'Blocked when the settings refused it with no reason type, or when there is no decision and the words ask for an approval');
  eq([end(STOP, kind('user-rejected', { permission_decision: { decision: 'reject', source: 'hook' } })), end(STOP, kind('user-rejected'), { unanswered: true }), end(STOP, null, { account: ACCOUNT, unanswered: true })],
    ['Blocked', 'Stopped', 'Stopped'], 'a hook\'s refusal is Blocked, and a request left unanswered is Stopped');
  eq([end(LINE), end(STOP), end(REFUSED), end('Cancelled: parallel tool call Bash(ls) errored'), end('denied', { id: 't', refused_by: 'hook' }), end('Exit code 1')],
    ['Failed', 'Failed', 'Failed', 'Failed', 'Failed', 'Failed'], 'with no kind, the stop line, a refusal sentence, a cancellation and refused_by alone are Failed');
  eq([end('Blocked: sleep 600 is not allowed; use run_in_background to work around this block.'), end('File is in a directory that is denied by your permission settings.'),
    CE.callEnd({ tool: 'Read', text: 'Read ran, and a plugin withheld its result: x', isError: true }), end('x', { id: 't', remedy: { long_sleep: true } })],
  ['Blocked', 'Blocked', 'Withheld', 'Not run'], 'with no kind, a block in the program\'s words, a withheld result and a long wait end as Blocked, Withheld and Not run');
  eq([end(REFUSED, kind('permission-rule')), end(`${STOP}\n\nNote: The user's next message may contain a correction or preference. Pay close attention \u2014 if they explain what went wrong or how they'd prefer you to work, consider saving that to memory for future sessions.`, kind('permission-rule')),
    end('Aborted', kind('permission-rule')), end('Permission to use Bash has been denied.', kind('permission-rule')),
    end('Permission to use Bash has been denied.', kind('permission-rule', { permission_decision: { decision: 'reject', source: 'user_reject' } })),
    end('Aborted by the user', kind('permission-rule', { permission_decision: { decision: 'reject', source: 'user_reject' } })),
    end('x', kind('permission-rule', { permission_decision: { decision: 'reject', source: 'user_abort' } }))],
  ['Declined', 'Declined', 'Stopped', 'Blocked', 'Declined', 'Stopped', 'Stopped'], 'a permission rule\'s refusal: Declined for a refusal sentence or the user\'s answer, Stopped when withdrawn, else Blocked');
  eq([end('x', kind('automode-blocked')), end('x', kind('automode-unavailable', { remedy: { kind: 'check_failed', check_failure: 'timed_out' } })),
    end('x', kind('automode-unavailable', { remedy: { kind: 'check_failed', check_failure: 'timed_out' }, permission_decision: { decision: 'reject', source: 'config', reason_type: 'mode' } })),
    end('x', kind('automode-unavailable', { remedy: { check_failure: 'timeout' } })), end('x', kind('interrupted')), end('x', kind('cut'))],
  ['Blocked', 'Not run', 'Not run', 'Blocked', 'Stopped', 'Interrupted'], 'auto mode\'s refusals, a call it could not check (named by a remedy in the program\'s format), interruptions and a cut call each end with their own word');

  /* mapper.js: a subagent's call is Declined when the user answered No to it on the page and Stopped otherwise; the
     program's account of a message that answers several results gives no kind. */
  let clock = Date.parse('2026-12-18T10:00:00.000Z');
  const m = M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '', transcript: () => '' });
  const S = 'f6a7b8c9-d0e1-4f2a-8b3c-4d5e6f7a8b93';
  const feed = (msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const asked = (id, parent) => ({ type: 'assistant', parent_tool_use_id: parent, message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: id === 'tu-a' ? 'Agent' : 'Bash', input: id === 'tu-a' ? { description: 'Look', prompt: 'Look.' } : { command: 'ls' } }] } });
  const answer = (ids, content, extra = {}) => ({ type: 'user', parent_tool_use_id: 'tu-a', ...extra,
    message: { role: 'user', content: ids.map((id) => ({ type: 'tool_result', tool_use_id: id, content, is_error: true })) } });
  m.startTurn('t1');
  feed([{ type: 'system', subtype: 'init', session_id: S, cwd: '/work', model: 'claude-x', tools: [] }, asked('tu-a', null), asked('tu-1', 'tu-a'), asked('tu-2', 'tu-a'), asked('tu-3', 'tu-a'), asked('tu-4', 'tu-a')]);
  m.declinedHere('tu-1');
  const evs = feed([answer(['tu-1'], STOP, { tool_use_result: ACCOUNT }), answer(['tu-2'], STOP, { tool_use_result: ACCOUNT }), answer(['tu-3', 'tu-4'], STOP, { tool_use_result: ACCOUNT })]);
  eq(['tu-1', 'tu-2', 'tu-3', 'tu-4'].map((id) => (evs.find((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult' && e.event.id === id) || { event: {} }).event.end),
    ['Declined', 'Stopped', 'Failed', 'Failed'], 'mapper.js: the page\'s own No makes a subagent\'s refused call Declined; the account counts only for a message that answers one call');

  /* history.js: reading the subagents' transcripts gives each result the end its call had. */
  const dir = tmp('claude-sub-ends');
  const R = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0e';
  const file = path.join(dir, `${R}.jsonl`);
  const subs = path.join(dir, R, 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  let n = 0;
  const at = () => new Date(Date.parse('2026-12-18T09:00:00.000Z') + (++n) * 1000).toISOString();
  const rec = (x, agent = '') => JSON.stringify({ isSidechain: !!agent, ...(agent ? { agentId: agent } : {}), sessionId: R, cwd: '/work', version: '2.1.350', ...x, uuid: `u-${agent || 'main'}-${n + 1}`, timestamp: at() });
  const call = (id, name, input, agent = '') => rec({ type: 'assistant', message: { id: `m-${id}`, role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id, name, input }] } }, agent);
  const result = (id, content, extra, agent, isError = true) => rec({ type: 'user', ...extra, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } }, agent);
  const sub = (agent, calls) => calls.flatMap(([id, content, extra]) => [call(id, 'Bash', { command: 'ls' }, agent), result(id, content, extra, agent, content !== 'ok')]);
  const rejected = { toolUseResult: ACCOUNT, toolDenialKind: 'user-rejected' };
  const agents = [['a1', 'tu-s1', {}, [['tu-1a', STOP, rejected], ['tu-1b', SAID, { ...rejected, permissionDecision: { decision: 'reject', source: 'user_reject' } }],
    ['tu-1c', STOP, { ...rejected, permissionDecision: { decision: 'reject', source: 'config' } }], ['tu-1d', 'This command requires approval', rejected],
    ['tu-1e', LINE, { toolUseResult: `Error: ${LINE}` }], ['tu-1f', STOP, { ...rejected, toolDenialBeforeRun: true }],
    ['tu-1g', REFUSED, { toolUseResult: `Error: ${REFUSED}`, toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'user_reject' } }],
    ['tu-1h', 'Permission to use Bash has been denied.', { toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'config', reasonType: 'rule' } }],
    ['tu-1i', 'Hook PreToolUse:Bash denied this tool', { permissionDecision: { decision: 'reject', source: 'hook', reasonType: 'hook' } }], ['tu-1j', 'ok', {}]]],
  ['a2', 'tu-s2', { requestShape: 'background' }, [['tu-2a', STOP, { ...rejected, toolDenialBeforeRun: true }], ['tu-2b', STOP, { ...rejected, toolDenialBeforeRun: true }]]],
  ['a3', 'tu-s3', { requestShape: 'background', stoppedByUser: true }, [['tu-3a', STOP, { ...rejected, toolDenialBeforeRun: true }]]],
  ['a4', 'tu-s4', { requestShape: 'background' }, [['tu-4a', STOP, { toolUseResult: ACCOUNT, toolDenialKind: 'interrupted', toolDenialBeforeRun: true }]]]];
  const main = [rec({ type: 'user', message: { role: 'user', content: 'Look with four helpers.' } })];
  for (const [agent, id, meta, calls] of agents) {
    main.push(call(id, 'Agent', { description: `Helper ${agent}`, prompt: 'Look.' }), result(id, [{ type: 'text', text: 'Looked.' }], { toolUseResult: { status: 'completed', agentId: agent } }, '', false));
    fs.writeFileSync(path.join(subs, `agent-${agent}.jsonl`), [rec({ type: 'user', message: { role: 'user', content: 'Look.' } }, agent), ...sub(agent, calls)].join('\n') + '\n');
    fs.writeFileSync(path.join(subs, `agent-${agent}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: `Helper ${agent}`, toolUseId: id, ...meta }));
  }
  fs.writeFileSync(file, main.join('\n') + '\n');
  const read = (await H.historyOf(file)).filter((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult');
  const ends = Object.fromEntries(read.map((e) => [e.event.id, e.event.end || '']));
  eq(['tu-1a', 'tu-1b', 'tu-1c', 'tu-1d', 'tu-1e', 'tu-1f', 'tu-1g', 'tu-1h', 'tu-1i', 'tu-1j'].map((id) => ends[id]),
    ['Stopped', 'Stopped', 'Blocked', 'Blocked', 'Failed', 'Stopped', 'Declined', 'Blocked', 'Failed', ''],
    'history.js: a subagent\'s results read back from its transcript end as the panel shows them; only the settings\' decision is kept, and a subagent in the foreground has no before_run');
  eq(['tu-2a', 'tu-2b', 'tu-3a', 'tu-4a'].map((id) => ends[id]), ['Stopped', 'Declined', 'Stopped', 'Stopped'],
    'history.js: in a subagent run in the background, only a refused call of its last reply that never ran is Declined; it is Stopped once the user stopped the subagent, or when no call was turned down');
};
