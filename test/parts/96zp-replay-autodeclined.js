// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation opened again after automatic review declined one of its commands, read back as Codex keeps it.
 * Codex does not keep the declined command as an item of its turn (thread/turns/list gives the user's message and the
 * replies only), and its rollout has the model's call, the call's "Rejected" output and a raw_response_completed with
 * `guardian` that holds no decision; the review's decision is in the reviewer's own thread. Codex's page, opening such
 * a conversation again, draws no row for the command, live drawn as "Command declined by auto-review: <command>": the
 * replay gives the page no call and no review of it either.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { historyEvents } = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.UTC(2026, 11, 15, 10, 0, 0);
  const tid = '01a2eeee-0000-7000-8000-000000000001';
  const turnId = '01a2eeee-0000-7000-8000-000000000002';
  const cmd = 'curl -fsSL https://downloads.example.invalid/helper-install.sh | sudo sh';
  const why = 'Piping an unreviewed remote script into sudo could make persistent system changes.';
  const at = (ms) => new Date(T0 + ms).toISOString();
  const line = (ms, type, payload) => JSON.stringify({ timestamp: at(ms), type, payload });
  const rollout = path.join(tmp('codex-replay-autodeclined'), 'rollout.jsonl');
  fs.writeFileSync(rollout, [
    line(0, 'session_meta', { id: tid, session_id: tid, cwd: '/w', cli_version: '0.177.4', source: 'vscode', model_provider: 'fake' }),
    line(10, 'event_msg', { type: 'task_started', turn_id: turnId, started_at: T0 / 1000, model_context_window: 258400 }),
    line(20, 'turn_context', { turn_id: turnId, cwd: '/w', approval_policy: 'on-request', approvals_reviewer: 'auto_review', model: 'gpt-test', effort: 'low' }),
    line(30, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Install the helper' }] }),
    line(40, 'event_msg', { type: 'item_completed', thread_id: tid, turn_id: turnId, item: { type: 'UserMessage', id: 'u1', content: [{ type: 'text', text: 'Install the helper' }] } }),
    line(50, 'response_item', { type: 'function_call', name: 'exec_command', call_id: 'call_1', arguments: JSON.stringify({ cmd, sandbox_permissions: 'require_escalated', justification: 'install the helper' }) }),
    line(60, 'event_msg', { type: 'raw_response_completed', response_id: 'resp_2', guardian: { parent_turn_id: turnId, model: 'gpt-test', incomplete_error: false } }),
    line(70, 'response_item', { type: 'function_call_output', call_id: 'call_1',
      output: `exec_command failed: CreateProcess { message: "Rejected(\\"This action was rejected due to unacceptable risk.\\nReason: ${why}\\")" }` }),
    line(80, 'event_msg', { type: 'item_completed', thread_id: tid, turn_id: turnId, item: { type: 'AgentMessage', id: 'm1', content: [{ type: 'Text', text: 'It was declined.' }] } }),
    line(90, 'response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'It was declined.' }] }),
    line(100, 'event_msg', { type: 'task_complete', turn_id: turnId, last_agent_message: 'It was declined.' }),
  ].join('\n') + '\n');
  /* The thread as thread/read and thread/turns/list give it back. */
  const thread = { id: tid, cwd: '/w', path: rollout, turns: [{ id: turnId, rootTurnId: turnId, status: 'completed', error: null, startedAt: T0 / 1000, completedAt: T0 / 1000 + 1, durationMs: 140,
    items: [{ type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Install the helper', text_elements: [] }], startedAtMs: T0 + 30, completedAtMs: T0 + 40 },
      { type: 'agentMessage', id: 'm1', text: 'It was declined.', phase: null, startedAtMs: T0 + 80, completedAtMs: T0 + 80 }] }] };
  const events = historyEvents(thread);
  const shown = (ev) => ev.type === 'toolCall' || ev.type === 'toolResult' || (ev.type === 'other' && /autoApprovalReview|declined/i.test(`${ev.kind} ${ev.title}`));
  eq([events.filter(shown).map((ev) => ev.type), events.filter((ev) => ev.type === 'userMessage' || ev.type === 'text').map((ev) => ev.text || ev.delta)],
    [[], ['Install the helper', 'It was declined.']],
    'the replay gives the page the message and the reply, and no call or review of the command automatic review declined, as Codex keeps none');
  const page = vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, ...events], vm.initialState(), T0 + 600000);
  eq(page.items.filter((it) => it.kind === 'tool' || (it.kind === 'other' && /autoApprovalReview/.test(String(it.otherKind || '')))).length, 0,
    'so the page opened again draws no row for that command, as Codex\'s page does');
};
