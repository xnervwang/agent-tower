// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This module writes rollouts with the kinds of entries Codex records in a conversation. The test corpus and
 * test/vscode/chat/compare/work-items.js use these rollouts.
 *
 * conversation({ id, cwd, start }) starts a rollout in the format `codex app-server` 0.177 uses for its default history
 * mode, "paginated". The first line is session_meta with history_mode set to paginated. Each turn starts with a
 * task_started event followed by a turn_context line. For each entry that produces an item, an item_completed event
 * follows the model's response item and holds the item in Codex's storage format. For apply_patch, the response item is
 * a custom tool call. Each model call is followed by a token_count event. A turn ends with task_complete or
 * turn_aborted. Codex builds a paginated thread's turns from those item_completed events once a client resumes the
 * thread; a call that produces no item (update_plan, request_user_input) appears only as its response items, which
 * Agent Tower reads from the rollout itself.
 *
 * turn({ user, steps, end, took }) adds a turn: `user` the text typed, `steps` its entries in order (step kinds below),
 * `end` 'complete' (default), 'aborted' (stopped by the user), or 'none' (no end event while the turn is still
 * running), `took` the turn's least length in seconds: the turn ends at the later of `took` seconds after its start and
 * a second after its last step. Every word and id is made up and fixed, so the same calls write the same lines.
 *
 * Steps (each is one entry, two seconds after the turn's start or the step before, counted from the end of a command,
 * sleep or question, a question taking four seconds to be answered):
 *   { reasoning: [summary part, ...], raw: [text, ...] }     a reasoning item, its summary parts and raw text
 *   { say: text, phase }                                     a reply, `phase` commentary or final_answer
 *   { command: line, output, exit, status, actions, source } a command run through `/bin/bash -lc <line>`
 *   { patch: [{ path, add | delete | update, move }], status, stdout, stderr }   an apply_patch
 *   { plan: [{ step, status }], explanation }                an update_plan call
 *   { mcp: { server, tool, args, content, structured, isError, error } }  an MCP tool call and its result
 *   { search: { query, action } }                            a web search with `action` in Codex's stored format
 *   { view: path }                                           a view_image call on an image file
 *   { image: { prompt, result, status } }                    an image the model made
 *   { collab: { tool, agents: [{ id, nickname }], prompt, states } }   a sub-agent tool call (spawn_agent, wait, ...)
 *   { subAgent: { kind, threadId, path } }                   a sub-agent's activity (multi-agent v2)
 *   { sleep: ms }                                            a clock.sleep call
 *   { ask: [{ id, header, question, options }], answers }    a request_user_input call and the answers it got
 *   { proposal: text }                                       a plan the model proposes in plan mode
 *   { asyncAsk: [{ title, options }] }                       questions asked without waiting (code mode)
 *   { tokens: n }                                            a model call's token count, n input tokens
 */
const { pathToFileURL } = require('url');

const CLI_VERSION = '0.177.4';
const MODEL = 'gpt-5.5';
const WINDOW = 258400;
const iso = (ms) => new Date(Math.round(ms)).toISOString();
/* Builds turn `n`'s id from conversation id `id`: the fourth group becomes the turn number and the third group's version
   digit becomes "e". Turn ids then differ between conversations, as Codex's do. */
const turnIdOf = (id, n) => { const g = String(id).split('-'); return [g[0], g[1], `e${g[2].slice(1)}`, String(n + 1).padStart(4, '0'), g[4]].join('-'); };
const abs = (cwd, p) => (/^([a-zA-Z]:)?[\\/]/.test(p) ? p : `${cwd.replace(/[\\/]+$/, '')}/${p}`);
const duration = (ms) => ({ secs: Math.floor(ms / 1000), nanos: (ms % 1000) * 1e6 });
/* The parsed_cmd Codex records for a simple command, chosen by the command's first word. */
function parsedOf(line, cwd) {
  const words = line.trim().split(/\s+/);
  if (/^(cat|head|tail|sed)$/.test(words[0]) && words.length > 1) { const name = words[words.length - 1]; return [{ type: 'read', cmd: line, name: name.split('/').pop(), path: name }]; }
  if (/^(ls|find|tree)$/.test(words[0])) return [{ type: 'list_files', cmd: line, path: words.find((w, i) => i > 0 && !w.startsWith('-')) || null }];
  if (/^(rg|grep)$/.test(words[0])) return [{ type: 'search', cmd: line, query: (words.find((w, i) => i > 0 && !w.startsWith('-')) || '').replace(/^"|"$/g, '') || null, path: words.length > 3 ? words[words.length - 1] : null }];
  void cwd;
  return [{ type: 'unknown', cmd: line }];
}

function conversation({ id, cwd, start, model = MODEL, effort = 'medium', source = 'vscode', originator = 'codex_vscode' }) {
  const lines = [];
  let clock = start;
  let turns = 0;
  let total = 0;
  /* A paginated rollout numbers its lines from 0 in `ordinal`; Codex checks the numbers when it resumes the thread. */
  const line = (type, payload, at = clock) => { lines.push({ timestamp: iso(at), ordinal: lines.length, type, payload }); clock = Math.max(clock, at); return payload; };
  line('session_meta', { session_id: id, id, timestamp: iso(start), cwd, runtime_workspace_roots: [cwd], originator, cli_version: CLI_VERSION, source,
    model_provider: 'openai', base_instructions: { text: 'You are a coding agent.' }, history_mode: 'paginated' }, start);

  const turn = ({ user = 'Hello.', steps = [], end = 'complete', took = 0, input = 14000 } = {}) => {
    const t0 = clock + 60000;
    const n = turns++;
    const turnId = turnIdOf(id, n);
    let k = 0;
    let at = t0;
    let lastReply = null;
    const callId = () => `call_${id.slice(-6)}_${n + 1}_${String(++k).padStart(3, '0')}`;
    const done = (item, from, to = from) => line('event_msg', { type: 'item_completed', thread_id: id, turn_id: turnId, item, started_at_ms: from, completed_at_ms: to }, to);
    const resp = (payload, when = at) => line('response_item', { ...payload, internal_chat_message_metadata_passthrough: { turn_id: turnId } }, when);
    const tokens = (inputTokens = input) => {
      total += inputTokens + 300;
      const last = { input_tokens: inputTokens, cached_input_tokens: Math.floor(inputTokens / 2), cache_write_input_tokens: 0, output_tokens: 300, reasoning_output_tokens: 120, total_tokens: inputTokens + 300 };
      line('event_msg', { type: 'token_count', info: { total_token_usage: { ...last, input_tokens: total - 300 * (n + 1), total_tokens: total }, last_token_usage: last,
        last_usage_includes_reasoning: false, model_context_window: WINDOW }, rate_limits: null }, at);
    };
    const fnCall = (name, args, cid, ns) => resp({ type: 'function_call', name, ...(ns ? { namespace: ns } : {}), arguments: JSON.stringify(args), call_id: cid });
    const fnOut = (cid, output) => resp({ type: 'function_call_output', call_id: cid, output });

    line('event_msg', { type: 'task_started', turn_id: turnId, root_turn_id: turnId, started_at: Math.floor(t0 / 1000), model_context_window: WINDOW, collaboration_mode_kind: 'default' }, t0);
    line('turn_context', { turn_id: turnId, root_turn_id: turnId, cwd, approval_policy: 'on-request', sandbox_policy: { type: 'workspace-write' }, model, effort, summary: 'auto' }, t0);
    resp({ type: 'message', role: 'user', content: [{ type: 'input_text', text: user }] }, t0);
    done({ type: 'UserMessage', id: `user_${turnId}`, content: [{ type: 'text', text: user, text_elements: [] }] }, t0);

    for (const s of steps) {
      at += 2000;
      const cid = callId();
      if (s.reasoning || s.raw) {
        resp({ type: 'reasoning', id: `rs_${cid}`, summary: (s.reasoning || []).map((text) => ({ type: 'summary_text', text })), content: s.raw ? s.raw.map((text) => ({ type: 'reasoning_text', text })) : null, encrypted_content: null });
        done({ type: 'Reasoning', id: `rs_${cid}`, summary_text: s.reasoning || [], raw_content: s.raw || [] }, at);
      } else if (s.say !== undefined) {
        resp({ type: 'message', id: `msg_${cid}`, role: 'assistant', content: [{ type: 'output_text', text: s.say, annotations: [] }], ...(s.phase ? { phase: s.phase } : {}) });
        done({ type: 'AgentMessage', id: `msg_${cid}`, content: [{ type: 'Text', text: s.say }], ...(s.phase ? { phase: s.phase } : {}) }, at);
        lastReply = s.say;
        tokens();
      } else if (s.command !== undefined) {
        const exit = s.exit === undefined ? 0 : s.exit;
        const status = s.status || (exit === 0 ? 'completed' : 'failed');
        const output = s.output || '';
        const ms = s.ms || 40;
        fnCall('exec_command', { cmd: s.command, yield_time_ms: 2000 }, cid);
        tokens();
        const item = { type: 'CommandExecution', id: cid, ...(status === 'declined' ? {} : { process_id: String(4000 + n * 100 + k) }), command: ['/bin/bash', '-lc', s.command],
          cwd: pathToFileURL(cwd).href, parsed_cmd: s.actions || parsedOf(s.command, cwd), source: s.source || (status === 'declined' ? 'agent' : 'unified_exec_startup'), status,
          ...(status === 'declined' ? {} : { aggregated_output: output, exit_code: exit, duration: duration(ms) }) };
        done(item, at, at + ms);
        fnOut(cid, status === 'declined' ? 'exec_command failed: CreateProcess { message: "Rejected(\\"rejected by user\\")" }'
          : `Chunk ID: ${cid.slice(-6)}\nWall time: ${(ms / 1000).toFixed(4)} seconds\nProcess exited with code ${exit}\nOriginal token count: ${Math.ceil(output.length / 4)}\nOutput:\n${output}`);
        at += ms;
      } else if (s.patch) {
        const status = s.status || 'completed';
        const changes = {};
        const said = [];
        const text = ['*** Begin Patch'];
        for (const c of s.patch) {
          const p = abs(cwd, c.path);
          if (c.add !== undefined) { changes[p] = { type: 'add', content: c.add }; said.push(`A ${c.path}`); text.push(`*** Add File: ${c.path}`, ...c.add.replace(/\n$/, '').split('\n').map((l) => `+${l}`)); }
          else if (c.delete !== undefined) { changes[p] = { type: 'delete', content: c.delete }; said.push(`D ${c.path}`); text.push(`*** Delete File: ${c.path}`); }
          else { changes[p] = { type: 'update', unified_diff: c.update, move_path: c.move ? abs(cwd, c.move) : null }; said.push(`M ${c.move || c.path}`); text.push(`*** Update File: ${c.path}`, ...(c.move ? [`*** Move to: ${c.move}`] : []), ...c.update.replace(/\n$/, '').split('\n').filter((l) => !/^@@ -/.test(l) || true)); }
        }
        text.push('*** End Patch');
        resp({ type: 'custom_tool_call', status: 'completed', call_id: cid, name: 'apply_patch', input: text.join('\n') });
        tokens();
        const stdout = s.stdout !== undefined ? s.stdout : status === 'completed' ? `Success. Updated the following files:\n${said.join('\n')}\n` : '';
        done({ type: 'FileChange', id: cid, changes, status, stdout, stderr: s.stderr || (status === 'declined' ? 'patch rejected by user' : '') }, at, at + 20);
        resp({ type: 'custom_tool_call_output', call_id: cid, output: status === 'completed' ? `Exit code: 0\nWall time: 0 seconds\nOutput:\n${stdout}` : status === 'declined' ? 'patch rejected by user' : s.stderr || 'apply_patch failed' });
      } else if (s.plan) {
        fnCall('update_plan', { ...(s.explanation ? { explanation: s.explanation } : {}), plan: s.plan }, cid);
        tokens();
        fnOut(cid, 'Plan updated');
      } else if (s.mcp) {
        const m = s.mcp;
        fnCall(m.tool, m.args || {}, cid, `mcp__${m.server}`);
        tokens();
        const result = m.error ? null : { content: m.content || [], ...(m.structured !== undefined ? { structuredContent: m.structured } : {}), ...(m.isError ? { isError: true } : {}) };
        done({ type: 'McpToolCall', id: cid, server: m.server, tool: m.tool, arguments: m.args || {}, readOnlyHint: m.readOnly !== false, status: m.error || m.isError ? 'failed' : 'completed',
          ...(result ? { result } : { error: { message: m.error } }), duration: duration(m.ms || 3) }, at, at + (m.ms || 3));
        fnOut(cid, m.error ? [{ type: 'input_text', text: 'Wall time: 0.0015 seconds\nOutput:' }, { type: 'input_text', text: m.error }]
          : [{ type: 'input_text', text: 'Wall time: 0.0015 seconds\nOutput:' }, ...(m.content || []).map((c) => (c.type === 'image' ? { type: 'input_image', image_url: `data:${c.mimeType};base64,${c.data}` } : { type: 'input_text', text: c.text || '' }))]);
      } else if (s.search) {
        const action = s.search.action || { type: 'search', query: s.search.query };
        resp({ type: 'web_search_call', id: `ws_${cid}`, status: 'completed', action: { ...action, type: action.type.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`) } });
        done({ type: 'WebSearch', id: `ws_${cid}`, query: s.search.query, action }, at);
      } else if (s.view) {
        fnCall('view_image', { path: s.view }, cid);
        tokens();
        done({ type: 'ImageView', id: cid, path: pathToFileURL(abs(cwd, s.view)).href }, at);
        fnOut(cid, [{ type: 'input_image', image_url: 'data:image/png;base64,' }]);
      } else if (s.image) {
        const g = s.image;
        resp({ type: 'image_generation_call', id: `ig_${cid}`, status: g.status || 'completed', revised_prompt: g.prompt, result: g.result || '' });
        done({ type: 'ImageGeneration', id: `ig_${cid}`, status: g.status || 'completed', revised_prompt: g.prompt, result: g.result || '' }, at);
      } else if (s.collab) {
        const c = s.collab;
        const names = { spawn_agent: 'spawn_agent', wait: 'wait_agent', send_input: 'send_input', close_agent: 'close_agent', resume_agent: 'resume_agent' };
        fnCall(names[c.tool] || c.tool, c.args || {}, cid, 'multi_agent_v1');
        tokens();
        const ids = (c.agents || []).map((a) => a.id);
        done({ type: 'CollabAgentToolCall', id: cid, tool: c.tool, status: c.status || 'completed', sender_thread_id: id, receiver_thread_ids: ids,
          receiver_agents: (c.agents || []).map((a) => ({ thread_id: a.id, agent_nickname: a.nickname })), ...(c.prompt ? { prompt: c.prompt } : {}),
          ...(c.tool === 'spawn_agent' ? { model, reasoning_effort: effort } : {}), agents_states: c.states || {} }, at, at + 200);
        fnOut(cid, c.output || '{}');
      } else if (s.subAgent) {
        const a = s.subAgent;
        done({ type: 'SubAgentActivity', model: a.kind === 'started' ? model : null, reasoning_effort: a.kind === 'started' ? effort : null, id: cid, kind: a.kind, agent_thread_id: a.threadId, agent_path: a.path }, at);
      } else if (s.sleep) {
        fnCall('sleep', { duration_ms: s.sleep }, cid, 'clock');
        done({ type: 'Extension', kind: 'clock.sleep', id: cid, durationMs: s.sleep }, at, at + s.sleep);
        fnOut(cid, `Wall time: ${(s.sleep / 1000).toFixed(4)} seconds\nSleep completed.`);
        at += s.sleep;
      } else if (s.ask) {
        fnCall('request_user_input', { questions: s.ask }, cid, 'message_user');
        tokens();
        at += 4000;
        fnOut(cid, JSON.stringify({ answers: s.answers || {} }));
      } else if (s.proposal) {
        done({ type: 'Plan', id: `plan_${cid}`, text: s.proposal }, at);
      } else if (s.asyncAsk) {
        fnCall('request_user_input_async', { questions: s.asyncAsk }, cid, 'functions');
        const text = s.asyncAsk.map((q) => [q.title, ...q.options.map((o) => `- ${o}`)].join('\n')).join('\n\n');
        done({ type: 'AgentMessage', id: cid, content: [{ type: 'Text', text }], phase: 'final_answer', delivery: 'async', questions: s.asyncAsk }, at);
        fnOut(cid, '{"accepted":true}');
      } else if (s.tokens) {
        tokens(s.tokens);
      }
    }
    const finish = Math.max(at + 1000, t0 + took * 1000);
    if (end === 'complete') line('event_msg', { type: 'task_complete', turn_id: turnId, root_turn_id: turnId, last_agent_message: lastReply, started_at: Math.floor(t0 / 1000),
      completed_at: Math.floor(finish / 1000), duration_ms: finish - t0 }, finish);
    else if (end === 'aborted') line('event_msg', { type: 'turn_aborted', turn_id: turnId, reason: 'interrupted' }, finish);
    return turnId;
  };
  return { id, turn, line, lines, get clock() { return clock; } };
}

module.exports = { conversation, turnIdOf, CLI_VERSION, MODEL, WINDOW };
