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
 * request_user_input in.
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
  eq(a.filter((c) => c.name.startsWith('live-')).every((c) => Array.isArray(c.live) && c.live.some((s) => s.respond) && c.live.some((s) => s.picture)), true, 'each live case has the model answer its message and pictures the page');
  eq([...new Set(kinds(byName.get('web-images')))], ['UserMessage', 'WebSearch', 'ImageView', 'ImageGeneration', 'AgentMessage'], 'the web and image case keeps searches, looks and a made image as items');
  eq([...new Set(kinds(byName.get('agents')))], ['UserMessage', 'AgentMessage', 'CollabAgentToolCall', 'SubAgentActivity', 'Extension'], 'the sub-agent case keeps the sub-agent calls, their activity and a sleep');
  let numbered = true;
  for (const c of a) for (const r of c.rollouts) if (r.lines.some((l, i) => l.ordinal !== i)) numbered = false;
  eq(numbered, true, 'every line has its place in the rollout as its ordinal, as Codex resumes a paginated thread only so');
  eq(a.every((c) => c.rollouts.every((r) => r.lines[0].type === 'session_meta' && r.lines[0].payload.history_mode === 'paginated')), true, 'each rollout is of the paginated history mode');

  const write = (c) => {
    const file = path.join(tmp(`work-items-${c.name}`), 'rollout.jsonl');
    fs.writeFileSync(file, c.rollouts[0].lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    return file;
  };
  const asks = [...items.planUpdatesOf(write(byName.get('questions'))).values()].flatMap((t) => t.asks);
  eq(asks.map((q) => [q.questions.map((x) => x.id), q.answers]), [
    [['target', 'tests'], { target: { answers: ['Release (Recommended)'] }, tests: { answers: ['Yes (Recommended)'] } }],
    [['bucket'], { bucket: { answers: ['user_note: Use the staging bucket instead'] } }],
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
  if (!a.length) bad('no cases'); else ok('the cases are built');
};
