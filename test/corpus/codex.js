// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex part of the test corpus (test/corpus/generate.js): the conversations of plan.js written as Codex writes them
 * under CODEX_HOME (<home>/.codex), which its app-server reads for thread/list, thread/read and thread/turns/list (the
 * calls src/engines/codex/session-list.js and history-read.js make). Checked against `codex app-server` 0.179: it
 * lists these threads from the rollouts alone, building its state database from them as it starts.
 *
 *   sessions/YYYY/MM/DD/rollout-<UTC time>-<thread id>.jsonl   one conversation; its modification time is its last line's
 *   archived_sessions/rollout-...jsonl                         one Codex archived (shape archived)
 *   session_index.jsonl                                        { id, thread_name, updated_at } for each one renamed
 *
 * A rollout is JSON lines { timestamp, type, payload }: session_meta first (id, cwd, originator, cli_version, source:
 * 'vscode' or 'cli' for a person's, 'exec' for `codex exec`, { subagent: { thread_spawn: { parent_thread_id, depth,
 * agent_nickname, agent_role } } } for a sub-agent), then for each turn turn_context, the task_started event, the user's
 * message as a response item and a user_message event, the model's reasoning, messages and calls (function_call and
 * function_call_output for shell, custom_tool_call for apply_patch), a token_count event and task_complete.
 * A compaction is a compacted item with its summary and the context_compacted event before the turn after it. A message
 * the user typed while a turn ran is a user message within that turn; what a Stop hook said after the reply is a
 * hook_prompt user message within the turn, followed by a short reply. A conversation never sent a message (shape
 * empty) is one Codex wrote when it was named before its first turn: its session_meta and its name.
 */
const fs = require('fs');
const path = require('path');
const { rng } = require('./words');
const { turnsOf } = require('./plan');

const CLI_VERSION = '0.179.0';
const MODEL = 'gpt-5.2-codex';
const iso = (ms) => new Date(Math.round(ms)).toISOString();

function idOf(conv, seed) {
  return rng(seed, 'codex', conv.n, conv.parent ? `id-${conv.kind}` : 'id').uuid7(conv.createdAt);
}

/* The rollout file name Codex gives a thread started at `ms`: rollout-2026-12-11T09-00-00-<id>.jsonl, in UTC. */
function rolloutName(ms, id) {
  return `rollout-${iso(ms).slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`;
}

/* Writes `convs` (plan.js headers of agent 'codex') under `home` (CODEX_HOME). Returns { files, bytes, threads: Map of
   key to { id, file } }. */
function writeCodex({ home, convs, seed }) {
  const byKey = new Map(convs.map((c) => [c.key, c]));
  const ids = new Map(convs.map((c) => [c.key, idOf(c, seed)]));
  const out = { files: 0, bytes: 0, threads: new Map() };
  const index = [];
  for (const conv of convs) {
    const id = ids.get(conv.key);
    const r = rng(seed, 'codex', conv.n, conv.parent ? 'records-child' : 'records');
    const lines = linesOf(conv, { r, seed, id, ids, byKey });
    const dir = conv.archivedAt ? path.join(home, 'archived_sessions')
      : path.join(home, 'sessions', iso(conv.createdAt).slice(0, 4), iso(conv.createdAt).slice(5, 7), iso(conv.createdAt).slice(8, 10));
    const file = path.join(dir, rolloutName(conv.createdAt, id));
    fs.mkdirSync(dir, { recursive: true });
    const text = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
    fs.writeFileSync(file, text);
    const t = new Date(Math.round(conv.updatedAt));
    fs.utimesSync(file, t, t);
    out.files++;
    out.bytes += Buffer.byteLength(text);
    out.threads.set(conv.key, { id, file });
    if (conv.titleFrom === 'custom' || conv.shape === 'empty') index.push({ id, thread_name: conv.title || conv.prompt.split(' ').slice(0, 6).join(' '), updated_at: iso(conv.updatedAt), at: conv.updatedAt });
  }
  if (index.length) {
    index.sort((a, b) => a.at - b.at);
    const text = index.map(({ at, ...e }) => JSON.stringify(e)).join('\n') + '\n';
    const file = path.join(home, 'session_index.jsonl');
    fs.writeFileSync(file, text);
    const last = new Date(Math.round(index[index.length - 1].at));
    fs.utimesSync(file, last, last);
    out.files++;
    out.bytes += Buffer.byteLength(text);
  }
  return out;
}

function linesOf(conv, { r, seed, id, ids, byKey }) {
  const lines = [];
  const cwd = conv.folder;
  const parent = conv.parent ? byKey.get(conv.parent) : null;
  const source = conv.kind === 'subagent'
    ? { subagent: { thread_spawn: { parent_thread_id: ids.get(conv.parent), depth: 1, agent_nickname: conv.nickname, agent_role: 'worker' } } }
    : conv.shape === 'exec' ? 'exec' : r.chance(0.7) ? 'vscode' : 'cli';
  const originator = source === 'exec' ? 'codex_exec' : source === 'cli' ? 'codex_cli_rs' : conv.kind === 'subagent' ? (parent && 'codex_vscode') : 'codex_vscode';
  const meta = { id, timestamp: iso(conv.createdAt), cwd, originator, cli_version: CLI_VERSION, source, model_provider: 'openai', base_instructions: null,
    git: { commit_hash: r.hex(40), branch: r.pick(['main', 'dev', `feature/${r.word()}`]), repository_url: null } };
  if (conv.kind === 'subagent') { meta.agent_nickname = conv.nickname; meta.agent_role = 'worker'; }
  const at = (ms, type, payload) => lines.push({ timestamp: iso(ms), type, payload });
  at(conv.createdAt, 'session_meta', meta);
  const turns = conv.shape === 'empty' ? [] : turnsOf(conv, seed);
  let total = 0;
  turns.forEach((t, i) => {
    const turnId = `${String(i + 1).padStart(3, '0')}-${r.hex(8)}`;
    if (t.compaction) {
      const c = t.compaction;
      at(c.at, 'compacted', { message: c.summary, replacement_history: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: turns[0].user }] },
        { type: 'message', role: 'user', content: [{ type: 'input_text', text: c.summary }] }] });
      at(c.at, 'event_msg', { type: 'context_compacted' });
    }
    at(t.at, 'turn_context', { turn_id: turnId, cwd, approval_policy: 'on-request', sandbox_policy: { type: 'workspace-write', network_access: false }, model: MODEL, effort: 'medium',
      summary: 'auto' });
    at(t.at, 'event_msg', { type: 'task_started', turn_id: turnId, model_context_window: 272000 });
    const user = (ms, text) => {
      at(ms, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
      at(ms, 'event_msg', { type: 'user_message', message: text, images: [], local_images: [], text_elements: [] });
    };
    user(t.at, t.user);
    let last = '';
    for (const s of t.steps) {
      if (s.type === 'thinking') {
        at(s.at, 'response_item', { type: 'reasoning', id: `rs_${r.hex(32)}`, summary: [{ type: 'summary_text', text: s.text }], content: null, encrypted_content: null });
        at(s.at, 'event_msg', { type: 'agent_reasoning', text: s.text });
      } else if (s.type === 'text') {
        at(s.at, 'response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: s.text }] });
        at(s.at, 'event_msg', { type: 'agent_message', message: s.text });
        last = s.text;
      } else if (s.type === 'tool') {
        const callId = `call_${r.hex(24)}`;
        if (s.tool === 'edit') {
          const patch = `*** Begin Patch\n*** Update File: ${s.input.file_path}\n@@\n-${s.input.old_string}\n+${s.input.new_string}\n*** End Patch`;
          at(s.at, 'response_item', { type: 'custom_tool_call', status: 'completed', call_id: callId, name: 'apply_patch', input: patch });
          at(s.endAt, 'response_item', { type: 'custom_tool_call_output', call_id: callId, output: JSON.stringify({ output: `Success. Updated the following files:\nM ${s.input.file_path}\n`, metadata: { exit_code: 0, duration_seconds: 0.1 } }) });
        } else {
          const cmd = s.tool === 'bash' ? s.input.command : s.tool === 'read' ? `sed -n '1,200p' ${s.input.file_path}` : `rg -n ${s.input.pattern} ${s.input.path}`;
          at(s.at, 'response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', cmd], workdir: cwd, timeout_ms: 120000 }), call_id: callId });
          at(s.endAt, 'response_item', { type: 'function_call_output', call_id: callId, output: JSON.stringify({ output: s.output, metadata: { exit_code: 0, duration_seconds: Math.round((s.endAt - s.at) / 100) / 10 } }) });
        }
      } else if (s.type === 'interject') {
        user(s.at, s.text);
      } else if (s.type === 'hook') {
        at(s.at, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: `<hook_prompt hook_run_id="stop:${r.hex(8)}">${s.text}</hook_prompt>` }] });
      } else if (s.type === 'agent') {
        const callId = `call_${r.hex(24)}`;
        const child = byKey.get(s.childKey);
        at(s.at, 'response_item', { type: 'function_call', name: 'spawn_agent', arguments: JSON.stringify({ message: child.prompt, agent_type: 'worker' }), call_id: callId });
        at(s.at + 200, 'response_item', { type: 'function_call_output', call_id: callId, output: JSON.stringify({ agent_id: ids.get(s.childKey), nickname: child.nickname }) });
        const waitId = `call_${r.hex(24)}`;
        at(s.at + 400, 'response_item', { type: 'function_call', name: 'wait_agent', arguments: JSON.stringify({ targets: [ids.get(s.childKey)] }), call_id: waitId });
        at(s.endAt, 'response_item', { type: 'function_call_output', call_id: waitId, output: JSON.stringify({ status: { [ids.get(s.childKey)]: { completed: s.report } }, timed_out: false }) });
      }
    }
    total += r.int(8000, 40000);
    at(t.endAt, 'event_msg', { type: 'token_count', info: { total_token_usage: { input_tokens: total, cached_input_tokens: Math.round(total * 0.8), output_tokens: Math.round(total / 20),
      reasoning_output_tokens: 0, total_tokens: Math.round(total * 1.05) }, last_token_usage: null, model_context_window: 272000 }, rate_limits: null });
    at(t.endAt, 'event_msg', { type: 'task_complete', turn_id: turnId, last_agent_message: last || null });
  });
  return lines;
}

module.exports = { writeCodex, idOf, rolloutName, CLI_VERSION };
