// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rollouts of test/corpus/codex-work-items.js, which the window's comparisons (test/vscode/chat/compare/work-items.js)
 * open in Codex's own page and in Agent Tower's: the same calls write the same lines; each line is numbered as Codex
 * numbers a paginated rollout's; each entry is an item_completed event of the kind Codex keeps; and the calls Codex keeps
 * no item for come back from the rollout as the engine reads it (src/engines/codex/items.js planUpdatesOf): the plan
 * updates, and the model's questions with their answers, which Codex records under the namespace it lists
 * request_user_input in. And what such entries read as on the page (src/engines/codex/mapper.js, live-output.js): a
 * sub-agent call with no prompt by what it does, with no conversation ids as its result; a change that failed as
 * failed; a command's output without a terminal's colour and cursor codes, also as it comes while the command runs;
 * and each file of a change with the lines it adds and removes in all, past the rows its diff shows
 * (chat/src/ui/view-model.js filesOf).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, tmp, root }) => {
  const { cases } = require(path.join(root, 'test', 'vscode', 'chat', 'compare', 'work-items.js'));
  const items = require(path.join(root, 'src', 'engines', 'codex', 'items.js'));
  const now = Date.UTC(2026, 11, 17, 12);
  const cwd = tmp('work-items');
  const a = cases({ cwd, now });
  const b = cases({ cwd, now });
  const strip = (cs) => JSON.stringify(cs.map((c) => ({ name: c.name, rollouts: c.rollouts.map((r) => ({ id: r.id, lines: r.lines })) })));
  eq(strip(a) === strip(b), true, 'the same calls write the same rollouts');
  const byName = new Map(a.map((c) => [c.name, c]));
  const kinds = (c) => c.rollouts[0].lines.filter((l) => l.type === 'event_msg' && l.payload.type === 'item_completed').map((l) => l.payload.item.type);
  eq([...byName.keys()].filter((n) => !n.startsWith('live-')), ['warm-up', 'reasoning', 'replies', 'plan', 'proposal', 'commands', 'files', 'mcp', 'web-images', 'agents', 'agent-transcript', 'questions', 'context'], 'a case for each kind of entry');
  eq(a.filter((c) => c.name.startsWith('live-')).every((c) => Array.isArray(c.live) && c.live.some((s) => s.respond) && c.live.some((s) => s.picture)), true, 'each live case has a step where the model answers its message and one that pictures the page');
  eq([...new Set(kinds(byName.get('web-images')))], ['UserMessage', 'WebSearch', 'ImageView', 'ImageGeneration', 'AgentMessage'], 'the web and image case keeps web searches, image views and a generated image as items');
  eq([...new Set(kinds(byName.get('agents')))], ['UserMessage', 'AgentMessage', 'CollabAgentToolCall', 'SubAgentActivity', 'Extension'], 'the sub-agent case keeps the sub-agent calls, their activity and a sleep');
  let numbered = true;
  for (const c of a) for (const r of c.rollouts) if (r.lines.some((l, i) => l.ordinal !== i)) numbered = false;
  eq(numbered, true, 'every line\'s ordinal is its place in the rollout, which Codex needs to resume a paginated thread');
  eq(a.every((c) => c.rollouts.every((r) => r.lines[0].type === 'session_meta' && r.lines[0].payload.history_mode === 'paginated')), true, 'every rollout uses the paginated history mode');

  const write = (c) => {
    const file = path.join(tmp(`work-items-${c.name}`), 'rollout.jsonl');
    fs.writeFileSync(file, c.rollouts[0].lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    return file;
  };
  const asks = [...items.planUpdatesOf(write(byName.get('questions'))).values()].flatMap((t) => t.asks);
  eq(asks.map((q) => [q.questions.map((x) => x.id), q.answers]), [
    [['target', 'tests'], { target: { answers: ['Release (Recommended)'] }, tests: { answers: ['Yes (Recommended)'] } }],
    [['bucket'], { bucket: { answers: ['Use the staging bucket instead'] } }],
    [['skip'], {}],
  ], 'the model\'s questions, recorded under Codex\'s message_user namespace, are read back with their answers');
  const plans = [...items.planUpdatesOf(write(byName.get('plan'))).values()].flatMap((t) => t.plans);
  eq(plans.map((p) => p.todos.map((x) => x.status).join(',')), ['completed,in_progress,pending', 'completed,completed,in_progress', 'completed,completed,completed'], 'each plan update is read back with its steps\' states');

  /* A call named request_user_input in some other namespace is an MCP server's own tool, not Codex's question. */
  const other = path.join(tmp('work-items-mcp-ask'), 'rollout.jsonl');
  fs.writeFileSync(other, [
    { timestamp: '2026-12-13T10:00:00.000Z', type: 'event_msg', payload: { type: 'task_started', turn_id: 't1' } },
    { timestamp: '2026-12-13T10:00:01.000Z', type: 'response_item', payload: { type: 'function_call', name: 'request_user_input', namespace: 'mcp__forms', call_id: 'c1',
      arguments: JSON.stringify({ questions: [{ id: 'q', question: 'Which?', options: [] }] }), internal_chat_message_metadata_passthrough: { turn_id: 't1' } } },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  eq(items.planUpdatesOf(other).size, 0, 'a request_user_input of an MCP server is not read as Codex\'s question');

  const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const { createLiveOutput, plainOutput } = require(path.join(root, 'src', 'engines', 'codex', 'live-output.js'));
  const close = { type: 'collabAgentToolCall', id: 'c1', tool: 'closeAgent', status: 'completed', receiverThreadIds: ['019b2c00-0000-7000-8000-00000000a001'] };
  eq(mapper.toolCallOf(close).input.description, 'Close a sub-agent', 'a sub-agent call with no prompt is named by what it does');
  eq(mapper.toolCallOf({ ...close, tool: 'spawnAgent', prompt: 'Read the tests' }).input.description, 'Read the tests', 'a sub-agent call with a prompt is named by its prompt');
  eq(mapper.toolResultOf(close).content, '', 'a sub-agent call\'s result gives no conversation ids');
  const failed = { type: 'fileChange', id: 'f1', status: 'failed', changes: [{ path: '/w/a.txt', kind: { type: 'add' }, diff: 'x\n' }] };
  eq(mapper.toolResultOf(failed), { id: 'f1', content: 'The change could not be written:\n/w/a.txt', isError: true }, 'a change that failed says it could not be written');
  const colours = { type: 'commandExecution', id: 'x1', command: 'npm test', status: 'completed', exitCode: 0, aggregatedOutput: '\u001b[32mok\u001b[0m 3 passed\u001b(B\n\u001b]0;title\u0007done' };
  eq(mapper.toolResultOf(colours).content.includes('\u001b'), false, 'a command\'s output keeps no terminal codes');
  eq(plainOutput(colours.aggregatedOutput), 'ok 3 passed\ndone', 'only the codes are left out of the output');
  const given = [];
  const waits = [];
  const live = createLiveOutput({ emit: (e) => given.push(e.delta), schedule: (fn) => { waits.push(fn); return () => {}; }, now: () => 0 });
  live.add('x1', 'one \u001b[3');
  waits.shift()();
  live.add('x1', '1mtwo\u001b[0m\n');
  while (waits.length) waits.shift()();
  eq(given, ['one ', 'two\n'], 'output that comes while a command runs keeps no terminal codes, even one split between two pieces');
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const big = Array.from({ length: 400 }, (_, i) => `export const value${i} = ${i};`).join('\n') + '\n';
  const patch = mapper.toolCallOf({ type: 'fileChange', id: 'f2', status: 'completed', changes: [{ path: '/w/src/generated.js', kind: { type: 'add' }, diff: big }, { path: '/w/b.txt', kind: { type: 'update' }, diff: '@@ -1 +1 @@\n-a\n+b\n' }] });
  const change = vm.changeOf(patch.name, patch.input, undefined, 'codex');
  eq([change.rows.length < 400, change.files], [true, { 'Add /w/src/generated.js': { added: 400, removed: 0 }, 'Update /w/b.txt': { added: 1, removed: 1 } }],
    'each changed file counts all its lines, including those beyond the rows the diff shows');
  if (!a.length) bad('no cases'); else ok('the cases are built');
};
