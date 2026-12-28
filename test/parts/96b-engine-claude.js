// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine (src/engines/claude/): the program's arguments, the stream-json protocol, the program's
 * messages as agent events, Claude Code's transcripts, and the engine's conversations, run against a
 * stand-in program (fakeProgram below). The messages are shaped like those of Claude Code 2.1.346 run with
 * --include-partial-messages and --replay-user-messages, with made-up ids.
 */
const fs = require('fs');
const path = require('path');
const { PassThrough } = require('stream');

/*
 * The stand-in answers the control requests the engine sends and plays one turn per user message, chosen by the
 * message's text:
 *
 *   tool: <command>   a Bash call that asks for permission; if allowed, its result is <command> without `echo `,
 *                     if denied, an error
 *   edit: <json>      a call of the tool and input that the JSON's `tool` and `input` give (an Edit, MultiEdit or
 *                     Write), which asks for permission with the JSON's `reason` as the request's decision_reason;
 *                     it changes no file
 *   step              a Bash call that runs without asking for 600 ms; the reply is "stepped"
 *   ask               an AskUserQuestion call; the reply says which option was chosen
 *   subagent          a Task call whose subagent replies, then the call's result
 *   slow              text every 100 ms until interrupted
 *   pause             the reply "paused" after a second and a half, as a turn that takes a while
 *   fail              a turn that ends with a throttling error
 *   crash             the process exits in the middle of the turn, with a line on stderr
 *   anything else     the reply "echo: <text>", streamed in two parts
 *
 * A message that comes while a turn runs waits, as it does in Claude Code: a turn takes the messages that waited after
 * its next tool result, replaying each, and its reply then ends with ", and read: <their texts>"; otherwise the next
 * turn starts with all of them once the turn has ended, replaying each but the last alone and then the last with the
 * text of all of them, the turn's text. A replay keeps the uuid the message came with. Messages that waited are run
 * after an interrupted turn, and before the stand-in exits at the end of its input.
 *
 * Its arguments, its folder, a few variables and the time are appended to FAKE_CLAUDE_LOG as one JSON line per start,
 * each message it reads adds a line with its text and the time (`received`), each message it starts on, as it replays
 * it, a line with its text (`ran`), and each rename_session request adds a line too.
 */
function fakeProgram() {
  const fs = require('fs');

  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  /* FAKE_SESSIONS_DIR: the record of the open session Claude Code keeps in its sessions folder while it runs. */
  if (process.env.FAKE_SESSIONS_DIR) {
    const rec = require('path').join(process.env.FAKE_SESSIONS_DIR, `${process.pid}.json`);
    fs.mkdirSync(process.env.FAKE_SESSIONS_DIR, { recursive: true });
    fs.writeFileSync(rec, JSON.stringify({ pid: process.pid, sessionId: opt('--session-id') || opt('--resume'), kind: 'interactive', entrypoint: 'sdk-cli', cwd: process.cwd() }));
    process.on('exit', () => { try { fs.unlinkSync(rec); } catch (_) { /* gone */ } });
  }
  /* FAKE_SETTINGS_MODEL stands for a model the user's settings choose, which the default model's entry does not know. */
  let model = opt('--model') || process.env.FAKE_SETTINGS_MODEL || 'claude-fake-1';
  /* The effort set by --effort or apply_flag_settings; without one the program's own, medium. */
  let effortLevel = opt('--effort') || '';
  /* The permission mode it was started in, or set later, which it says as the program does. */
  let permissionMode = opt('--permission-mode') || 'default';
  /* The command a `fg` turn runs in the foreground, until it ends or background_tasks moves it. */
  let foreground = null;
  /* The commands an `fgkeep` turn left running in the background, by task id: their call's id. stop_task ends one. */
  const kept = new Map();
  /* The tasks running in the background, by task id: what background_tasks_changed lists, whole, each time it changes,
     as Claude Code sends it. */
  const backgrounded = new Map();
  const listChanged = () => out({ type: 'system', subtype: 'background_tasks_changed', tasks: [...backgrounded.values()], ...base() });
  if (process.env.FAKE_CLAUDE_LOG) {
    const env = {};
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'FAKE_CHANNEL', 'CLAUDE_CONFIG_DIR']) env[k] = process.env[k] === undefined ? null : process.env[k];
    fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, args, env, cwd: process.cwd(), at: Date.now(), panel: process.env.AGENT_WORK_PLAN_PANEL_SESSION || null }) + '\n');
  }

  /* How long a `fg` turn's command runs when nothing moves it to the background. */
  const FG_MS = Number(process.env.FAKE_FG_MS) || 8000;
  let seq = 0, cost = 0, interrupted = false;
  const id = (p) => `${p}_fake_${++seq}`;
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const base = () => ({ session_id: sessionId, uuid: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}` });
  const pendingAnswers = new Map();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waiting = [];
  const textOf = (m) => (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  const replay = (m, content) => {
    if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, ran: textOf(m), at: Date.now() }) + '\n');
    out({ type: 'user', message: { role: 'user', content: content || m.message.content }, parent_tool_use_id: null, ...base(), ...(m.uuid ? { uuid: m.uuid } : {}), isReplay: true });
  };
  /* The texts of the messages that waited, which the turn takes now. */
  function takeWaiting() {
    const batch = waiting.splice(0);
    for (const m of batch) replay(m);
    return batch.map(textOf);
  }
  const read = (taken) => (taken.length ? `, and read: ${taken.join(' | ')}` : '');

  /* A denial with `interrupt` set, which the engine sends on abort(), ends the turn. */
  function ask(request) {
    const requestId = id('perm');
    out({ type: 'control_request', request_id: requestId, request });
    return new Promise((resolve) => pendingAnswers.set(requestId, resolve)).then((r) => { if (r && r.interrupt) interrupted = true; return r; });
  }

  function streamText(msgId, index, text, parent = null) {
    out({ type: 'stream_event', event: { type: 'content_block_start', index, content_block: { type: 'text', text: '' } }, parent_tool_use_id: parent, api_message_id: msgId, ...base() });
    const half = Math.ceil(text.length / 2);
    for (const part of [text.slice(0, half), text.slice(half)]) {
      if (part) out({ type: 'stream_event', event: { type: 'content_block_delta', index, delta: { type: 'text_delta', text: part } }, parent_tool_use_id: parent, api_message_id: msgId, ...base() });
    }
    out({ type: 'assistant', message: { model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: parent, ...base() });
    out({ type: 'stream_event', event: { type: 'content_block_stop', index }, parent_tool_use_id: parent, api_message_id: msgId, ...base() });
  }

  function call(msgId, stop, usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 }) {
    out({ type: 'stream_event', event: { type: 'message_delta', delta: { stop_reason: stop }, usage }, parent_tool_use_id: null, api_message_id: msgId, ...base() });
    out({ type: 'stream_event', event: { type: 'message_stop' }, parent_tool_use_id: null, api_message_id: msgId, ...base() });
  }

  function result(fields = {}) {
    cost += 0.01;
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: Number(cost.toFixed(4)),
      usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100, cache_creation_input_tokens: 20 },
      modelUsage: { [model]: { contextWindow: 200000, costUSD: cost } }, num_turns: 1, result: '', ...base(), ...fields });
  }

  async function turn(text) {
    interrupted = false;
    const msgId = id('msg');
    out({ type: 'stream_event', event: { type: 'message_start', message: { model, id: msgId, role: 'assistant', content: [] } }, parent_tool_use_id: null, api_message_id: msgId, ...base() });
    if (text.startsWith('tool:')) {
      const command = text.slice(5).trim();
      const toolId = id('toolu');
      out({ type: 'assistant', message: { model, id: msgId, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: 'Bash', input: { command, description: 'Run the command' } }] }, parent_tool_use_id: null, ...base() });
      call(msgId, 'tool_use');
      const r = await ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input: { command, description: 'Run the command' }, description: 'Run the command',
        permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: command }], behavior: 'allow', destination: 'session' }], tool_use_id: toolId });
      if (interrupted) return interruptedEnd();
      const allowed = r && r.behavior === 'allow';
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: allowed ? command.replace(/^echo\s+/, '') : String(r && r.message || 'denied'), is_error: !allowed }] },
        parent_tool_use_id: null, ...base(), tool_use_result: { stdout: allowed ? command : '' } });
      const taken = takeWaiting();
      const next = id('msg');
      streamText(next, 0, (allowed ? `ran it${r.updatedPermissions && r.updatedPermissions.length ? ' and kept the rule' : ''}` : 'it was denied') + read(taken));
      call(next, 'end_turn');
      return result();
    }
    if (text.startsWith('edit:')) {
      const { tool, input, reason } = JSON.parse(text.slice(5));
      const toolId = id('toolu');
      out({ type: 'assistant', message: { model, id: msgId, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: tool, input }] }, parent_tool_use_id: null, ...base() });
      call(msgId, 'tool_use');
      const r = await ask({ subtype: 'can_use_tool', tool_name: tool, display_name: tool, input, description: String(input.file_path || '').split('/').pop(),
        ...(reason ? { decision_reason: reason } : {}), tool_use_id: toolId });
      if (interrupted) return interruptedEnd();
      const allowed = r && r.behavior === 'allow';
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: allowed ? 'The file has been updated.' : String((r && r.message) || 'denied'), is_error: !allowed }] },
        parent_tool_use_id: null, ...base() });
      const next = id('msg');
      streamText(next, 0, allowed ? 'edited it' : 'it was denied');
      call(next, 'end_turn');
      return result();
    }
    if (text === 'step') {
      const toolId = id('toolu');
      out({ type: 'assistant', message: { model, id: msgId, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: 'sleep 0.6', description: 'Wait a moment' } }] }, parent_tool_use_id: null, ...base() });
      call(msgId, 'tool_use');
      await sleep(600);
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: '', is_error: false }] }, parent_tool_use_id: null, ...base() });
      const taken = takeWaiting();
      const next = id('msg');
      streamText(next, 0, `stepped${read(taken)}`);
      call(next, 'end_turn');
      return result();
    }
    if (text === 'fg' || text === 'fgkeep') {
      const toolId = id('toolu'), taskId = id('task');
      out({ type: 'assistant', message: { model, id: msgId, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: 'make all', description: 'Build everything' } }] }, parent_tool_use_id: null, ...base() });
      call(msgId, 'tool_use');
      const moved = await new Promise((resolve) => {
        foreground = { toolId, resolve: () => resolve(true) };
        setTimeout(() => out({ type: 'system', subtype: 'task_started', task_id: taskId, tool_use_id: toolId, description: 'Build everything', is_backgrounded: false, task_type: 'local_bash', ...base() }), 200);
        setTimeout(() => resolve(false), FG_MS);
      });
      foreground = null;
      if (moved) {
        backgrounded.set(taskId, { task_id: taskId, task_type: 'local_bash', description: 'Build everything', start_time: Date.now() });
        listChanged();
        out({ type: 'system', subtype: 'task_updated', task_id: taskId, patch: { is_backgrounded: true }, ...base() });
      }
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: moved ? `Command was manually backgrounded by user with ID: ${taskId}.` : 'built', is_error: false }] },
        parent_tool_use_id: null, ...base() });
      const next = id('msg');
      streamText(next, 0, moved ? 'it goes on in the background' : 'it finished');
      call(next, 'end_turn');
      result();
      if (moved && text === 'fgkeep') kept.set(taskId, toolId);
      else if (moved) {
        setTimeout(() => {
          out({ type: 'system', subtype: 'task_notification', task_id: taskId, tool_use_id: toolId, status: 'completed', summary: 'Background command "Build everything" completed (exit code 0)', output_file: '', ...base() });
          backgrounded.delete(taskId);
          listChanged();
        }, 300);
      }
      return undefined;
    }
    /* A command run in the background that ends BG_OWN_MS after the turn; the program then begins a turn of its own for
       its notice, as Claude Code does: it reports status 'requesting', and the turn's first content comes OWN_MS later. */
    if (text === 'bgown') {
      const toolId = id('toolu'), taskId = id('task');
      out({ type: 'assistant', message: { model, id: msgId, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: 'make all', description: 'Build everything', run_in_background: true } }] }, parent_tool_use_id: null, ...base() });
      call(msgId, 'tool_use');
      backgrounded.set(taskId, { task_id: taskId, task_type: 'local_bash', description: 'Build everything', start_time: Date.now() });
      listChanged();
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: `Command running in background with ID: ${taskId}.`, is_error: false }] }, parent_tool_use_id: null, ...base() });
      const next = id('msg');
      streamText(next, 0, 'started in the background');
      call(next, 'end_turn');
      result();
      setTimeout(() => {
        out({ type: 'system', subtype: 'task_notification', task_id: taskId, tool_use_id: toolId, status: 'completed', summary: 'Background command "Build everything" completed (exit code 0)', output_file: '', ...base() });
        backgrounded.delete(taskId);
        listChanged();
        running = true;
        out({ type: 'system', subtype: 'status', status: 'requesting', ...base() });
        setTimeout(() => {
          const own = id('msg');
          out({ type: 'stream_event', event: { type: 'message_start', message: { model, id: own, role: 'assistant', content: [] } }, parent_tool_use_id: null, api_message_id: own, ...base() });
          streamText(own, 0, 'the build finished');
          call(own, 'end_turn');
          result();
          if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, ownTurn: true, at: Date.now() }) + '\n');
          running = false;
          if (ended) process.exit(0);
        }, Number(process.env.FAKE_OWN_MS) || 1500);
      }, Number(process.env.FAKE_BG_OWN_MS) || 300);
      return undefined;
    }
    if (text === 'ask') {
      const toolId = id('toolu');
      const questions = [{ question: 'Which colour?', header: 'Colour', options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cold' }], multiSelect: false }];
      out({ type: 'assistant', message: { model, id: msgId, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: 'AskUserQuestion', input: { questions } }] }, parent_tool_use_id: null, ...base() });
      const r = await ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions }, tool_use_id: toolId });
      if (interrupted) return interruptedEnd();
      const answer = r && r.behavior === 'allow' && r.updatedInput && r.updatedInput.answers ? r.updatedInput.answers['Which colour?'] : 'none';
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: `answer: ${answer}`, is_error: !(r && r.behavior === 'allow') }] }, parent_tool_use_id: null, ...base() });
      const next = id('msg');
      streamText(next, 0, `you chose ${answer}`);
      call(next, 'end_turn');
      return result();
    }
    if (text === 'subagent') {
      const toolId = id('toolu');
      out({ type: 'assistant', message: { model, id: msgId, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: 'Task', input: { description: 'Look around', prompt: 'look', subagent_type: 'general-purpose' } }] }, parent_tool_use_id: null, ...base() });
      call(msgId, 'tool_use');
      const sub = id('msg');
      streamText(sub, 0, 'found two files', toolId);
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: [{ type: 'text', text: 'two files' }] }] }, parent_tool_use_id: null, ...base() });
      const next = id('msg');
      streamText(next, 0, 'the subagent found two files');
      call(next, 'end_turn');
      return result();
    }
    if (text === 'slow') {
      out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, parent_tool_use_id: null, api_message_id: msgId, ...base() });
      for (let i = 1; i <= 100 && !interrupted; i++) {
        out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `${i} ` } }, parent_tool_use_id: null, api_message_id: msgId, ...base() });
        await sleep(100);
      }
      return interruptedEnd();
    }
    /* A turn that takes a while to answer; `pause long` gives a loaded machine more time to send the next message. */
    if (text === 'pause' || text === 'pause long') {
      await sleep(text === 'pause long' ? 4000 : 1500);
      streamText(msgId, 0, 'paused');
      call(msgId, 'end_turn');
      return result();
    }
    if (text === 'fail') {
      return result({ subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'api_error', api_error_status: 429, errors: ['Too many requests'] });
    }
    if (text === 'crash') {
      process.stderr.write('fake: lost the connection to the model\n');
      process.exit(3);
    }
    streamText(msgId, 0, `echo: ${text}`);
    call(msgId, 'end_turn');
    return result();
  }

  function interruptedEnd() {
    out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] }, parent_tool_use_id: null, ...base() });
    result({ subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming' });
  }

  function onControl(m) {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    const fail = (error) => out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error } });
    if (req.subtype === 'initialize') {
      /* FAKE_SLOW_INIT stands for a program slow to start: its answer comes that many milliseconds late. */
      setTimeout(() => ok({ commands: [{ name: 'review', description: 'Review the changes', argumentHint: '' }],
        models: [{ value: 'default', resolvedModel: 'claude-fake-1', displayName: 'Default', description: 'The default model', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] },
          { value: 'claude-fake-2', resolvedModel: 'claude-fake-2', displayName: 'Fake Two', description: 'Another model', supportsEffort: false }],
        current_permission_mode: permissionMode, account: { apiProvider: 'firstParty' }, claude_code_version: '2.1.346', pid: process.pid }), Number(process.env.FAKE_SLOW_INIT) || 0);
    } else if (req.subtype === 'set_model') {
      if (req.model === 'restricted') out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'Model "restricted" is restricted by your organization\'s settings.', error_code: 'restricted_by_org' } });
      else { model = req.model; ok({ model }); }
    } else if (req.subtype === 'interrupt') {
      interrupted = true;
      for (const [rid, resolve] of pendingAnswers) { pendingAnswers.delete(rid); out({ type: 'control_cancel_request', request_id: rid }); resolve(null); }
      ok({ still_queued: waiting.map((w) => w.uuid).filter(Boolean) });
    } else if (req.subtype === 'get_settings' && !process.env.FAKE_NO_SETTINGS) {
      /* A program before get_settings (FAKE_NO_SETTINGS) answers it as any request it does not know. */
      /* FAKE_NO_EFFORT: a program that names no effort it applies, as for a model that takes none. */
      ok({ effective: {}, sources: [], applied: { model, ...(process.env.FAKE_NO_EFFORT ? {} : { effort: effortLevel || 'medium' }) } });
    } else if (req.subtype === 'apply_flag_settings') {
      const s = req.settings || {};
      if (Object.prototype.hasOwnProperty.call(s, 'effortLevel')) effortLevel = s.effortLevel || '';
      if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, flags: s }) + '\n');
      ok({});
    } else if (req.subtype === 'set_permission_mode') { permissionMode = req.mode || permissionMode; ok({}); }
    else if (req.subtype === 'background_tasks') {
      if (process.env.FAKE_NO_BACKGROUND) fail('Background tasks are disabled in this session.');
      else if (foreground && foreground.toolId === req.tool_use_id) { const f = foreground; foreground = null; ok({ backgrounded: true }); f.resolve(); }
      else ok({ backgrounded: false });
    } else if (req.subtype === 'stop_task') {
      /* As Claude Code does: the task's end comes before the answer, and an id it does not know is answered all the same. */
      const toolId = kept.get(req.task_id);
      if (toolId !== undefined) {
        kept.delete(req.task_id);
        out({ type: 'system', subtype: 'task_updated', task_id: req.task_id, patch: { status: 'killed' }, ...base() });
        out({ type: 'system', subtype: 'task_notification', task_id: req.task_id, tool_use_id: toolId, status: 'stopped', summary: 'Background command "Build everything" was stopped', output_file: '', ...base() });
        backgrounded.delete(req.task_id);
        listChanged();
      }
      ok({});
    } else if (req.subtype === 'get_context_usage') {
      /* An estimate (detail: summary) counts the files itself; the full answer asks the model, which counts them apart. */
      const estimate = req.detail === 'summary';
      ok({ categories: [
        { id: 'system_prompt', name: 'System prompt', tokens: 2400, color: 'promptBorder', kind: 'used' },
        { id: 'system_tools_deferred', name: 'System tools (deferred)', tokens: 9000, color: 'inactive', isDeferred: true, kind: 'deferred' },
        { id: 'memory_files', name: 'Memory files', tokens: estimate ? 190 : 1200, color: 'claude', kind: 'used' },
        { id: 'messages', name: 'Messages', tokens: 6400, color: 'purple', kind: 'used' },
        { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: 33000, color: 'inactive', kind: 'buffer' },
        { id: 'free_space', name: 'Free space', tokens: 157000, color: 'promptBorder', kind: 'free' }],
      totalTokens: estimate ? 8990 : 10000, maxTokens: 200000, rawMaxTokens: 200000, percentage: 5, autoCompactThreshold: 167000, isAutoCompactEnabled: true, model,
      memoryFiles: [{ path: `${process.cwd()}/CLAUDE.md`, type: 'Project', tokens: estimate ? 190 : 1200 }], agents: [], gridRows: [[{ color: 'claude', isFilled: true }]], mcpTools: [] });
    }
    else if (req.subtype === 'rename_session') {
      if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, renamed: req.title, session: req.session_id }) + '\n');
      ok({});
    }
    else out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Unsupported: ${req.subtype}` } });
  }

  /* Runs turns while messages wait. */
  let running = false, ended = false;
  async function pump() {
    running = true;
    while (waiting.length) {
      const batch = waiting.splice(0);
      for (const m of batch.slice(0, -1)) replay(m);
      out({ type: 'system', subtype: 'init', model, permissionMode, tools: ['Bash', 'Task', 'AskUserQuestion'], cwd: process.cwd(), ...base() });
      const last = batch[batch.length - 1];
      replay(last, batch.length > 1 ? batch.flatMap((m, n) => (m.message.content || []).map((b) => (b.type === 'text' && n < batch.length - 1 ? { ...b, text: `${b.text}\n` } : b))) : undefined);
      await turn(batch.map(textOf).join('\n'));
    }
    running = false;
    if (ended) process.exit(0);
  }

  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'control_response') {
        const resolve = pendingAnswers.get(m.response.request_id);
        if (resolve) { pendingAnswers.delete(m.response.request_id); resolve(m.response.response); }
      } else if (m.type === 'user') {
        if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, received: textOf(m), at: Date.now() }) + '\n');
        waiting.push(m);
        if (!running) pump();
      }
    }
  });
  process.stdin.on('end', () => { ended = true; if (!running) process.exit(0); });
}

/* The stream-json protocol */
async function protocolPart({ eq, ok, bad, tmp, wait, root }) {
  const { createProtocol } = require(path.join(root, 'src', 'engines', 'claude', 'protocol.js'));
  const pair = (extra = {}) => {
    const output = new PassThrough(), input = new PassThrough();
    const sent = [], messages = [], noise = [];
    let closed = 0;
    input.setEncoding('utf8');
    input.on('data', (d) => { for (const l of String(d).split('\n')) if (l) sent.push(JSON.parse(l)); });
    const p = createProtocol({ output, input, onMessage: (m) => messages.push(m), onNoise: (l) => noise.push(l), onClose: () => { closed++; }, ...extra });
    return { p, output, sent, messages, noise, closedCount: () => closed };
  };

  /* Lines */
  {
    const t = pair();
    t.output.write('{"type":"system","subtype":"init","session_id"');
    t.output.write(':"s1"}\n{"type":"assistant"}\r\n not json\n');
    await wait(10);
    eq([t.messages.map((m) => m.type), t.noise], [['system', 'assistant'], ['not json']], 'a message split across chunks is read whole, CRLF is fine, and a line that is not JSON is noise');
  }

  /* Requests from here */
  {
    const t = pair();
    const a = t.p.request('initialize', { hooks: null });
    const b = t.p.request('set_model', { model: 'x' });
    await wait(10);
    eq(t.sent.map((m) => [m.type, m.request.subtype]), [['control_request', 'initialize'], ['control_request', 'set_model']], 'each request goes out as a control_request');
    const [ia, ib] = t.sent.map((m) => m.request_id);
    t.output.write(JSON.stringify({ type: 'control_response', response: { subtype: 'error', request_id: ib, error: 'Model "x" is restricted', error_code: 'restricted_by_org', model: 'y' } }) + '\n');
    t.output.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: ia, response: { models: [1] } } }) + '\n');
    const got = await a;
    const err = await b.catch((e) => e);
    eq([got, err.message, err.code, err.model, ia !== ib, t.p.waiting], [{ models: [1] }, 'Model "x" is restricted', 'restricted_by_org', 'y', true, 0],
      'a success resolves with its response and an error rejects with its message, code and fields, whatever the order');
    const slow = await t.p.request('interrupt', {}, { timeout: 30 }).catch((e) => e.code);
    eq(slow, 'timeout', 'a request that times out is rejected');
  }

  /* Requests from the program */
  {
    const t = pair();
    let seen = null;
    t.p.handle('can_use_tool', async (req, ctx) => { seen = [req.tool_name, ctx.requestId]; return { behavior: 'allow', updatedInput: req.input }; });
    t.p.handle('slow_one', (req, ctx) => new Promise((resolve) => ctx.signal.addEventListener('abort', () => resolve({ late: true }))));
    t.p.handle('broken', () => { throw new Error('no good'); });
    for (const [rid, subtype] of [['r1', 'can_use_tool'], ['r2', 'unknown_thing'], ['r3', 'broken'], ['r4', 'slow_one']]) {
      t.output.write(JSON.stringify({ type: 'control_request', request_id: rid, request: { subtype, tool_name: 'Bash', input: { command: 'ls' } } }) + '\n');
    }
    t.output.write(JSON.stringify({ type: 'control_cancel_request', request_id: 'r4' }) + '\n');
    await wait(20);
    const answers = t.sent.map((m) => [m.response.request_id, m.response.subtype, m.response.response || m.response.error]).sort((x, y) => (x[0] < y[0] ? -1 : 1));
    eq([seen, answers], [['Bash', 'r1'], [['r1', 'success', { behavior: 'allow', updatedInput: { command: 'ls' } }], ['r2', 'error', 'Unsupported control request: unknown_thing'], ['r3', 'error', 'no good']]],
      'a handler\'s result is the success response; an unknown subtype and a handler that throws get an error; a cancelled one gets nothing');
  }

  /* The end */
  {
    const t = pair();
    const pending = t.p.request('initialize');
    t.output.end();
    const e = await pending.catch((x) => x.code);
    const after = await t.p.request('interrupt').catch((x) => x.code);
    eq([e, after, t.p.closed, t.closedCount(), t.p.send({ type: 'user' })], ['closed', 'closed', true, 1, false],
      'when the output ends, requests fail, nothing more is sent and onClose runs once');
  }
}

/* Messages as agent events */
async function mapperPart({ eq, ok, bad, tmp, wait, root }) {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const S = '5b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const T = '2026-12-01T10:00:00.000Z', AT = Date.parse(T);
  const se = (event, msgId, parent = null) => ({ type: 'stream_event', event, session_id: S, parent_tool_use_id: parent, api_message_id: msgId });
  const assistant = (msgId, block, parent = null) => ({ type: 'assistant', message: { model: 'claude-x', id: msgId, role: 'assistant', content: [block] }, parent_tool_use_id: parent, session_id: S, timestamp: T });
  const feedAll = (m, msgs) => msgs.flatMap((x) => m.feed(x));
  const types = (evs) => evs.map((e) => e.type);

  /* Two replies in one turn with nothing between them (a stop hook had the model write again), the usage of a call
     whose message_delta gives only output tokens, and a tool error in its <tool_use_error> wrapper. */
  {
    const m = M.createMapper({ now: () => AT });
    m.feed({ type: 'system', subtype: 'init', session_id: S, model: 'claude-x', permissionMode: 'default', tools: ['Bash'] });
    m.startTurn('t0');
    const evs = feedAll(m, [
      se({ type: 'message_start', message: { model: 'claude-x', id: 'm7', usage: { input_tokens: 3, cache_read_input_tokens: 40000, cache_creation_input_tokens: 200, output_tokens: 1 } } }, 'm7'),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Set in sync.yml.' } }, 'm7'),
      se({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } }, 'm7'),
      assistant('m7', { type: 'text', text: 'Set in sync.yml.' }),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Done.' } }, 'm8'),
      assistant('m8', { type: 'text', text: 'Done.' }),
      assistant('m9', { type: 'tool_use', id: 'tu9', name: 'Glob', input: { pattern: '*' } }),
      { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu9', content: '<tool_use_error>Error: No such tool available: Glob</tool_use_error>', is_error: true }] }, session_id: S, parent_tool_use_id: null, uuid: 'u-9', timestamp: T },
      assistant('m10', { type: 'text', text: 'Then by hand.' }),
    ]);
    const usage = evs.find((e) => e.type === 'usage');
    eq([evs.filter((e) => e.type === 'text').map((e) => e.delta), usage && usage.contextUsed, (evs.find((e) => e.type === 'toolResult') || {}).content],
      [['Set in sync.yml.', '\n\nDone.', 'Then by hand.'], 40212, 'Error: No such tool available: Glob'],
      'a second reply in a turn starts a paragraph of its own (not after a tool call), a call\'s context counts the input message_start gave, and a tool error comes without its wrapper');
  }

  /* A turn begun here: thinking, a tool call, its result, then text */
  {
    const m = M.createMapper({ now: () => AT });
    m.feed({ type: 'system', subtype: 'init', session_id: S, model: 'claude-x', permissionMode: 'default', tools: ['Bash'] });
    m.startTurn('t1');
    const evs = feedAll(m, [
      { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'run it' }] }, session_id: S, parent_tool_use_id: null, uuid: 'u-1', timestamp: T, isReplay: true },
      se({ type: 'message_start', message: { model: 'claude-x', id: 'm1' } }, 'm1'),
      se({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } }, 'm1'),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Let me ' } }, 'm1'),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'run it.' } }, 'm1'),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } }, 'm1'),
      assistant('m1', { type: 'thinking', thinking: 'Let me run it.', signature: 'sig' }),
      se({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu1', name: 'Bash', input: {} } }, 'm1'),
      se({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"command":"ls"}' } }, 'm1'),
      assistant('m1', { type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'ls', description: 'List' } }),
      se({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { input_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 50, output_tokens: 8 } }, 'm1'),
      { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu1', content: 'a.txt', is_error: false }] }, session_id: S, parent_tool_use_id: null, uuid: 'u-2', timestamp: T },
      se({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, 'm2'),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'There is ' } }, 'm2'),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'a.txt.' } }, 'm2'),
      assistant('m2', { type: 'text', text: 'There is a.txt.' }),
      se({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 3, cache_read_input_tokens: 1100, cache_creation_input_tokens: 0, output_tokens: 6 } }, 'm2'),
      { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: 0.25, session_id: S,
        usage: { input_tokens: 5, output_tokens: 14, cache_read_input_tokens: 2100, cache_creation_input_tokens: 50 }, modelUsage: { 'claude-x': { contextWindow: 200000 } } },
    ]);
    eq(types(evs), ['userMessage', 'thinkingTokens', 'thinkingTokens', 'reasoning', 'reasoning', 'toolCall', 'usage', 'toolResult', 'text', 'text', 'usage', 'usage', 'turnEnd'],
      'reasoning and text come from the deltas, not again from the whole blocks, the thinking block\'s estimate (0, then null as its text starts) before them; the tool call comes from its whole block and its result from the user message');
    const by = (t) => evs.filter((e) => e.type === t);
    eq([by('userMessage')[0], by('toolCall')[0], by('toolResult')[0]],
      [{ type: 'userMessage', text: 'run it', at: AT, messageId: 'u-1' }, { type: 'toolCall', id: 'tu1', name: 'Bash', input: { command: 'ls', description: 'List' }, at: AT, replyId: 'm1' },
        { type: 'toolResult', id: 'tu1', content: 'a.txt', isError: false, at: AT }],
      'the echoed message keeps its id, the tool call and result carry the call\'s id, and the tool call the model\'s reply it is part of');
    const last = by('usage').pop();
    eq([by('usage')[0].contextUsed, last.costUsd, last.contextUsed, last.contextWindow, by('turnEnd')[0]],
      [1060, 0.25, 1109, 200000, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: AT }],
      'usage gives the context each call took, and the result the cost and the model\'s context window; the turn ends with its own id');
    const second = feedAll(m, [{ type: 'result', subtype: 'success', stop_reason: 'end_turn', total_cost_usd: 0.4, usage: {}, session_id: S }]);
    eq([second.find((e) => e.type === 'usage').costUsd.toFixed(2), second[0].type, second[0].unsolicited],
      ['0.15', 'turnStart', true], 'the next result\'s cost is what the turn added; a turn the program began on its own is marked unsolicited');
  }

  /* Without partial messages the whole blocks are the text */
  {
    const m = M.createMapper({ now: () => AT });
    m.startTurn('t2');
    const evs = feedAll(m, [assistant('m9', { type: 'text', text: 'Hello' }), assistant('m9', { type: 'thinking', thinking: 'hm' })]);
    eq(evs.map((e) => [e.type, e.delta]), [['text', 'Hello'], ['reasoning', 'hm']], 'a message that streamed no deltas gives its whole blocks');
  }

  /* Endings */
  {
    const m = M.createMapper({ now: () => AT });
    m.startTurn('t3');
    m.interrupted();
    const a = feedAll(m, [
      { type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] }, session_id: S, parent_tool_use_id: null },
      { type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming', total_cost_usd: 0, usage: {} },
    ]);
    eq([types(a), a.pop().reason], [['usage', 'turnEnd'], 'aborted'], 'a stopped turn leaves no message for its note and ends as aborted');
    const end = (fields) => { const x = M.createMapper({ now: () => AT }); x.startTurn('t'); return feedAll(x, [{ type: 'result', usage: {}, ...fields }]).pop(); };
    eq([end({ subtype: 'success', stop_reason: 'max_tokens' }).reason, end({ subtype: 'success', stop_reason: 'refusal' }).reason,
      end({ subtype: 'success', terminal_reason: 'aborted_tools' }).reason],
    ['maxTokens', 'refused', 'aborted'], 'the stop reason maps to the turn\'s end, and a terminal_reason starting with aborted ends it as aborted even when it was not stopped from here');
    const kinds = [
      { api_error_status: 429, errors: ['Too many requests'] }, { api_error_status: 401, result: 'Invalid credentials' }, { api_error_status: 400, result: 'prompt is too long: 300000 tokens' },
      { api_error_status: 400, result: 'bad field' }, { api_error_status: 529, result: 'Overloaded' }, { result: 'Not logged in · Please run /login' },
    ].map((f) => { const e = end({ subtype: 'error_during_execution', is_error: true, ...f }); return [e.reason, e.error.kind]; });
    eq(kinds, [['error', 'throttled'], ['error', 'auth'], ['error', 'contextTooLong'], ['error', 'badRequest'], ['error', 'unavailable'], ['error', 'auth']],
      'a failed turn names the kind of error by the status of the model call and the program\'s words');
  }

  /* A subagent */
  {
    const m = M.createMapper({ now: () => AT });
    m.startTurn('t4');
    const evs = feedAll(m, [
      assistant('m1', { type: 'tool_use', id: 'task1', name: 'Task', input: { description: 'Find files', prompt: 'find', subagent_type: 'general-purpose' } }),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'found 2' } }, 's1', 'task1'),
      assistant('s2', { type: 'tool_use', id: 'inner', name: 'Glob', input: { pattern: '*' } }, 'task1'),
      { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'task1', content: [{ type: 'text', text: 'two files' }] }] }, session_id: S, parent_tool_use_id: null },
    ]);
    eq(evs.map((e) => [e.type, e.childId || e.id, e.status || '', e.event ? e.event.type : '']),
      [['toolCall', 'task1', '', ''], ['subagent', 'task1', 'running', ''], ['subagent', 'task1', 'running', 'text'], ['subagent', 'task1', 'running', 'toolCall'],
        ['toolResult', 'task1', '', ''], ['subagent', 'task1', 'done', '']],
    'a Task call starts a subagent, whose text and calls become its events until the call\'s result ends it');
    eq(evs[1].title, 'Find files', 'the subagent is titled by the call\'s description');
  }

  /* System messages */
  {
    const m = M.createMapper({ now: () => AT });
    const evs = feedAll(m, [
      { type: 'system', subtype: 'commands_changed', commands: [{ name: 'review', description: 'Review', argumentHint: '' }, { description: 'nameless' }] },
      { type: 'system', subtype: 'status', status: 'compacting' }, { type: 'system', subtype: 'status', status: 'requesting' },
      { type: 'system', subtype: 'compact_boundary', uuid: 'cb1' },
      { type: 'system', subtype: 'api_retry', attempt: 2, retry_delay_ms: 4000, error_status: 529, timestamp: T },
      { type: 'system', subtype: 'informational', content: 'Model "x" is restricted. Using y instead.', level: 'warning', timestamp: T },
      { type: 'system', subtype: 'hook_started', hook_name: 'SessionStart:startup' },
    ]);
    eq(evs, [{ type: 'commands', commands: [{ name: 'review', description: 'Review' }] }, { type: 'compaction', status: 'running', at: AT },
      { type: 'compaction', status: 'completed', id: 'cb1', at: AT }, { type: 'retry', attempt: 2, at: AT, waitMs: 4000, error: { kind: 'unavailable', message: 'Claude Code ended the turn with an error.' },
        reason: 'serverError', hears: true },
      { type: 'notice', level: 'warning', text: 'Model "x" is restricted. Using y instead.', at: AT,
        line: { type: 'other', kind: 'localCommand', title: 'Model "x" is restricted. Using y instead.', text: 'Model "x" is restricted. Using y instead.', status: 'done', at: AT, level: 'warning',
          id: `informational:${T}:${require('crypto').createHash('sha1').update('Model "x" is restricted. Using y instead.').digest('hex').slice(0, 12)}` } }],
    'commands, compaction, retries and the program\'s warnings become events, a warning with the line a chat page draws for it; hook messages are dropped');
  }

  /* Permission requests */
  {
    const kinds = [
      { tool_name: 'Write', input: { file_path: '/w/a.txt', content: 'hi' }, description: 'a.txt' },
      { tool_name: 'Edit', input: { file_path: '/w/b.js', old_string: 'x', new_string: 'y' } },
      { tool_name: 'Bash', input: { command: 'rm -rf build', description: 'Remove the build' }, decision_reason: 'Not in the allow list' },
      { tool_name: 'Read', input: { file_path: '/etc/hosts' }, blocked_path: '/etc/hosts' },
      { tool_name: 'WebFetch', input: { url: 'https://example.com' } },
    ].map(M.permissionOf);
    eq(kinds.map((k) => [k.kind, k.path || k.command || '', k.summary]),
      [['write', '/w/a.txt', 'a.txt'], ['edit', '/w/b.js', 'Edit'], ['command', 'rm -rf build', 'Remove the build'], ['read-outside', '/etc/hosts', 'Read'], ['other', '', 'WebFetch']],
      'permissionOf gives a write, an edit, a command, a read outside the folder and any other request their own kind, with the path or command');
    eq([kinds[1].diff, kinds[4].detail], [{ path: '/w/b.js', before: 'x', after: 'y' }, 'https://example.com'], 'an edit carries its change and a page to fetch its address');
    eq(kinds.map((k) => k.allowSession), [undefined, undefined, undefined, undefined, undefined], 'a request the program suggests nothing for has nothing to allow in the project');
  }

  /* What allowing a call in the project grants, from the program's permission_suggestions */
  {
    const rule = (toolName, ruleContent) => (ruleContent === undefined ? { toolName } : { toolName, ruleContent });
    const add = (destination, ...rules) => ({ type: 'addRules', rules, behavior: 'allow', destination });
    const label = (...s) => (M.allowSessionOf(s) || {}).label;
    const req = M.permissionOf({ tool_name: 'Bash', input: { command: 'npm test', description: 'Run the tests' }, permission_suggestions: [add('localSettings', rule('Bash', 'npm test *'))] });
    eq(req.allowSession, { label: 'Bash(npm test *) for this project (just you)', rules: ['Bash(npm test *)'], directories: [], destination: 'localSettings', where: 'this project (just you)', file: '.claude/settings.local.json' },
      'a Bash rule is named as the settings file writes it, with where Claude Code keeps it');
    eq([label(add('projectSettings', rule('Bash', 'git status'), rule('Bash', 'git diff *'))), label(add('userSettings', rule('Read'), rule('Bash', 'ls'), rule('Bash', 'pwd'))),
      label(add('localSettings', rule('Bash', 'cd x && make')), { type: 'addDirectories', directories: ['/work/x'], destination: 'localSettings' }),
      label({ type: 'addDirectories', directories: ['/a', '/b'], destination: 'session' }), label({ type: 'setMode', mode: 'acceptEdits', destination: 'session' })],
    ['Bash(git status) and Bash(git diff *) for this project (shared)', 'Read and 2 more for all projects', 'Bash(cd x && make) for this project (just you), and lasting access to /work/x',
      'access to 2 directories for this session', 'all edits and deletes this session'],
    'two rules are both named, more are counted, a folder the call reaches is named with them, and a switch to accepting edits says so');
    const both = [add('localSettings', rule('Bash', 'make')), { type: 'setMode', mode: 'acceptEdits', destination: 'session' }];
    const unnamed = [{ type: 'removeRules', rules: [rule('Bash', 'rm *')], behavior: 'deny', destination: 'session' }];
    eq([M.grantOf(both).map((s) => s.type), M.allowSessionOf(both).mode, M.grantOf([{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }]).map((s) => s.type),
      M.grantOf(unnamed).map((s) => s.type), M.allowSessionOf(unnamed), M.allowSessionOf([]), M.allowSessionOf(null)],
    [['addRules'], undefined, ['setMode'], ['removeRules'], null, null, null],
    'with rules suggested, allowing in the project keeps the rules and not a switch of permission mode, as Claude Code\'s own prompt does; another kind of update is passed on unnamed; with no suggestion there is nothing to grant');
  }

  /* A call running in the foreground for long enough to be moved to the background */
  {
    const m = M.createMapper({ now: () => AT });
    m.startTurn('t5');
    const task = (fields) => ({ type: 'system', subtype: 'task_started', task_id: `b${fields.tool_use_id}`, description: 'Build', session_id: S, timestamp: T, ...fields });
    const evs = feedAll(m, [
      assistant('m1', { type: 'tool_use', id: 'fg1', name: 'Bash', input: { command: 'make', description: 'Build' } }),
      task({ tool_use_id: 'fg1', task_type: 'local_bash', is_backgrounded: false }),
      task({ tool_use_id: 'bg1', task_type: 'local_bash', is_backgrounded: true }),
      task({ tool_use_id: 'fg2', task_type: 'local_agent', is_backgrounded: false }),
      task({ tool_use_id: 'fg3', task_type: 'local_bash', is_backgrounded: false, skip_transcript: true }),
      task({ tool_use_id: 'fg4', task_type: 'local_workflow', is_backgrounded: false }),
    ]);
    eq(evs.filter((e) => e.type === 'foreground'), [{ type: 'foreground', toolId: 'fg1', at: AT }, { type: 'foreground', toolId: 'fg2', at: AT }],
      'a command or a subagent the program runs in the foreground is named once it is a task; one in the background, one kept out of the transcript and other kinds are not');
  }

  /* What fills the context window */
  {
    const { contextOf } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
    const lowered = contextOf({ categories: [{ id: 'messages', name: 'Messages', tokens: 30000, kind: 'used' }, { id: 'free_space', name: 'Free space', tokens: 170000, kind: 'free' }],
      totalTokens: 30000, rawMaxTokens: 200000, maxTokens: 200000, autoWindowAhead: 100000, percentage: 15, autoCompactThreshold: 90000, isAutoCompactEnabled: true, model: 'claude-x' });
    eq([lowered.maxTokens, lowered.percentage, lowered.categories.map((c) => c.tokens)], [100000, 30, [30000, 70000]],
      'a window the program lowers to compact sooner is the one the share is of, with that much less free space');
    const plain = contextOf({ categories: [{ name: 'Free space', tokens: 10 }, { name: 'Autocompact buffer', tokens: 5 }, { name: 'MCP tools', tokens: 7, isDeferred: true }, { name: 'System prompt', tokens: 3 }],
      totalTokens: 3, maxTokens: 1000, percentage: 0, isAutoCompactEnabled: false, autoCompactThreshold: 900 });
    eq([plain.categories.map((c) => [c.id, c.kind]), plain.autoCompactAt, plain.memoryFiles, contextOf(null), contextOf({})],
      [[['free_space', 'free'], ['autocompact_buffer', 'buffer'], ['mcp_tools', 'deferred'], ['system_prompt', 'used']], 0, [], null, null],
      'a program that names no kinds has them told by name, a program that does not compact says 0, and an answer without categories is none');
  }
}

/* Transcripts and other processes */
async function sessionsPart({ eq, ok, bad, tmp, wait, root }) {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const config = tmp('claude-config');
  const env = { CLAUDE_CONFIG_DIR: config };
  const cwd = path.join(path.sep, 'work', 'my project.v2');
  const dir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(dir, { recursive: true });
  const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333';
  const rec = (o) => JSON.stringify(o);
  const user = (text, t, extra = {}) => rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, uuid: `u-${t}`, timestamp: `2026-12-01T10:0${t}:00.000Z`, cwd, ...extra });
  const reply = (blocks, t) => rec({ type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: blocks }, uuid: `a-${t}`, timestamp: `2026-12-01T10:0${t}:00.000Z`, cwd });
  const result = (id, text, t) => rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] }, uuid: `r-${t}`, timestamp: `2026-12-01T10:0${t}:00.000Z`, cwd });
  fs.writeFileSync(path.join(dir, `${A}.jsonl`), [
    rec({ type: 'queue-operation', operation: 'enqueue', timestamp: '2026-12-01T10:00:00.000Z' }),
    user('Context the model gets', 1, { isMeta: true }),
    user('List the files', 1),
    reply([{ type: 'thinking', thinking: 'ok' }, { type: 'tool_use', id: 'tu1', name: 'Bash', input: { command: 'ls' } }], 2),
    result('tu1', 'a.txt', 3),
    reply([{ type: 'text', text: 'There is a.txt.' }], 4),
    rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'sub' }] }, isSidechain: true, timestamp: '2026-12-01T10:05:00.000Z' }),
    rec({ type: 'system', subtype: 'compact_boundary', uuid: 'cb', timestamp: '2026-12-01T10:05:00.000Z' }),
    user('[Request interrupted by user]', 5),
    user('Now <b>bold</b> it', 6),
    reply([{ type: 'text', text: 'Done.' }], 7),
    rec({ type: 'ai-title', aiTitle: 'Files in the folder' }),
  ].join('\n') + '\n');
  fs.writeFileSync(path.join(dir, `${B}.jsonl`), [user('Second one', 8), reply([{ type: 'text', text: 'Hi' }], 9),
    rec({ type: 'ai-title', aiTitle: 'Old title' }), rec({ type: 'custom-title', customTitle: 'Renamed' })].join('\n') + '\n');
  fs.writeFileSync(path.join(dir, `${C}.jsonl`), rec({ type: 'queue-operation', operation: 'enqueue' }) + '\n');
  fs.writeFileSync(path.join(dir, 'not-a-session.jsonl'), user('x', 1) + '\n');

  eq(S.projectName(cwd), cwd.replace(/[^a-zA-Z0-9]/g, '-'), 'the project folder is named after the working folder, with a dash for each character that is not a letter or a digit');
  const listed = S.list(cwd, { env });
  eq(listed.map((s) => [s.id, s.title, new Date(s.createdAt).toISOString().slice(11, 16), new Date(s.lastActiveAt).toISOString().slice(11, 16)]),
    [[B, 'Renamed', '10:08', '10:09'], [A, 'Files in the folder', '10:00', '10:07']],
    'the list has the conversations with messages, most recently active first, with their start and last activity times and the title from a rename or else from Claude Code');
  eq([S.transcriptOf(A, { cwd, env }), S.transcriptOf(B, { env }), S.transcriptOf('nope', { env })], [path.join(dir, `${A}.jsonl`), path.join(dir, `${B}.jsonl`), ''],
    'a transcript is found by its session id, in the working folder\'s project folder or any other');

  /* A turn's id is that of the replay's turns: the first turn shown is "turn 1". */
  const turnNo = (list) => { const ids = [...new Set(list.filter((e) => e.turnId).map((e) => e.turnId))]; return (e) => (e.turnId ? `turn ${ids.indexOf(e.turnId) + 1}` : ''); };
  const evs = await S.historyOf(path.join(dir, `${A}.jsonl`));
  {
    /* A turn ends at its last record, not when the next message is sent. */
    const two = path.join(tmp('claude-two-turns'), 'aaaaaaaa-1111-4222-8333-444444444444.jsonl');
    fs.writeFileSync(two, [user('First', 1), reply([{ type: 'text', text: 'One.' }], 2), user('Second', 6), reply([{ type: 'text', text: 'Two.' }], 7)].join('\n') + '\n');
    const ends = (await S.historyOf(two)).filter((e) => e.type === 'turnEnd').map((e) => new Date(e.at).toISOString().slice(11, 16));
    eq(ends, ['10:02', '10:07'], 'a replayed turn ends at its own last record, not when the next message was sent: its duration is its own');
  }
  const tA = turnNo(evs);
  eq(evs.map((e) => [e.type, tA(e) || e.text || e.delta || e.name || e.content || e.status || e.title || '']),
    [['turnStart', 'turn 1'], ['userMessage', 'List the files'], ['reasoning', 'ok'], ['toolCall', 'Bash'], ['toolResult', 'a.txt'], ['text', 'There is a.txt.'],
      ['compaction', 'completed'], ['turnEnd', 'turn 1'], ['turnStart', 'turn 2'], ['userMessage', 'Now <b>bold</b> it'], ['text', 'Done.'], ['turnEnd', 'turn 2'], ['title', 'Files in the folder']],
    'a short transcript with a compaction is replayed in full: each typed message as a turn with its replies and tools, leaving out model-only, subagent and interruption records; a compaction after which the user stopped the turn is marked in that turn');
  eq([evs[0].modelId, evs[1].messageId, evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId).join(' ') === evs.filter((e) => e.type === 'userMessage').map((e) => `turn-${e.messageId}`).join(' ')],
    ['claude/claude-x', 'u-1', true],
    'the replay keeps the model of each turn and the id of each message, and names a turn begun by a typed message after that message\'s uuid');

  {
    const D = '55555555-5555-4555-8555-555555555555';
    fs.writeFileSync(path.join(dir, `${D}.jsonl`), [
      user('<command-name>/review</command-name>\n<command-message>review</command-message>\n<command-args>the parser</command-args>', 1),
      user('<local-command-stdout>Reviewed.</local-command-stdout>', 1),
      reply([{ type: 'text', text: 'Looking.' }], 2),
      user('Count to a million', 3),
      reply([{ type: 'text', text: '1 2 3' }], 4),
      user('[Request interrupted by user]', 5),
      rec({ type: 'system', subtype: 'compact_boundary', uuid: 'cb2', timestamp: '2026-12-01T10:06:00.000Z' }),
      rec({ type: 'user', isCompactSummary: true, message: { role: 'user', content: 'Summary: counted to three.' }, timestamp: '2026-12-01T10:06:00.000Z' }),
      rec({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'What is this?' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAA' } }] }, uuid: 'u-img', timestamp: '2026-12-01T10:07:00.000Z', cwd }),
      rec({ type: 'assistant', effort: 'high', message: { model: 'claude-y', role: 'assistant', content: [{ type: 'text', text: 'A square.' }], usage: { input_tokens: 5, cache_read_input_tokens: 900, cache_creation_input_tokens: 90, output_tokens: 5 } }, timestamp: '2026-12-01T10:08:00.000Z', cwd }),
      rec({ type: 'custom-title', customTitle: 'Counting' }),
    ].join('\n') + '\n');
    const h = await S.historyOf(path.join(dir, `${D}.jsonl`));
    eq(h.map((e) => [e.type, e.text || e.delta || e.reason || e.summary || e.title || (e.type === 'usage' ? e.contextUsed : '')]),
      [['turnStart', ''], ['userMessage', '/review the parser'], ['other', 'Reviewed.'], ['text', 'Looking.'], ['turnEnd', 'endTurn'], ['turnStart', ''], ['userMessage', 'Count to a million'], ['text', '1 2 3'],
        ['turnEnd', 'aborted'], ['compaction', 'Summary: counted to three.'], ['turnStart', ''], ['userMessage', 'What is this?'], ['text', 'A square.'], ['usage', 1000], ['turnEnd', 'endTurn'],
        ['title', 'Counting']],
      'a slash command shows as typed and its output as a line of its own, a stopped turn ends as aborted, a compaction carries its summary, a turn that called the model ends with its usage, and the title closes the replay');
    const img = h.find((e) => e.text === 'What is this?');
    const last = h.filter((e) => e.type === 'turnStart').pop();
    eq([img.attachments, last.modelId, last.effort], [[{ kind: 'image', name: 'image 1', mediaType: 'image/png', data: 'AAA' }], 'claude/claude-y', 'high'], 'a message with an image lists it as an attachment, and a replayed turn names its model and effort');
    eq((await S.userMessagesOf(path.join(dir, `${D}.jsonl`))).map((m) => [m.messageId, m.text]), [['u-1', '/review the parser'], ['u-3', 'Count to a million'], ['u-img', 'What is this?']],
      'the user\'s messages are listed with their ids');
  }

  {
    const E = '66666666-6666-4666-8666-666666666666';
    const blob = rec({ type: 'api-request-blob', message: { role: 'user', content: 'x'.repeat(300 * 1024) } });
    fs.writeFileSync(path.join(dir, `${E}.jsonl`), [user('Big one', 1), reply([{ type: 'text', text: 'ok' }], 2), blob, reply([{ type: 'text', text: 'later' }], 3)].join('\n') + '\n');
    const s = S.summarize(path.join(dir, `${E}.jsonl`));
    eq([new Date(s.lastUserAt).toISOString().slice(11, 16), new Date(s.lastReplyAt).toISOString().slice(11, 16), s.title], ['10:01', '10:03', 'Big one'],
      'a transcript whose tail holds no typed message takes the user\'s last message from its head');
    fs.unlinkSync(path.join(dir, `${E}.jsonl`));
  }

  {
    /* Each turn's figures, and the messages the user did not type */
    const F = '77777777-1111-4111-8111-111111111111';
    const t = (n) => `2026-12-01T11:${String(n).padStart(2, '0')}:00.000Z`;
    const u = (n, o) => rec({ type: 'user', timestamp: t(n), cwd, ...o });
    const a = (n, id, blocks, usage, o = {}) => rec({ type: 'assistant', timestamp: t(n), cwd, message: { id, model: 'claude-x', role: 'assistant', content: blocks, usage, stop_reason: 'end_turn', ...(o.message || {}) }, ...o.rec });
    const text = (s) => ({ role: 'user', content: [{ type: 'text', text: s }] });
    /* Priced in input tokens (history.js WEIGHTS): use1 is 10 + 5 * 20 + 0.1 * 1000 + 1.25 * 100 = 335, use2 405. */
    const use1 = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100 };
    const use2 = { input_tokens: 5, output_tokens: 40, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 };
    const big = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 250000, cache_creation_input_tokens: 0 };
    fs.writeFileSync(path.join(dir, `${F}.jsonl`), [
      u(1, { message: text('One'), uuid: 'f-1' }),
      a(2, 'msg_1', [{ type: 'thinking', thinking: 'hm' }], use1, { message: { stop_reason: 'tool_use' } }),
      a(2, 'msg_1', [{ type: 'tool_use', id: 'tu_f1', name: 'Bash', input: { command: 'ls' } }], use1, { message: { stop_reason: 'tool_use' } }),
      u(3, { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_f1', content: 'a.txt' }] } }),
      a(4, 'msg_2', [{ type: 'text', text: 'Done one.' }], use2),
      u(5, { origin: { kind: 'task-notification', producer: 'session-task' }, message: { role: 'user', content: '<task-notification><task-id>b1</task-id><status>completed</status></task-notification>' } }),
      a(6, 'msg_3', [{ type: 'text', text: 'Noted.' }], use1, { rec: { requestedModel: 'claude-x[1m]' } }),
      u(7, { isMeta: true, origin: { kind: 'peer', from: 'uds:/tmp/peer.sock', name: 'helper' }, message: { role: 'user', content: 'Status, please.' } }),
      a(8, 'msg_4', [{ type: 'text', text: 'Fine.' }], big),
      u(9, { message: text('Two'), uuid: 'f-2' }),
      a(10, 'msg_5', [{ type: 'tool_use', id: 'tu_f2', name: 'Bash', input: { command: 'make' } }], use1, { message: { stop_reason: 'tool_use' } }),
      u(11, { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_f2', content: 'built' }] } }),
      u(11, { origin: { kind: 'task-notification' }, message: { role: 'user', content: '<task-notification><task-id>b2</task-id></task-notification>' } }),
      a(12, 'msg_6', [{ type: 'text', text: 'Both done.' }], use2),
      u(13, { isMeta: true, turnOrigin: 'scheduled', wakeupSource: 'schedule_wakeup', message: { role: 'user', content: 'Check the build.' } }),
      a(14, 'msg_7', [{ type: 'text', text: 'Green.' }], use2, { message: { model: 'claude-y' } }),
      rec({ type: 'cost-state', sessionId: F, totalCostUSD: 0.06, modelUsage: { 'global.anthropic.claude-x': { inputTokens: 1000, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.002 } } }),
    ].join('\n') + '\n');
    const h = await S.historyOf(path.join(dir, `${F}.jsonl`));
    const tF = turnNo(h);
    let inTurn = '';
    const said = (e) => (e.synthetic ? `${e.origin}${e.from ? ` from ${e.from}` : ''}${e.wakeup ? ` by ${e.wakeup}` : ''}` : e.text);
    eq(h.filter((e) => !['text', 'reasoning', 'toolCall', 'toolResult', 'usage'].includes(e.type)).map((e) => {
      if (e.type === 'turnStart') inTurn = tF(e);
      return e.type === 'userMessage' ? `${inTurn}: ${said(e)}` : `${e.type} ${tF(e)}${e.unsolicited ? ` begun by ${e.origin}` : ''}`;
    }),
    ['turnStart turn 1', 'turn 1: One', 'turnEnd turn 1', 'turnStart turn 2 begun by task-notification', 'turn 2: task-notification', 'turnEnd turn 2',
      'turnStart turn 3 begun by peer', 'turn 3: peer from helper', 'turnEnd turn 3', 'turnStart turn 4', 'turn 4: Two', 'turn 4: task-notification', 'turnEnd turn 4',
      'turnStart turn 5 begun by scheduled', 'turn 5: scheduled by schedule_wakeup', 'turnEnd turn 5'],
    'a finished task\'s notice, another conversation\'s message and a scheduled wake-up are not the user\'s: each is marked with what it is and begins a turn of its own, or goes into a turn still at work');
    eq(h.filter((e) => e.type === 'usage').map((e) => [e.contextUsed, e.contextWindow || 0, e.costUsd === undefined ? 'no cost' : e.costUsd]),
      [[0, 0, 0.06], [2045, 0, 'no cost']],
      'with nothing kept here only the newest turn has figures, the context of its last call, and the session\'s total before it, its model having no price');
    eq([h[0].type, Math.round(h.reduce((n, e) => n + (e.type === 'usage' && e.costUsd ? e.costUsd : 0), 0) * 1e6) / 1e6], ['turnStart', 0.06],
      'so the replay\'s costs add up to the session\'s total');
    const before = h.map((e) => e.type).lastIndexOf('turnEnd');
    eq(h[before - 1].type, 'usage', 'a turn\'s usage comes just before its end, as a running turn reports it');
    eq([(await S.userMessagesOf(path.join(dir, `${F}.jsonl`))).map((m) => m.text), typeof S.costSoFar === 'function' ? await S.costSoFar(path.join(dir, `${F}.jsonl`)) : 'no costSoFar'], [['One', 'Two'], 0.06],
      'the user\'s messages leave the others out, and the cost so far is the last cost-state record\'s');
    const s = S.summarize(path.join(dir, `${F}.jsonl`));
    eq([s.title, s.lastUserAt], ['One', Date.parse(t(9))], 'nor do they count as the user\'s last message or give the title');
    fs.unlinkSync(path.join(dir, `${F}.jsonl`));
  }

  {
    /* A subagent's steps, from its own transcript beside the conversation's */
    const H = '77777777-2222-4222-8222-222222222222';
    const t = (n) => `2026-12-01T12:${String(n).padStart(2, '0')}:00.000Z`;
    const sub = path.join(dir, H, 'subagents');
    fs.mkdirSync(sub, { recursive: true });
    const use = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100 };
    const asst = (n, id, blocks, extra = {}) => rec({ type: 'assistant', timestamp: t(n), cwd, message: { id, model: 'claude-x', role: 'assistant', content: blocks, usage: use, stop_reason: 'end_turn' }, ...extra });
    const res = (n, id, content, extra = {}) => rec({ type: 'user', timestamp: t(n), cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] }, ...extra });
    fs.writeFileSync(path.join(dir, `${H}.jsonl`), [
      rec({ type: 'user', timestamp: t(1), cwd, uuid: 'h-1', message: { role: 'user', content: [{ type: 'text', text: 'Ask two helpers' }] } }),
      asst(2, 'msg_h1', [{ type: 'tool_use', id: 'tu_a1', name: 'Agent', input: { description: 'Look it up', prompt: 'Find the delay', subagent_type: 'general-purpose' } },
        { type: 'tool_use', id: 'tu_a2', name: 'Task', input: { description: 'Second look', prompt: 'Check again' } }]),
      res(6, 'tu_a1', 'The delay is 5s.'),
      res(7, 'tu_a2', 'Stopped.'),
      asst(8, 'msg_h2', [{ type: 'text', text: 'Five seconds.' }]),
      rec({ type: 'cost-state', sessionId: H, totalCostUSD: 1, modelUsage: { 'claude-x': { inputTokens: 1000, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.002 } } }),
    ].join('\n') + '\n');
    const side = { isSidechain: true, agentId: 'a1' };
    fs.writeFileSync(path.join(sub, 'agent-a1.jsonl'), [
      rec({ type: 'user', isSidechain: true, timestamp: t(2), message: { role: 'user', content: 'Find the delay' } }),
      asst(3, 'msg_s1', [{ type: 'text', text: 'Searching.' }, { type: 'tool_use', id: 'tu_s1', name: 'Grep', input: { pattern: 'delay' } }], side),
      res(4, 'tu_s1', 'delay: 5s', side),
      asst(5, 'msg_s2', [{ type: 'text', text: 'It is 5s.' }], side),
    ].join('\n') + '\n');
    fs.writeFileSync(path.join(sub, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'Look it up', toolUseId: 'tu_a1', finished: true }));
    fs.writeFileSync(path.join(sub, 'agent-a2.jsonl'), '');
    fs.writeFileSync(path.join(sub, 'agent-a2.meta.json'), JSON.stringify({ description: 'Second look', toolUseId: 'tu_a2', finished: false }));
    const h = await S.historyOf(path.join(dir, `${H}.jsonl`));
    const show = (e) => (e.type === 'subagent' ? `subagent ${e.title} ${e.status}${e.event ? `: ${e.event.type} ${e.event.delta || e.event.name || e.event.content}` : ''}`
      : `${e.type} ${e.name || e.content || e.delta || ''}`.trim());
    eq(h.filter((e) => !['turnStart', 'turnEnd', 'userMessage', 'usage', 'title'].includes(e.type)).map(show),
      ['toolCall Agent', 'subagent Look it up running', 'subagent Look it up running: text Searching.', 'subagent Look it up running: toolCall Grep',
        'subagent Look it up running: toolResult delay: 5s', 'subagent Look it up running: text It is 5s.', 'toolCall Task', 'subagent Second look running',
        'toolResult The delay is 5s.', 'subagent Look it up done', 'toolResult Stopped.', 'subagent Second look stopped', 'text Five seconds.'],
      'a subagent\'s steps follow the call that started it as subagent events, and its call\'s result ends it, as stopped when it did not finish');
    eq([h.filter((e) => e.type === 'subagent').every((e) => e.childId === e.toolId), h.filter((e) => e.type === 'usage').pop().costUsd], [true, Math.round(4 * 335 * 2e-6 * 1e6) / 1e6],
      'a subagent is named by the call that started it, and its model calls count in the cost of the turn that started it');
    fs.rmSync(path.join(dir, H), { recursive: true, force: true });
    fs.unlinkSync(path.join(dir, `${H}.jsonl`));
  }

  {
    /* A long transcript is read from its end, a few turns at a time, without stopping the extension host */
    const G = '77777777-3333-4333-8333-333333333333';
    const t = (n) => `2026-12-01T13:${String(n).padStart(2, '0')}:00.000Z`;
    const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
    const turn = (n, result) => [
      rec({ type: 'user', timestamp: t(n * 4), cwd, uuid: `g-${n}`, message: { role: 'user', content: [{ type: 'text', text: `Q${n}` }] } }),
      rec({ type: 'assistant', timestamp: t(n * 4 + 1), cwd, message: { id: `msg_g${n}`, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id: `tu_g${n}`, name: 'Bash', input: {} }], stop_reason: 'tool_use' } }),
      rec({ type: 'user', timestamp: t(n * 4 + 2), cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu_g${n}`, content: result }] } }),
      rec({ type: 'assistant', timestamp: t(n * 4 + 3), cwd, message: { id: `msg_r${n}`, model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: `A${n}` }], stop_reason: 'end_turn' } }),
    ];
    const mid = 'm'.repeat(H.CHUNK + 1000);
    const huge = 'h'.repeat(H.LINE_MAX + 1000);
    fs.writeFileSync(path.join(dir, `${G}.jsonl`), [...turn(1, 'r1'), ...turn(2, mid), ...turn(3, huge), ...turn(4, 'r4'), ...turn(5, 'r5'),
      rec({ type: 'ai-title', aiTitle: 'Long one' })].join('\n') + '\n');
    let yielded = false;
    setImmediate(() => { yielded = true; });
    const first = await S.historyOf(path.join(dir, `${G}.jsonl`), { turns: 2 });
    const asked = (list) => list.filter((e) => e.type === 'userMessage').map((e) => e.text);
    const second = await S.historyOf(path.join(dir, `${G}.jsonl`), { turns: 2, before: first[0].before });
    const third = await S.historyOf(path.join(dir, `${G}.jsonl`), { turns: 2, before: second[0].before });
    eq([yielded, first[0].type, asked(first), first[first.length - 1].title, second[0].type, asked(second), second.some((e) => e.type === 'title'), third[0].type, asked(third)],
      [true, 'earlierHistory', ['Q4', 'Q5'], 'Long one', 'earlierHistory', ['Q2', 'Q3'], false, 'turnStart', ['Q1']],
      'a long transcript gives its last turns first, with where the earlier ones end; asked for those, it gives the turns before, and the host goes on meanwhile');
    const results = second.filter((e) => e.type === 'toolResult').map((e) => e.content);
    eq([results[0] === mid, /^\[This result is about 16 MB; it is too long to show here\.\]$/.test(results[1])], [true, true],
      'a record longer than a piece read is whole, and one too long to read is told by its size');
    eq((await S.historyOf(path.join(dir, `${G}.jsonl`))).filter((e) => e.type === 'userMessage').length, 5, 'a transcript with fewer turns than the replay gives is given whole');
    const many = [];
    for (let i = 1; i <= H.TURNS + 1; i++) many.push(...turn(i, `r${i}`));
    fs.writeFileSync(path.join(dir, `${G}.jsonl`), many.join('\n') + '\n');
    const small = await S.historyOf(path.join(dir, `${G}.jsonl`));
    fs.writeFileSync(path.join(dir, `${G}.jsonl`), [...turn(0, huge), ...many].join('\n') + '\n');
    const large = await S.historyOf(path.join(dir, `${G}.jsonl`));
    eq([small[0].type, asked(small).length, large[0].type, asked(large).length, asked(large)[0]], ['turnStart', H.TURNS + 1, 'turnStart', H.TURNS + 2, 'Q0'],
      'a transcript with no compaction is given whole, short or long');
    fs.unlinkSync(path.join(dir, `${G}.jsonl`));
  }

  {
    const long = path.join(path.sep, 'x'.repeat(240));
    const longDir = path.join(config, 'projects', S.projectName(long).slice(0, 200) + '-abc123');
    fs.mkdirSync(longDir, { recursive: true });
    eq(S.projectFolders(long, { env }), [longDir], 'the project folder of a working folder with a long name is found by its first 200 characters and the hash after them');
  }

  {
    const sessionsDir = path.join(config, 'sessions');
    fs.mkdirSync(sessionsDir, { recursive: true });
    fs.writeFileSync(path.join(sessionsDir, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: A, kind: 'interactive', entrypoint: 'claude-vscode' }));
    fs.writeFileSync(path.join(sessionsDir, '999999.json'), JSON.stringify({ pid: 999999, sessionId: B }));
    eq([S.openElsewhere(A, { env }), S.openElsewhere(B, { env, alive: () => false }), S.openElsewhere(A, { env, ownPids: [process.pid] }), S.openElsewhere(C, { env })],
      [{ pid: process.pid, kind: 'interactive', entrypoint: 'claude-vscode' }, null, null, null],
      'a conversation is open elsewhere while a live process other than ours names it in the sessions folder');
    /* A record another machine sharing the home folder wrote: its pid is that machine's, not looked at here. */
    const other = process.platform === 'linux' ? 'linux:0000000000000000000000000000beef:pid:[4026531836]' : 'linux:0000000000000000000000000000beef:pid:[1]';
    fs.writeFileSync(path.join(sessionsDir, '999998.json'), JSON.stringify({ pid: 999998, sessionId: B, kind: 'interactive', entrypoint: 'cli', pidDomain: other }));
    const away = S.openElsewhere(B, { env, alive: () => false });
    eq([away, S.placeOf({ ...away, cwd: '' }).label], [{ pid: 999998, kind: 'interactive', entrypoint: 'cli', machine: true }, 'another machine sharing this home folder'],
      'a record of another machine sharing the home folder counts as open there, whether or not its pid runs here');
    fs.rmSync(path.join(sessionsDir, '999998.json'));
    const P = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
    const parents = { 300: 200, 200: 100, 100: 1 };
    const parent = (p) => parents[p] || 0;
    eq([P.descendsFrom(300, [100], { parent }), P.descendsFrom(300, [400], { parent }), P.descendsFrom(300, [], { parent }), P.descendsFrom(process.pid, [process.ppid])],
      [true, false, false, true], 'a process the engine started, or one it started in turn (a wrapper script\'s claude), is told by its parents');
    eq(S.openElsewhere(A, { env, ownPids: [process.ppid] }), null, 'a conversation whose program is a child of a process the engine started is not open elsewhere');
    fs.writeFileSync(path.join(sessionsDir, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: A, procStart: '1234', kind: 'interactive', entrypoint: 'claude-vscode' }));
    eq([!!S.openElsewhere(A, { env, start: () => '1234' }), S.openElsewhere(A, { env, start: () => '98765' }), !!S.openElsewhere(A, { env, start: () => '' })], [true, null, true],
      'a live process whose start time is not the one its record names is a later process given the same pid, and the conversation is not open in it; where the start time cannot be read, the pid decides');
    if (process.platform === 'linux') {
      const { startOf } = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
      fs.writeFileSync(path.join(sessionsDir, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: A, procStart: startOf(process.pid), kind: 'interactive', entrypoint: 'claude-vscode' }));
      const same = !!S.openElsewhere(A, { env });
      fs.writeFileSync(path.join(sessionsDir, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: A, procStart: '1', kind: 'interactive', entrypoint: 'claude-vscode' }));
      eq([same, S.openElsewhere(A, { env })], [true, null], 'on Linux the start time is field 22 of /proc/<pid>/stat, the form Claude Code writes as procStart');
    }
    fs.unlinkSync(path.join(sessionsDir, `${process.pid}.json`));
  }

  {
    /* Where each conversation is open, for its list row */
    const sessionsDir = path.join(config, 'sessions');
    fs.mkdirSync(sessionsDir, { recursive: true });
    const home = require('os').homedir();
    const recs = {
      101: { sessionId: A, kind: 'interactive', entrypoint: 'cli', cwd: path.join(home, 'proj'), status: 'busy' },
      102: { sessionId: A, kind: 'interactive', entrypoint: 'claude-vscode', cwd: path.join(path.sep, 'srv', 'x'), status: 'idle' },
      103: { sessionId: B, kind: 'bg', entrypoint: 'cli' },
      104: { sessionId: B, kind: 'interactive', entrypoint: 'claude-desktop' },
      105: { sessionId: C, kind: 'interactive', entrypoint: 'sdk-cli', procStart: '7' },
      106: { sessionId: C, kind: 'interactive', entrypoint: 'sdk-ts' },
      107: { sessionId: C, kind: 'interactive', entrypoint: 'sdk-cli' },
    };
    for (const [pid, r] of Object.entries(recs)) fs.writeFileSync(path.join(sessionsDir, `${pid}.json`), JSON.stringify({ pid: Number(pid), ...r }));
    const alive = (pid) => pid >= 101 && pid <= 107 && pid !== 106;
    const start = (pid) => (pid === 105 ? '8' : '');
    const open = S.openProcesses({ env, alive, start });
    const places = (id) => (open.get(id) || []).map((p) => S.placeOf(p, { tty: (pid) => (pid === 101 ? 'pts/3' : ''), drivenElsewhere: (pid) => pid === 107, home }));
    eq([places(A), places(B), places(C)], [
      [{ kind: 'terminal', label: 'terminal pts/3', detail: ['pid 101', `in ~${path.sep}proj`], running: true },
        { kind: 'vscode', label: `another VS Code window in ${path.join(path.sep, 'srv', 'x')}`, detail: ['pid 102'], running: false, pid: 102, official: 'claude' }],
      [{ kind: 'exec', label: 'a claude --bg session', detail: ['pid 103'], running: false }, { kind: 'desktop', label: 'Claude Desktop', detail: ['pid 104'], running: false }],
      [{ kind: 'vscode', label: 'another VS Code window', detail: ['pid 107'], running: false }]],
      'each live process that names a conversation is a place it is open: a terminal by its tty and folder, Claude Code\'s panel of another window by its folder, a claude --bg session, Claude Desktop, and a process another window of the extension drives; a dead one and a later process with the same pid are none, and a busy one runs a turn');
    eq([[...S.openProcesses({ env, alive, start, ids: new Set([B]) }).keys()], ['sdk-cli', 'sdk-ts', 'mystery'].map((e) => S.placeOf({ pid: 9, entrypoint: e }).label),
      S.placeOf({ pid: 9, entrypoint: 'cli' }, { tty: () => '' }).label],
      [[B], ['a claude -p run', 'an Agent SDK program', 'another Claude Code process'], 'a terminal'],
      'openProcesses() can look for some conversations only; a claude -p run, another Agent SDK program and an unknown process are named, and a terminal whose tty cannot be read too');
    if (process.platform === 'linux') {
      const proc = tmp('claude-fake-proc');
      fs.mkdirSync(path.join(proc, '5', 'fd'), { recursive: true });
      fs.mkdirSync(path.join(proc, '6', 'fd'), { recursive: true });
      fs.symlinkSync('/dev/pts/9', path.join(proc, '5', 'fd', '0'));
      fs.symlinkSync('/dev/null', path.join(proc, '6', 'fd', '0'));
      eq([S.ttyOf(5, { proc }), S.ttyOf(6, { proc }), S.ttyOf(7, { proc })], ['pts/9', '', ''], 'on Linux a process\'s terminal is where its standard input leads');
    }
    for (const pid of Object.keys(recs)) fs.unlinkSync(path.join(sessionsDir, `${pid}.json`));
  }

  {
    /* Who started a session, from the first records of its transcript as Claude Code writes them */
    const kcwd = path.join(path.sep, 'work', 'kinds');
    const kdir = path.join(config, 'projects', S.projectName(kcwd));
    fs.mkdirSync(kdir, { recursive: true });
    const K = (n) => `${String(n).repeat(8)}-0000-4000-8000-00000000000${n}`;
    const write = (id, first, prompt = {}, lead = []) => fs.writeFileSync(path.join(kdir, `${id}.jsonl`), [
      rec({ type: 'queue-operation', operation: 'enqueue', timestamp: '2026-12-01T10:00:00.000Z', sessionId: id }),
      ...lead.map((r) => rec({ parentUuid: null, sessionId: id, cwd: kcwd, timestamp: '2026-12-01T10:00:00.000Z', ...first, ...r })),
      rec({ parentUuid: lead.length ? 'x' : null, type: 'user', message: { role: 'user', content: [{ type: 'text', text: `Prompt ${id.slice(0, 1)}` }] }, uuid: `u-${id}`,
        timestamp: '2026-12-01T10:00:01.000Z', cwd: kcwd, sessionId: id, version: '2.1.346', ...first, ...prompt }),
      rec({ parentUuid: `u-${id}`, type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Done.' }] }, timestamp: '2026-12-01T10:00:02.000Z', cwd: kcwd, sessionId: id, ...first }),
    ].join('\n') + '\n');
    const human = { origin: { kind: 'human' } }, sdk = { turnOrigin: 'sdk' };
    write(K(1), { entrypoint: 'claude-vscode' }, human);
    write(K(2), { entrypoint: 'cli' }, human);
    write(K(3), { entrypoint: 'sdk-cli' }, sdk);
    write(K(4), { entrypoint: 'cli', sessionKind: 'bg' }, human);
    write(K(5), { entrypoint: 'cli', sessionKind: 'daemon' }, human);
    write(K(6), { entrypoint: 'claude-vscode' }, sdk);
    write(K(7), { entrypoint: 'claude-vscode' }, { version: '2.1.300' });
    write(K(8), { entrypoint: 'claude-vscode' }, { version: '2.1.100' });
    write(K(9), { entrypoint: 'claude-vscode' }, human, [{ type: 'attachment', attachment: { type: 'file' } }]);
    const all = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(K);
    const listed = (opts) => S.recentTranscripts({ env, limit: 100, ...opts }).map((t) => t.id).filter((x) => all.includes(x)).sort();
    eq([listed(), listed({ keep: (x) => x === K(3) }), S.list(kcwd, { env }).map((x) => x.id).sort()],
      [[K(1), K(2), K(8), K(9)], [K(1), K(2), K(3), K(8), K(9)], [K(1), K(2), K(8), K(9)]],
      'the recent transcripts and the list leave out claude -p runs, claude --bg and daemon sessions, and a claude -p run from a conversation\'s Bash tool; keep() lists one all the same');
    eq(typeof S.kindOf === 'function' ? all.map((x) => S.kindOf(path.join(kdir, `${x}.jsonl`))) : 'no kindOf', ['', '', 'sdk', 'bg', 'daemon', 'sdk', 'sdk', '', ''],
      'a session\'s kind comes from the entry point and sessionKind of its first linked record, else from the marks on its first prompt: a prompt with neither mark is not typed when its version marks typed prompts');
    eq(all.map((x) => (S.summarize(path.join(kdir, `${x}.jsonl`)) || {}).background), [false, false, true, true, true, true, true, false, false],
      'summarize() says whether a session is one no person started');
  }
}

/* Launching */
async function launchPart({ eq, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const { launchOf } = require(path.join(root, 'src', 'engines', 'channels.js'));
  const SID = 'fa4efa4e-0000-4000-8000-000000000012';
  const unix = { PATH: ['/opt/a', '/opt/b'].join(':') };
  const has = (set) => (p) => set.includes(p);
  eq([L.findProgram({ env: unix, platform: 'linux', exists: has([path.join('/opt/b', 'claude')]), fallbacks: [] }),
    L.findProgram({ env: unix, platform: 'linux', fallbacks: ['/ext/claude'], exists: has(['/ext/claude']) }),
    L.findProgram({ env: unix, platform: 'linux', exists: has([]), fallbacks: [] })],
  [path.join('/opt/b', 'claude'), '/ext/claude', ''], 'with no program inside Claude Code\'s extension, the program is the first claude on PATH, else one in the places given, else none');
  const win = { PATH: ['C:\\tools', 'C:\\bin'].join(';'), PATHEXT: '.COM;.EXE;.CMD' };
  eq(L.findProgram({ env: win, platform: 'win32', exists: has(['C:\\bin\\claude.cmd']), fallbacks: [] }), 'C:\\bin\\claude.cmd', 'on Windows the extensions of PATHEXT are tried');
  {
    const home = path.join(path.sep, 'h');
    const dirs = { [path.join(home, '.vscode', 'extensions')]: ['anthropic.claude-code-2.1.9-linux-x64', 'anthropic.claude-code-2.1.10-linux-x64', 'other.ext-1.0.0'],
      [path.join(home, '.vscode-server', 'extensions')]: ['anthropic.claude-code-2.0.99-linux-x64'] };
    const got = L.extensionPrograms({ home, platform: 'linux', readdir: (d) => { if (!dirs[d]) throw new Error('none'); return dirs[d]; } });
    eq(got.map((p) => path.relative(home, p).split(path.sep).slice(0, 3).join('/')),
      ['.vscode/extensions/anthropic.claude-code-2.1.10-linux-x64', '.vscode/extensions/anthropic.claude-code-2.1.9-linux-x64', '.vscode-server/extensions/anthropic.claude-code-2.0.99-linux-x64'],
      'the programs inside Claude Code\'s VS Code extension are tried newest first');
  }
  {
    /* Where Claude Code's installers put the program, for an editor started without them on PATH */
    const home = path.join(path.sep, 'h');
    const dirs = { [path.join(home, '.nvm', 'versions', 'node')]: ['v18.20.0', 'v22.11.0', 'v20.1.0', 'notes'] };
    const readdir = (d) => { if (!dirs[d]) throw new Error('none'); return dirs[d]; };
    const listed = (o) => (typeof L.installedPrograms === 'function' ? L.installedPrograms(o) : []);
    const unixList = listed({ env: {}, home, platform: 'linux', readdir, read: () => 'color=true\nprefix = ~/npm-root\n' });
    eq(unixList.map((p) => (p.startsWith(home) ? `~/${path.relative(home, p).split(path.sep).join('/')}` : p)),
      ['~/.local/bin/claude', '~/.claude/local/claude', '~/npm-root/bin/claude', '~/.npm-global/bin/claude', '~/.nvm/versions/node/v22.11.0/bin/claude', '~/.volta/bin/claude',
        '~/.bun/bin/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude'],
      'the native installer\'s place, npm\'s global bin (the prefix set in ~/.npmrc, ~/.npm-global, the newest Node of nvm), Volta, Bun and Homebrew are looked in');
    const winList = listed({ env: { APPDATA: 'C:\\Users\\me\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\me' }, home: 'C:\\Users\\me', platform: 'win32',
      read: () => { throw new Error('none'); } });
    eq(winList.slice(0, 2), ['C:\\Users\\me\\.local\\bin\\claude.exe', 'C:\\Users\\me\\AppData\\Roaming\\npm\\claude.cmd'],
      'on Windows the native installer\'s %USERPROFILE%\\.local\\bin and npm\'s %APPDATA%\\npm are looked in');
    /* The places are joined as this system joins paths, as the list above is. */
    const npmBin = path.join('/opt/npm', 'bin', 'claude');
    eq([L.findProgram({ env: { PATH: '/nowhere', npm_config_prefix: '/opt/npm' }, platform: 'linux', home, exists: has([npmBin, path.join(home, '.bun', 'bin', 'claude')]) }),
      /agentTower\.chat\.claude\.channels/.test(L.NOT_FOUND || '') && /"program"/.test(L.NOT_FOUND || '')], [npmBin, true],
    'with no claude on PATH the first of those places that has one is used, and when none has, the error says which setting names the program');
  }
  const a = L.argsFor({ session: { id: SID }, model: 'sonnet', effort: 'high', permissionMode: 'acceptEdits' });
  eq(a.slice(L.STREAM_ARGS.length), ['--session-id', SID, '--model', 'sonnet', '--effort', 'high', '--permission-mode', 'acceptEdits', '--allow-dangerously-skip-permissions'],
    'a new conversation starts with its session id, the model, effort and permission mode, allowing a switch to Bypass permissions');
  eq(L.argsFor({ session: { resume: SID, id: SID }, effort: 'huge', permissionMode: 'yolo' }).slice(L.STREAM_ARGS.length), ['--resume', SID, '--allow-dangerously-skip-permissions'],
    'an existing conversation is resumed, and an unknown effort or permission mode is left out');
  eq(['--include-partial-messages', '--permission-prompt-tool=stdio', '--setting-sources=user,project,local', '--replay-user-messages'].every((x) => L.STREAM_ARGS.includes(x)), true,
    'the program streams partial messages, asks permission over stdio, reads the user\'s, project\'s and local settings, and echoes messages back');
  const base = { PATH: '/bin', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: SID, CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_USE_BEDROCK: '1', AWS_PROFILE: 'work' };
  const clean = L.cleanEnv(base);
  eq([clean.CLAUDECODE, clean.CLAUDE_CODE_SESSION_ID, clean.CLAUDE_CODE_ENTRYPOINT, clean.CLAUDE_CODE_USE_BEDROCK, clean.AWS_PROFILE], [undefined, undefined, undefined, '1', 'work'],
    'only the variables of a parent conversation are dropped');
  const l = launchOf({ name: 'Mine', program: '/opt/wrap', args: ['--aws-profile', 'test'], env: { AWS_REGION: 'us-west-2', AWS_PROFILE: 'other' } },
    { program: '/found/claude', args: L.argsFor({ session: { resume: SID } }), baseEnv: clean });
  eq([l.command, l.args.slice(0, 3), l.args.slice(-3), l.env.AWS_REGION, l.env.AWS_PROFILE], ['/opt/wrap', ['--aws-profile', 'test', '--output-format'], ['--resume', SID, '--allow-dangerously-skip-permissions'], 'us-west-2', 'other'],
    'a channel\'s program, arguments (before the engine\'s) and variables (over the extension\'s) are used');
}

/* The engine and its conversations, against the stand-in program */
async function enginePart({ eq, ok, bad, tmp, wait, root }) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { contentOf, DECLINED_BECAUSE, ANNOUNCE_WAIT_MS } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const fakeDir = tmp('claude-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const config = tmp('claude-conv-config');
  const log = path.join(tmp('claude-conv-log'), 'starts.jsonl');
  const channel = (name) => ({ name, program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: log, FAKE_CHANNEL: name } });
  let chans = [channel('Fake')];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: '99999999-9999-4999-8999-999999999999' };
  const storageDir = tmp('claude-storage');
  const engine = createEngine({ env, storageDir, channels: () => chans, log: () => {}, claudeSettings: () => ({}) });
  const cwd = tmp('claude-conv-cwd');
  const records = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((x) => JSON.parse(x)) : []);
  const starts = () => records().filter((r) => r.args);
  const renames = () => records().filter((r) => r.renamed);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  eq([engine.id, engine.label, engine.loginArgs, (await engine.listModels()).map((m) => [m.id, m.providerId, m.known])],
    ['claude', 'Claude Code', ['auth', 'login'], [['claude/default', 'claude', false], ['claude/opus', 'claude', false], ['claude/sonnet', 'claude', false], ['claude/haiku', 'claude', false]]],
    'before any conversation has started, the models are the program\'s aliases, not known');
  const changes = [];
  const sub = engine.onDidChangeSessions((x) => changes.push(x));
  const c = await engine.createSession(cwd, {});
  const events = [];
  c.on((ev) => events.push(ev));
  const since = (n) => events.slice(n);
  const shape = (evs) => evs.filter((e) => !['usage', 'text', 'textEnd', 'reasoning'].includes(e.type)).map((e) => (e.type === 'userMessage' ? `user:${e.text}` : e.type));
  const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  try {
    {
      const end = await withTimeout(c.send('hello'), 20000, 'the first message');
      const evs = since(0);
      const text = evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
      /* What the program says as it starts (its commands, its models, the options, what it waits for) comes before the
         turn. */
      const turn = evs.filter((e) => !['commands', 'modelsChanged', 'options', 'pending'].includes(e.type));
      eq([c.engine, end.type, end.reason, text, turn[0].type, evs.filter((e) => e.type === 'userMessage').map((e) => e.text)], ['claude', 'turnEnd', 'endTurn', 'echo: hello', 'turnStart', ['hello']],
        'a message starts a turn, its echo is the user\'s message, the reply streams, and send() resolves with the turn\'s end');
      eq([turn[0].modelId, turn[0].effort, c.options().find((o) => o.id === 'effort').value, c.options().find((o) => o.id === 'effort').values.map((v) => v.name)], ['claude/claude-fake-1', undefined, 'medium', ['Low', 'Medium', 'High']],
        'the first turn of a new conversation names the model the program runs with and no effort, since none was chosen, and the effort option highlights the program\'s level among the model\'s levels, using the Claude Code panel\'s names for them');
      const s = starts()[0] || { args: [], env: {} };
      eq([s.args.slice(s.args.indexOf('--session-id'), s.args.indexOf('--session-id') + 2), s.env.CLAUDECODE, s.env.CLAUDE_CODE_SESSION_ID, s.env.FAKE_CHANNEL, s.cwd === fs.realpathSync(cwd)],
        [['--session-id', c.id], null, null, 'Fake', true], 'a new conversation starts the channel\'s program with the id chosen here, in its folder, without a parent conversation\'s variables');
      eq([c.commands(), c.options().map((o) => [o.id, o.values.map((v) => v.value).join(',')]), c.getModel(), c.status],
        [[{ name: 'review', description: 'Review the changes' }], [['effort', 'low,medium,high'], ['mode', 'default,acceptEdits,plan,bypassPermissions'], ['thinking', 'on,off'], ['switchModelsOnFlag', 'on,off']], 'claude/claude-fake-1', 'idle'],
        'the slash commands and the model\'s effort levels come from the program\'s answer to initialize; with a single channel the options have no channel choice, and no auto mode, since no model in that answer runs it; Thinking, the model\'s row not saying it cannot be turned off');
      const usage = evs.filter((e) => e.type === 'usage').pop();
      eq([usage.costUsd, usage.contextWindow], [0.01, 200000], 'the turn\'s cost and the model\'s context window are reported');
      const models = await engine.listModels();
      eq(models.map((m) => [m.id, m.name, m.known, m.supports.reasoning]), [['claude/default', 'Default', true, 'effort'], ['claude/claude-fake-2', 'Fake Two', true, 'none']],
        'once a conversation has started, the models are those the program announced, kept for later');
      eq([evs.filter((e) => e.type === 'modelsChanged').length, evs.findIndex((e) => e.type === 'modelsChanged') < evs.findIndex((e) => e.type === 'turnStart'), models.map((m) => m.efforts)],
        [1, true, [['low', 'medium', 'high'], undefined]],
        'the first program to announce its models says so once, before its turn, for the pages to list them again; each model names the effort levels it takes, none for one without effort');
      const listed = await engine.listSessions();
      eq([listed.length, listed[0].id, listed[0].status, listed[0].channel, changes.some((x) => !x.sessionId), changes.some((x) => x.sessionId === c.id), await engine.owns(c.id)],
        [1, c.id, 'idle', 'Fake', true, true, true], 'the conversation is listed, onDidChangeSessions reports it and its changes, and the engine owns its id');
    }

    /* Deny stops the turn where it is, as Claude Code's own No does: no result for the call and no reply. */
    for (const [decision, reply, isError, reason] of [['allowOnce', 'ran it', false, 'endTurn'], ['allowSession', 'ran it and kept the rule', false, 'endTurn'], ['deny', '', null, 'aborted']]) {
      const n = events.length;
      const off = c.on((ev) => {
        if (ev.type !== 'permission') return;
        if (ev.request.kind === 'command' && ev.request.command === 'echo hi' && ev.request.tool === 'Bash' && ev.toolId && c.status === 'waiting' && c.waitingKind === 'permission') ok(`${decision}: the permission request carries the command, the tool name Bash and the call's id, and the conversation waits for permission`);
        else bad(`${decision}: the prompt is ${JSON.stringify(ev)}, the conversation ${c.status}`);
        c.respondPermission(ev.requestId, decision);
      });
      const end = await withTimeout(c.send('tool: echo hi'), 20000, decision);
      off();
      const evs = since(n);
      const settled = evs.find((e) => e.type === 'permissionSettled');
      const result = evs.find((e) => e.type === 'toolResult');
      eq([evs.filter((e) => e.type === 'toolCall').map((e) => e.name), settled && settled.decision, result ? result.isError : null, evs.filter((e) => e.type === 'text').map((e) => e.delta).join(''), end && end.reason],
        [['Bash'], decision, isError, reply, reason], `${decision}: the tool call, the settled decision, the tool result, the reply and how the turn ends all follow the decision`);
    }

    /* A denial that says what to do instead goes on, as Claude Code's own No with a reason does. */
    {
      const n = events.length;
      let request = null;
      const off = c.on((ev) => { if (ev.type === 'permission') { request = ev.request; c.respondPermission(ev.requestId, 'deny', { message: '  Use yarn test instead.  ' }); } });
      const end = await withTimeout(c.send('tool: npm test'), 20000, 'the denial with what to do instead');
      off();
      const evs = since(n);
      const result = evs.find((e) => e.type === 'toolResult');
      const settled = evs.find((e) => e.type === 'permissionSettled');
      eq([settled && settled.decision, result && result.isError, result && result.content, replyOf(evs), end && end.reason],
        ['deny', true, `${DECLINED_BECAUSE} Use yarn test instead.`, 'it was denied', 'endTurn'],
        'a denial with what to do instead gives the model those words in place of the call\'s result, and the turn goes on to its reply');
      eq(request && request.allowSession, { label: 'Bash(npm test) for this session', rules: ['Bash(npm test)'], directories: [], destination: 'session', where: 'this session', file: '' },
        'the request names what allowing it in the project grants: the program\'s rule, and where it is kept');
    }

    /* A command running in the foreground moves to the background, as Claude Code's own Run in background does. */
    {
      const n = events.length;
      const moves = [];
      const off = c.on((ev) => { if (ev.type === 'foreground') moves.push(c.runInBackground(ev.toolId)); });
      const t0 = Date.now();
      const end = await withTimeout(c.send('fg'), 20000, 'the foreground command');
      const took = Date.now() - t0;
      off();
      await wait(800);
      const evs = since(n);
      const call = evs.find((e) => e.type === 'toolCall') || {};
      const fg = evs.filter((e) => e.type === 'foreground');
      eq([fg.map((e) => e.toolId === call.id), await Promise.all(moves), /^Command was manually backgrounded/.test((evs.find((e) => e.type === 'toolResult') || {}).content), replyOf(evs), end && end.reason, took < 6000],
        [[true], ['moved'], true, 'it goes on in the background', 'endTurn', true],
        'a call running in the foreground is named by a foreground event, runInBackground() moves it, its result says so at once and the turn goes on');
      eq(evs.filter((e) => e.type === 'background').map((e) => e.status), ['running', 'done'], 'the command shows as background work until it ends');
      eq([await c.runInBackground(call.id), await c.runInBackground('')], ['notFound', 'notFound'], 'a call that no longer runs in the foreground, or none, is not found');
    }

    /* What the conversation left running stops from here, as with Claude Code's own Stop. */
    {
      const n = events.length;
      const off = c.on((ev) => { if (ev.type === 'foreground') c.runInBackground(ev.toolId); });
      await withTimeout(c.send('fgkeep'), 20000, 'the command left running');
      off();
      const bg = since(n).find((e) => e.type === 'background') || {};
      const stopped = await withTimeout(c.stopBackground(bg.id), 10000, 'stopping it');
      const again = await c.stopBackground(bg.id);
      const unknown = await c.stopBackground('nope');
      eq([bg.status, stopped, since(n).filter((e) => e.type === 'background').map((e) => e.status), again.ok, !!again.said, unknown.ok],
        ['running', { ok: true, said: '' }, ['running', 'done'], false, true, false],
        'stopBackground() stops a command the conversation left running in the background, which then shows as done; once it has ended, or for an id it never gave, it says so and stops nothing');
    }

    /* What fills the context window, as Claude Code's own context usage box shows it. */
    {
      const u = await c.contextUsage();
      eq(u && [u.model, u.totalTokens, u.maxTokens, u.percentage, u.autoCompactAt, u.categories.map((x) => [x.id, x.name, x.kind, x.tokens]), u.memoryFiles.map((f) => [path.basename(f.path), f.type, f.tokens]), u.agents],
        ['claude-fake-1', 10000, 200000, 5, 167000, [['system_prompt', 'System prompt', 'used', 2400], ['system_tools_deferred', 'System tools (deferred)', 'deferred', 9000],
          ['memory_files', 'Memory files', 'used', 1200], ['messages', 'Messages', 'used', 6400], ['autocompact_buffer', 'Autocompact buffer', 'buffer', 33000], ['free_space', 'Free space', 'free', 157000]],
        [['CLAUDE.md', 'Project', 1200]], []],
        'contextUsage() gives each category of the context window with its tokens and kind, the memory files, and where the program compacts');
      const est = await c.contextUsage({ estimate: true });
      const other = createEngine({ env, storageDir: tmp('claude-context-store'), channels: () => [channel('Fake')], log: () => {} });
      const fresh = await other.createSession(cwd, {});
      const wasRunning = fresh.running();
      const started = await fresh.contextUsage();
      eq([est && est.memoryFiles[0].tokens, wasRunning, started && started.totalTokens, fresh.running()], [190, false, 10000, true],
        'an estimate is asked for as such, and a conversation whose program is not running starts it to answer, as Claude Code\'s own panel does');
      await other.dispose();
    }

    {
      /* A request to edit or write a file carries the whole file as it is and as the tool would leave it. */
      const { MAX_BYTES } = require(path.join(root, 'src', 'engines', 'claude', 'edit-preview.js'));
      const dir = tmp('claude-edit-files');
      const put = (name, text) => { const p = path.join(dir, name); if (text !== undefined) fs.writeFileSync(p, text); return p; };
      const asked = async (tool, input, reason) => {
        let got = null;
        const off = c.on((ev) => { if (ev.type === 'permission' && !got) { got = ev.request; c.respondPermission(ev.requestId, 'deny'); } });
        await withTimeout(c.send(`edit: ${JSON.stringify({ tool, input, reason })}`), 20000, `the ${tool} request`);
        off();
        return got || {};
      };
      const shown = (r) => [r.kind, r.diff || null, r.detail || ''];

      const one = put('one.txt', 'one\ntwo\nthree\n');
      eq(shown(await asked('Edit', { file_path: one, old_string: 'two', new_string: 'TWO', replace_all: false })),
        ['edit', { path: one, before: 'one\ntwo\nthree\n', after: 'one\nTWO\nthree\n' }, ''],
        'an Edit request carries the whole file as it is and as the edit leaves it');
      const all = put('all.txt', 'a b a\n');
      eq(shown(await asked('Edit', { file_path: all, old_string: 'a', new_string: '$&A', replace_all: true })),
        ['edit', { path: all, before: 'a b a\n', after: '$&A b $&A\n' }, ''],
        'with replace_all every match is replaced, and the new text is taken literally');
      const multi = put('multi.txt', 'one\ntwo\nthree\n');
      eq(shown(await asked('MultiEdit', { file_path: multi, edits: [{ old_string: 'one', new_string: 'ONE' }, { old_string: 'three', new_string: 'THREE' }] })),
        ['edit', { path: multi, before: 'one\ntwo\nthree\n', after: 'ONE\ntwo\nTHREE\n' }, ''],
        'a MultiEdit request carries the file with each of its edits made in turn');
      const fresh = put('fresh.txt');
      eq(shown(await asked('Write', { file_path: fresh, content: 'hello\n' })), ['write', { path: fresh, before: '', after: 'hello\n' }, ''],
        'a Write request for a new file has nothing before');
      const over = put('over.txt', 'old\ncontent\n');
      eq(shown(await asked('Write', { file_path: over, content: 'new\n' })), ['write', { path: over, before: 'old\ncontent\n', after: 'new\n' }, ''],
        'a Write request over a file has the file as it is before and the content after');
      const quoted = put('quoted.txt', 'say \u201chello\u201d now\n');
      const crlf = put('crlf.txt', 'one\r\ntwo\r\nthree\r\n');
      eq([shown(await asked('Edit', { file_path: quoted, old_string: 'say "hello"', new_string: 'say "bye"' })),
        shown(await asked('Edit', { file_path: crlf, old_string: 'two', new_string: '' })),
        shown(await asked('Edit', { file_path: crlf, old_string: 'two\nthree', new_string: 'TWO\nTHREE\nFOUR' }))],
      [['edit', { path: quoted, before: 'say \u201chello\u201d now\n', after: 'say \u201cbye\u201d now\n' }, ''],
        ['edit', { path: crlf, before: 'one\r\ntwo\r\nthree\r\n', after: 'one\r\nthree\r\n' }, ''],
        ['edit', { path: crlf, before: 'one\r\ntwo\r\nthree\r\n', after: 'one\r\nTWO\r\nTHREE\r\nFOUR\r\n' }, '']],
      'as Claude Code edits: straight quotes match the file\'s curly ones and the new text takes them, CRLF line ends are matched as LF and kept, and removing a line takes its line end');
      const twice = put('twice.txt', 'x\nx\n');
      eq([shown(await asked('Edit', { file_path: one, old_string: 'four', new_string: 'FOUR' }, 'Claude requested permissions to edit one.txt.')),
        shown(await asked('Edit', { file_path: twice, old_string: 'x', new_string: 'y' }))],
      [['edit', { path: one, before: 'four', after: 'FOUR' }, 'Claude requested permissions to edit one.txt.\nOnly the edit is shown, not the whole file: the text to replace is not in the file as it is now.'],
        ['edit', { path: twice, before: 'x', after: 'y' }, 'Only the edit is shown, not the whole file: the text to replace is in the file 2 times and replace_all is not set.']],
      'when the text to replace is not in the file, or is there more than once without replace_all, the request has only the edit and says why');
      const big = put('big.txt', `${'x'.repeat(MAX_BYTES)}\n`);
      eq([shown(await asked('Edit', { file_path: big, old_string: 'x\n', new_string: 'y\n' })), shown(await asked('Write', { file_path: big, content: 'small\n' }))],
        [['edit', { path: big, before: 'x\n', after: 'y\n' }, 'Only the edit is shown, not the whole file: the file is larger than 2 MB.'],
          ['write', null, 'No diff with the file as it is now: the file is larger than 2 MB.']],
        'a file larger than 2 MB is not read: an Edit request has only the edit, a Write request no diff, and each says why');
    }

    {
      const n = events.length;
      const off = c.on((ev) => { if (ev.type === 'question') c.respondQuestion(ev.requestId, { action: 'accept', content: { q0: 'Blue' } }); });
      await withTimeout(c.send('ask'), 20000, 'the question');
      off();
      const q = since(n).find((e) => e.type === 'question');
      eq([q && q.message, q && q.schema.properties.q0.enum, since(n).filter((e) => e.type === 'text').map((e) => e.delta).join('')], ['Which colour?', ['Red', 'Blue'], 'you chose Blue'],
        'AskUserQuestion is a question whose options are the form\'s choices, and the answer reaches the program');
    }

    {
      const n = events.length;
      await withTimeout(c.send('subagent'), 20000, 'the subagent');
      eq(since(n).filter((e) => e.type === 'subagent').map((e) => [e.status, e.event ? e.event.type : '']), [['running', ''], ['running', 'text'], ['running', 'text'], ['done', '']],
        'a subagent shows while it runs, with its own reply as it streams, and ends with its call');
    }

    {
      const n = events.length;
      const off = c.on((ev) => { if (ev.type === 'text' && c.status === 'working') { off(); c.abort(); } });
      const end = await withTimeout(c.send('slow'), 20000, 'the stopped turn');
      eq([end.reason, since(n).filter((e) => e.type === 'userMessage').length], ['aborted', 1], 'abort() stops the turn and it ends as aborted, without a message for the note it leaves');
    }

    {
      await c.setModel('claude/claude-fake-2');
      eq([c.getModel(), c.options().map((o) => o.id)], ['claude/claude-fake-2', ['mode', 'thinking', 'switchModelsOnFlag']],
        'a model is changed in the running program, and a model without effort levels gets no effort option; Thinking stays, its row not saying it cannot be turned off');
      const refused = await c.setModel('restricted').then(() => '', (e) => e.message);
      eq([refused.includes('restricted by your organization'), c.getModel()], [true, 'claude/claude-fake-2'], 'when the program refuses a model, the one in use stays and the error says why');
      const proj = path.join(config, 'projects', require(path.join(root, 'src', 'engines', 'claude', 'sessions.js')).projectName(cwd));
      const tfile = path.join(proj, `${c.id}.jsonl`);
      const hadTranscript = fs.existsSync(tfile);
      if (!hadTranscript) {
        fs.mkdirSync(path.join(proj, c.id, 'subagents'), { recursive: true });
        fs.writeFileSync(tfile, 'x'.repeat(2048));
        fs.writeFileSync(path.join(proj, c.id, 'subagents', 'a.jsonl'), 'y'.repeat(2048));
      }
      const rows = await c.info();
      /* The same conversation as seen with the home folder above its Claude Code folder. */
      const homeWas = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
      let fromHome = '';
      process.env.HOME = process.env.USERPROFILE = path.dirname(config);
      try { fromHome = ((await c.info()).find((r) => r.label === 'Transcripts') || {}).value || ''; } finally {
        for (const [k, v] of Object.entries(homeWas)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      }
      if (!hadTranscript) fs.rmSync(tfile, { force: true });
      eq([rows.map((r) => r.label), rows[0].value === `${process.execPath} (Claude Code 2.1.346)`, /checked with/.test(rows[1].value), /^pid \d+$/.test(rows[2].value), rows[3].value, hadTranscript || rows[4].value === '4 KB', c.programInfo() !== null],
        [['Program', 'Version', 'Process', 'Transcripts', 'On disk'], true, true, true, proj, true, true],
        'the information box gets the program and its version, whether the engine was checked with it, its process, the folder of the transcript (outside the home folder, as it is) and its size, and the answer to initialize stays at hand');
      eq(fromHome, `~${path.sep}${path.relative(path.dirname(config), proj)}`, 'with the Claude Code folder under the home folder, the information box writes the folder of the transcript from ~');
      {
        const { homeShown } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
        const same = (x) => x;
        eq([
          homeShown('/home/u/.claude/projects/-w', { home: '/home/u', platform: 'linux', realpath: same }),
          homeShown('/home/u/.claude/projects/-w', { home: '/home/u/', platform: 'linux', realpath: same }),
          homeShown('/home/u', { home: '/home/u', platform: 'linux', realpath: same }),
          homeShown('/data/home/u/.claude/projects/-w', { home: '/home/u', platform: 'linux', realpath: () => '/data/home/u' }),
          homeShown('/home/user2/.claude/projects/-w', { home: '/home/u', platform: 'linux', realpath: same }),
          homeShown('/opt/claude-config/projects/-w', { home: '/home/u', platform: 'linux', realpath: same }),
          homeShown('/srv/claude/projects/-w', { home: '/', platform: 'linux', realpath: same }),
          homeShown('/home/U/.claude/projects/-w', { home: '/home/u', platform: 'darwin', realpath: same }),
          homeShown('C:\\Users\\Ann\\.claude\\projects\\C--w', { home: 'c:\\users\\ann', platform: 'win32', realpath: same }),
          homeShown('C:\\Users\\Ann\\.claude\\projects\\C--w', { home: 'C:/Users/Ann', platform: 'win32', realpath: same }),
          homeShown('D:\\claude\\projects\\C--w', { home: 'C:\\Users\\Ann', platform: 'win32', realpath: same }),
          homeShown('C:\\claude\\projects\\C--w', { home: 'C:\\', platform: 'win32', realpath: same }),
          homeShown('/home/u/.claude/projects/-w', { home: '/home/u', platform: 'linux', realpath: () => { throw new Error('gone'); } }),
        ], [
          '~/.claude/projects/-w', '~/.claude/projects/-w', '~', '~/.claude/projects/-w', '/home/user2/.claude/projects/-w', '/opt/claude-config/projects/-w',
          '/srv/claude/projects/-w', '/home/U/.claude/projects/-w', '~\\.claude\\projects\\C--w', '~\\.claude\\projects\\C--w', 'D:\\claude\\projects\\C--w',
          'C:\\claude\\projects\\C--w', '~/.claude/projects/-w',
        ], 'a folder under the home folder, given by its path or its real path, is written from ~ in its own separators, Windows matching either case and either slash; one beside it, outside it, or under a home that is a root, as it is');
      }
      const fromInit = c.runsUnasked();
      await c.setOption('mode', 'plan');
      const planBefore = c.runsUnasked();
      await c.setOption('mode', 'bypassPermissions', { confirmed: true });
      const bypass = c.runsUnasked();
      await c.setOption('mode', 'plan');
      const plan = c.runsUnasked();
      await c.setOption('mode', 'acceptEdits');
      eq([fromInit, planBefore, bypass, plan, c.runsUnasked()], [false, false, true, true, false],
        'runsUnasked() follows the permission mode: the init message\'s default asks, plan counts as not asking only once Bypass permissions was confirmed in the conversation, bypassPermissions does not ask, acceptEdits asks');
      const err = await c.setOption('effort', 'huge').then(() => '', (e) => e.message);
      eq([c.options().find((o) => o.id === 'mode').value, err], ['acceptEdits', 'Unknown effort: huge'], 'the permission mode changes, and an unknown effort is refused');
      await c.setModel('claude/default');
      await c.setOption('effort', 'high');
      const high = c.options().find((o) => o.id === 'effort').value;
      const atHigh = events.length;
      await withTimeout(c.send('at high'), 20000, 'the turn at an effort');
      const started = events.slice(atHigh).find((e) => e.type === 'turnStart');
      eq([started && started.effort, c.options().find((o) => o.id === 'effort').value], ['high', 'high'],
        'a turn starts with the effort chosen for the conversation, for the line under its reply, and the option lights it');
      await c.setOption('effort', '');
      eq([high, c.options().find((o) => o.id === 'effort').value, c.options().find((o) => o.id === 'effort').values.some((v) => v.value === '')], ['high', 'medium', false],
        'an effort is chosen, and clearing it lights the program\'s own level again, with no Default of its own among the levels');
      const atDefault = events.length;
      await withTimeout(c.send('at default'), 20000, 'the turn at the program\'s own effort');
      const own = events.slice(atDefault).find((e) => e.type === 'turnStart');
      const cleared = records().filter((r) => r.flags && Object.prototype.hasOwnProperty.call(r.flags, 'effortLevel')).pop();
      eq([cleared && cleared.flags.effortLevel, own && own.effort], [null, undefined],
        'choosing Default again clears the level in the running program at once, and the next turn runs at the program\'s own level without naming an effort');
      await c.setModel('claude/claude-fake-2');
    }

    {
      const end = await withTimeout(c.send('fail'), 20000, 'the failed turn');
      eq([end.reason, end.error && end.error.kind], ['error', 'throttled'], 'a turn whose model call was throttled ends with an error of kind throttled');
      const before = starts().length;
      const crash = await withTimeout(c.send('crash'), 20000, 'the crash');
      eq([crash.reason, crash.error && crash.error.message, c.running()], ['error', 'fake: lost the connection to the model', false],
        'a program that dies in a turn ends the turn with what it wrote on stderr');
      const again = await withTimeout(c.send('after'), 20000, 'the restart');
      const s = starts().slice(before).pop() || { args: [] };
      eq([again.reason, s.args.includes('--resume') && s.args[s.args.indexOf('--resume') + 1] === c.id, s.args[s.args.indexOf('--permission-mode') + 1], s.args[s.args.indexOf('--model') + 1]],
        ['endTurn', true, 'acceptEdits', 'claude-fake-2'], 'the next message starts the program again on the same session, with the model and mode chosen');
      const m = events.length;
      const [died, kept] = await withTimeout(Promise.all([c.send('crash'), c.send('sent as it died')]), 20000, 'a message sent as the program dies');
      eq([died.reason, kept.reason, replyOf(since(m)), since(m).filter((e) => e.type === 'userMessage').map((e) => `${e.text}${e.held ? ' (held)' : ''}`)],
        ['error', 'endTurn', 'echo: sent as it died', ['crash', 'sent as it died (held)', 'sent as it died']],
        'a message the program had not taken when it died goes to the next process: given held as it was first written, and once more as the next process takes it');
    }

    {
      chans = [channel('Fake'), channel('Other')];
      eq(c.options()[0], { id: 'channel', name: 'Channel', value: 'Fake', values: [{ value: 'Fake', name: 'Fake' }, { value: 'Other', name: 'Other' }] },
        'with more than one channel, the conversation offers a choice of channel');
      const before = starts().length;
      await c.setOption('channel', 'Other');
      await wait(300);
      const end = await withTimeout(c.send('moved'), 20000, 'the change of channel');
      const s = starts().slice(before).pop() || { args: [], env: {} };
      eq([end.reason, s.env.FAKE_CHANNEL, s.args[s.args.indexOf('--resume') + 1] === c.id, c.channel()], ['endTurn', 'Other', true, 'Other'],
        'a change of channel after the first message resumes the same conversation on the other channel');
    }

    {
      const n = events.length;
      const [a, b] = await withTimeout(Promise.all([c.send('one'), c.send('two')]), 20000, 'two messages');
      eq([a.reason, b.reason, since(n).filter((e) => e.type === 'text').map((e) => e.delta).join('')], ['endTurn', 'endTurn', 'echo: oneecho: two'],
        'two messages sent together each get their reply');
    }

    {
      const n = events.length;
      const before = starts().length;
      let mid = null;
      const off = c.on((ev) => { if (ev.type === 'toolCall' && !mid) mid = c.send('mid one'); });
      const first = await withTimeout(c.send('step'), 20000, 'the turn with a tool');
      off();
      const second = await withTimeout(mid || Promise.resolve(null), 20000, 'the message sent during it');
      const evs = since(n);
      eq([first.reason, !!second && second.turnId === first.turnId, shape(evs), replyOf(evs), starts().length - before],
        ['endTurn', true, ['turnStart', 'user:step', 'userMessageTaken', 'toolCall', 'user:mid one', 'toolResult', 'user:mid one', 'turnEnd'], 'stepped, and read: mid one', 0],
        'a message sent while the turn waits for a tool goes to the program at once, given held, and joins that turn after the tool\'s result, given again; both sends end with the turn; the one that began the turn is said to be taken as the program replies to it');
      eq(evs.filter((e) => e.type === 'userMessage' && e.text === 'mid one').map((e) => !!e.held), [true, false], 'held as it was written, then taken');
    }

    {
      const n = events.length;
      const t0 = Date.now();
      const p1 = c.send('pause long');
      const p2 = c.send('later');
      const end1 = await withTimeout(p1, 20000, 'the turn that runs');
      const ended1 = Date.now();
      const end2 = await withTimeout(p2, 20000, 'the message that waited');
      const gotAll = records().filter((r) => r.received === 'later' && r.at >= t0);
      const got = gotAll[0];
      const evs = since(n);
      const named = evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId).join(' ') === evs.filter((e) => e.type === 'userMessage' && !e.held).map((e) => `turn-${e.messageId}`).join(' ');
      eq([end1.reason, end2.reason, end1.turnId !== end2.turnId, !!got && got.at < ended1, gotAll.length, shape(evs), evs.filter((e) => e.type === 'turnStart').map((e) => !!e.unsolicited), named,
        evs.filter((e) => e.type === 'userMessage').map((e) => !!e.held)],
      ['endTurn', 'endTurn', true, true, 1, ['turnStart', 'user:pause long', 'user:later', 'userMessageTaken', 'turnEnd', 'turnStart', 'user:later', 'turnEnd'], [false, false], true, [false, true, false]],
      'a message sent while the model writes reaches the program before the turn ends, given held; the program begins the next turn with it, where it is given again, and send() ends with that turn; each turn is named after the uuid of the message that began it');
    }

    {
      const n = events.length;
      const [e1, e2, e3] = await withTimeout(Promise.all([c.send('pause'), c.send('b1'), c.send('b2', { images: [{ mediaType: 'image/png', data: 'AAA', name: 'dot.png' }] })]),
        20000, 'two messages that waited');
      const evs = since(n);
      const told = (held) => evs.filter((e) => e.type === 'userMessage' && !!e.held === held).map((e) => [e.text, (e.attachments || []).map((x) => x.name).join(',')]);
      eq([e1.turnId !== e2.turnId, e2.turnId === e3.turnId, told(false), told(true), evs.filter((e) => e.type === 'turnStart').length, replyOf(evs)],
        [true, true, [['pause', ''], ['b1', ''], ['b2', 'dot.png']], [['b1', ''], ['b2', 'dot.png']], 2, 'pausedecho: b1\nb2'],
        'messages that waited for a turn go to the model together in the next one; each is given held once as it was written and taken once, as it was sent, with its attachments');
    }

    {
      const n = events.length;
      let after = null;
      const off = c.on((ev) => { if (ev.type === 'text' && !after) { after = c.send('after the stop'); c.abort(); } });
      const stopped = await withTimeout(c.send('slow'), 20000, 'the stopped turn with a message waiting');
      off();
      const next = await withTimeout(after || Promise.resolve(null), 20000, 'the message sent before the stop');
      eq([stopped.reason, next && next.reason, !!next && next.turnId !== stopped.turnId, replyOf(since(n)).endsWith('echo: after the stop')], ['aborted', 'endTurn', true, true],
        'a message sent before a turn is stopped runs in the turn after it');
    }
    eq([await engine.session(c.id, { cwd }) === c, await engine.runningElsewhere(c.id)], [true, ''], 'session() returns the running conversation, and runningElsewhere() gives \'\' for it');
    await engine.renameSession(c.id, 'Named here');
    eq([renames().pop(), c.title], [{ pid: c.pid(), renamed: 'Named here', session: c.id }, 'Named here'], 'a running conversation is renamed through its program');
  } finally {
    sub.dispose();
    await engine.dispose();
  }
  /* dispose() closes each program's input and kills one still running EXIT_WAIT_MS later, so the check waits for the
     program's exit (stopped()) rather than a fixed time; the bound keeps a program that never ends from holding the
     suite. */
  await new Promise((resolve) => { const t = setTimeout(resolve, 10000); c.stopped().then(() => { clearTimeout(t); resolve(); }); });
  eq(c.running(), false, 'dispose() ends the engine\'s processes');

  /* A long transcript renamed long ago: the rename names it, though its tail holds only a later generated title or none */
  {
    const S2 = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const dir = tmp('claude-long-title');
    const rec = (o) => JSON.stringify({ timestamp: '2026-12-01T09:00:00.000Z', cwd: dir, ...o });
    const filler = (n) => Array.from({ length: n }, (_, i) => rec({ type: 'assistant', uuid: `f${i}`, message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'x'.repeat(2000) }] } }));
    const head = [rec({ type: 'user', uuid: 'u1', message: { role: 'user', content: [{ type: 'text', text: 'The first prompt' }] } }), JSON.stringify({ type: 'ai-title', aiTitle: 'Early generated title' })];
    const write = (name, lines) => { const f = path.join(dir, `${name}.jsonl`); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; };
    const renamed = [JSON.stringify({ type: 'custom-title', customTitle: 'Named by the user' })];
    const a = write('a', [...head, ...filler(50), ...renamed, ...filler(300), JSON.stringify({ type: 'ai-title', aiTitle: 'Later generated title' }), ...filler(5)]);
    const b = write('b', [...head, ...filler(50), ...renamed, ...filler(300)]);
    const c = write('c', [...head, ...filler(400), JSON.stringify({ type: 'ai-title', aiTitle: 'Later generated title' }), ...filler(5)]);
    const titles = [a, b, c].map((f) => (S2.summarize(f) || {}).title);
    fs.appendFileSync(b, renamed.map(() => JSON.stringify({ type: 'custom-title', customTitle: 'Renamed again' })).join('\n') + '\n' + filler(300).join('\n') + '\n');
    const replayed = async (f) => ((await S2.historyOf(f)).filter((x) => x.type === 'title').pop() || {}).title;
    eq([fs.statSync(a).size > 512 * 1024, titles, S2.summarize(b).title, await replayed(a), await replayed(c)],
      [true, ['Named by the user', 'Named by the user', 'Later generated title'], 'Renamed again', 'Named by the user', 'Later generated title'],
      'a rename far back in a long transcript names it, in the list and in the replay, over a generated title in its tail or none; a later rename, once the tail has moved past it, names it then; without a rename the latest generated title does');
  }

  /* A copy made from before a message, and a rewind to before one, the conversation only */
  {
    const sid = '66666666-6666-4666-8666-666666666666';
    const u = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
    const proj = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
    fs.mkdirSync(proj, { recursive: true });
    const file = path.join(proj, `${sid}.jsonl`);
    const typed = (n, parent, text, t) => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: `2026-12-01T09:0${t}:00.000Z`, cwd, sessionId: sid });
    const said = (n, parent, text, t) => JSON.stringify({ type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text }] }, uuid: u(n), parentUuid: u(parent), timestamp: `2026-12-01T09:0${t}:05.000Z`, cwd, sessionId: sid });
    const shown = async (c) => (await c.history()).filter((x) => x.type === 'userMessage').map((x) => x.text);
    /* ONE, then TWO; a rewind to before TWO and FOUR sent after it: FOUR has TWO's parent, so TWO's branch is left. */
    fs.writeFileSync(file, [typed(1, 0, 'ONE', 1), said(2, 1, 'one', 1), typed(3, 2, 'TWO', 2), said(4, 3, 'two', 2)].join('\n') + '\n');
    const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
    const branched = path.join(proj, 'branched.jsonl');
    fs.writeFileSync(branched, [typed(1, 0, 'ONE', 1), said(2, 1, 'one', 1), typed(3, 2, 'TWO', 2), said(4, 3, 'two', 2), typed(5, 2, 'FOUR', 4), said(6, 5, 'four', 4)].join('\n') + '\n');
    const texts = async (opts) => (await H.historyOf(branched, opts)).filter((x) => x.type === 'userMessage').map((x) => x.text);
    eq([await texts(), await texts({ upTo: u(5) }), (await H.userMessagesOf(branched)).map((m) => m.text)], [['ONE', 'FOUR'], ['ONE'], ['ONE', 'FOUR']],
      'a transcript a rewind branched replays the branch it went on with, and upTo ends the replay before that record');
    const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
    eq([L.argsFor({ session: { id: u(99), at: u(2) } }).slice(-3, -1), L.argsFor({ session: { resume: sid, at: u(2) } }).slice(-5, -1)],
      [['--session-id', u(99)], ['--resume', sid, '--resume-session-at', u(2)]],
      'a rewind goes on from the record before the message; a new conversation has no record to go on from');
    const e9 = createEngine({ env, storageDir: tmp('claude-rewind-store'), channels: () => [channel('Fake')] });
    try {
      eq([e9.canForkBefore(), e9.canRewind()], [true, true], 'the engine can copy from before a message and rewind');
      const before = starts().length;
      const copy = await e9.forkBefore(sid, u(3));
      const copied = await shown(copy);
      await withTimeout(copy.send('THREE'), 20000, 'the copy from before TWO');
      const s = starts().slice(before).pop() || { args: [] };
      const at = s.args.indexOf('--resume');
      eq([copy.id !== sid, copied, s.args.slice(at, at + 2), s.args.includes('--fork-session'), s.args.includes('--resume-session-at')], [true, ['ONE'], ['--resume', copy.id], false, false],
        'a copy from before a message shows the history before it and resumes a transcript of its own');
      eq(s.panel, copy.id, "the program is told, for the work plan plugin's hooks, which conversation the chat page shows: the copy's own id");
      const first = await e9.forkBefore(sid, u(1));
      eq([first.id !== sid, await shown(first)], [true, []], 'a copy from before the first message is a new conversation');
      const staged = await e9.rewindStage(sid, u(3));
      eq(staged, { messageId: u(3), tracked: false, files: [], conversationOnly: true }, 'staging a rewind changes no file and lists none: the conversation only goes back');
      await e9.rewindClear(sid);
      const missing = await e9.rewindCommit(sid).then(() => 'committed', (e) => e.code);
      await e9.rewindStage(sid, u(3));
      await e9.rewindCommit(sid);
      const c9 = await e9.session(sid);
      const rewound = await shown(c9);
      const again = createEngine({ env, storageDir: e9 && e9.storageDir, channels: () => [channel('Fake')] });
      const n = starts().length;
      await withTimeout(c9.send('FOUR'), 20000, 'the message after the rewind');
      const r = starts().slice(n).pop() || { args: [] };
      const ra = r.args.indexOf('--resume');
      const kept = await shown(c9);
      await again.dispose();
      const firstRewind = await e9.rewindStage(sid, u(1)).then(() => 'staged', (e) => e.code);
      eq([missing, rewound, r.args.slice(ra, ra + 4), firstRewind], ['badRequest', ['ONE'], ['--resume', sid, '--resume-session-at', u(2)], 'unsupported'],
        'a cleared rewind commits nothing; a committed one ends the history before the message, and the next start goes on from the record before it; before the first message it is refused');
      eq(kept.slice(0, 1), ['ONE'], 'after the message the history follows the transcript');
    } finally {
      await e9.dispose();
    }
  }

  /* Conversations on disk: renaming, copying, deleting and the user's messages */
  {
    const sid = '77777777-7777-4777-8777-777777777777';
    const proj = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
    fs.mkdirSync(path.join(proj, sid, 'subagents'), { recursive: true });
    const file = path.join(proj, `${sid}.jsonl`);
    fs.writeFileSync(file, [
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'First question' }] }, uuid: 'm1', parentUuid: null, timestamp: '2026-12-01T09:00:00.000Z', cwd }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'First answer' }] }, uuid: 'a1', parentUuid: 'm1', timestamp: '2026-12-01T09:00:05.000Z', cwd }),
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Second question' }] }, uuid: 'm2', parentUuid: 'a1', timestamp: '2026-12-01T09:01:00.000Z', cwd }),
    ].join('\n'));
    const e4 = createEngine({ env, storageDir, channels: () => [channel('Fake')] });
    try {
      eq([e4.canRename(), e4.canFork(), (await e4.userMessages(sid)).map((m) => [m.messageId, m.text])], [true, true, [['m1', 'First question'], ['m2', 'Second question']]],
        'canRename() and canFork() are true, and userMessages() lists the typed messages with their ids');
      await e4.renameSession(sid, 'Kept title');
      const row = (await e4.listSessions()).find((r) => r.id === sid);
      eq([fs.readFileSync(file, 'utf8').trim().split('\n').pop(), row && row.title], [JSON.stringify({ type: 'custom-title', customTitle: 'Kept title', sessionId: sid }), 'Kept title'],
        'renaming a conversation no process runs appends a custom-title record, and the list shows the new title');
      const before = starts().length;
      const copy = await e4.forkSession(sid);
      const copied = (await copy.history()).filter((x) => x.type === 'userMessage').map((x) => x.text);
      const end = await withTimeout(copy.send('go on'), 20000, 'the copy');
      const s = starts().slice(before).pop() || { args: [] };
      const at = s.args.indexOf('--resume');
      eq([copy.id !== sid, copied, end.reason, s.args.slice(at, at + 2), s.args.includes('--fork-session')], [true, ['First question', 'Second question'], 'endTurn', ['--resume', copy.id], false],
        'a copy is a new conversation that shows the other\'s history and resumes a transcript of its own');
      const fresh = await e4.createSession(cwd, {});
      await fresh.rename('Before the first message');
      await withTimeout(fresh.send('hi'), 20000, 'the renamed new one');
      await wait(200);
      eq([renames().pop(), fresh.title], [{ pid: fresh.pid(), renamed: 'Before the first message', session: fresh.id }, 'Before the first message'],
        'a title set before the first message reaches the program once it has started');
      await e4.deleteSession(sid);
      eq([fs.existsSync(file), fs.existsSync(path.join(proj, sid)), (await e4.listSessions()).some((r) => r.id === sid)], [false, false, false],
        'deleting a conversation removes its transcript and its subagents\' folder and drops it from the list');
      const running = await e4.createSession(cwd, {});
      await withTimeout(running.send('hi'), 20000, 'the one to delete');
      const runFile = path.join(proj, `${running.id}.jsonl`);
      fs.writeFileSync(runFile, JSON.stringify({ type: 'user', message: { role: 'user', content: 'hi' }, timestamp: '2026-12-01T09:00:00.000Z', cwd }) + '\n');
      await e4.deleteSession(running.id);
      eq([running.running(), fs.existsSync(runFile)], [false, false], 'a conversation the engine runs is stopped before it is deleted');
    } finally {
      await e4.dispose();
    }
  }

  /* A program that fails to start because it is not signed in */
  {
    const e5 = createEngine({ env, storageDir, channels: () => [{ name: 'Signed out', program: process.execPath, args: ['-e', 'process.stderr.write("Not logged in \u00b7 Please run /login\\n"); process.exit(1)', '--'], env: {} }] });
    const d = await e5.createSession(cwd, {});
    const end = await withTimeout(d.send('hi'), 20000, 'the signed-out start');
    eq([end.reason, end.error && end.error.kind, end.error && end.error.message], ['error', 'auth', 'Not logged in · Please run /login'], 'a program that is not signed in ends the turn with an auth error carrying the program\'s message');
    await e5.dispose();
  }

  {
    const other = '44444444-4444-4444-8444-444444444444';
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(config, 'sessions', `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: other, kind: 'interactive', entrypoint: 'claude-vscode' }));
    const e2 = createEngine({ env, storageDir, channels: () => [channel('Fake')] });
    eq(await e2.runningElsewhere(other), 'Claude Code\'s panel in this window', 'for a conversation another process has open, the engine names where it runs: here the panel under the extension host the engine runs in');
    const refusals = [];
    for (const call of [() => e2.renameSession(other, 'x'), () => e2.deleteSession(other), () => e2.forkSession(other)]) {
      refusals.push(await call().then(() => 'done', (err) => err.code));
    }
    eq(refusals, ['elsewhere', 'elsewhere', 'elsewhere'], 'and it is not renamed, deleted or copied here');
    const before = starts().length;
    const d = await e2.session(other, { cwd });
    const seen = [];
    d.on((ev) => seen.push(ev));
    d.send('hi');
    let waits = null;
    for (const end = Date.now() + 10000; !waits && Date.now() < end;) { waits = seen.find((ev) => ev.type === 'sendWait' && ev.reason === 'elsewhere'); if (!waits) await new Promise((r) => setTimeout(r, 50)); }
    eq([waits && waits.where, seen.some((ev) => ev.type === 'userMessage' && ev.held === true && ev.waiting === true && ev.text === 'hi'), starts().length - before], ["Claude Code's panel", true, 0],
      'and a Conversation of it that the engine hands out does not start the program: the message is held under a line that says where the conversation is open');
    await e2.dispose();
  }

  {
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const own = tmp('claude-own-config');
    const id = '55555555-5555-4555-8555-555555555555';
    const pdir = path.join(own, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const at = (n) => `2026-12-02T10:00:0${n}.000Z`;
    fs.writeFileSync(path.join(pdir, `${id}.jsonl`), [
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Kept in its own folder' }] }, uuid: 'u1', timestamp: at(1), cwd, sessionId: id }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Yes.' }] }, uuid: 'a1', timestamp: at(2), cwd, sessionId: id }),
    ].join('\n') + '\n');
    const mine = channel('Own');
    mine.env.CLAUDE_CONFIG_DIR = own;
    const e6 = createEngine({ env, storageDir, channels: () => [channel('Fake'), mine], log: () => {} });
    const row = (await e6.listSessions()).find((r) => r.id === id);
    eq([!!row, row && row.title, row && row.channel, await e6.owns(id)], [true, 'Kept in its own folder', 'Own', true],
      'a conversation in the folder a channel\'s CLAUDE_CONFIG_DIR names is listed with that channel, and the engine owns it');
    const d = await e6.session(id, {});
    const shown = (await d.history()).filter((x) => x.type === 'userMessage').map((x) => x.text);
    eq([d.channel(), shown, (await e6.userMessages(id)).length], ['Own', ['Kept in its own folder'], 1], 'it opens on that channel, with its history');
    eq(await d.setOption('channel', 'Fake').then(() => 'moved', (err) => /another folder/.test(err.message)), true,
      'and it does not move to a channel that keeps its conversations in another folder');
    const before = starts().length;
    const end = await withTimeout(d.send('again'), 20000, 'the conversation in its own folder');
    const s = starts()[before] || { args: [], env: {} };
    eq([end.reason, s.env.FAKE_CHANNEL, s.env.CLAUDE_CONFIG_DIR === own, s.args[s.args.indexOf('--resume') + 1]], ['endTurn', 'Own', true, id],
      'its next message resumes it on that channel');
    const busy = '66666666-6666-4666-8666-666666666666';
    fs.mkdirSync(path.join(own, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(own, 'sessions', `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: busy, kind: 'interactive', entrypoint: 'cli' }));
    eq(await e6.runningElsewhere(busy), 'a terminal', 'a process listed in that folder\'s sessions folder counts as running the conversation elsewhere');
    await e6.dispose();
  }

  {
    /* An old conversation opened and read without a message: its times stay those of its transcript */
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const home = tmp('claude-open-config');
    const id = '77777777-4444-4444-8444-444444444444';
    const pdir = path.join(home, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const file = path.join(pdir, `${id}.jsonl`);
    const at = (n) => Date.parse(`2026-12-04T08:00:0${n}.000Z`);
    const written = [
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'An old question' }] }, uuid: 'o1', timestamp: new Date(at(1)).toISOString(), cwd, sessionId: id }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'An old answer' }] }, uuid: 'o2', timestamp: new Date(at(5)).toISOString(), cwd, sessionId: id }),
      JSON.stringify({ type: 'ai-title', aiTitle: 'Old one', sessionId: id }),
    ].join('\n') + '\n';
    fs.writeFileSync(file, written);
    fs.utimesSync(file, new Date(at(6)), new Date(at(6)));
    const eO = createEngine({ env: { ...env, CLAUDE_CONFIG_DIR: home }, storageDir: tmp('claude-open-store'), channels: () => [channel('Fake')], log: () => {} });
    const times = async () => { const r = (await eO.listSessions()).find((x) => x.id === id); return r ? [r.lastActiveAt, r.lastUserAt, r.lastReplyAt] : null; };
    const before = await times();
    const n = starts().length;
    const d = await eO.session(id, { cwd });
    const shown = (await d.history()).filter((x) => x.type === 'userMessage').map((x) => x.text);
    await wait(200);
    eq([before, await times(), d.lastActiveAt, shown, d.running(), starts().length - n, fs.readFileSync(file, 'utf8') === written, Math.abs(fs.statSync(file).mtimeMs - at(6)) < 2],
      [[at(5), at(1), at(5)], [at(5), at(1), at(5)], at(5), ['An old question'], false, 0, true, true],
      'an old conversation opened and read without a message keeps its times in the list and gives its last message\'s as its lastActiveAt, not the moment it opened; no program starts and its transcript is not touched');
    const sentAt = Date.now();
    const end = await withTimeout(d.send('again'), 20000, 'the message to the old conversation');
    eq([end.reason, d.lastActiveAt >= sentAt], ['endTurn', true], 'once a message goes to it, the conversation\'s last activity is that message\'s or its reply\'s');
    await eO.dispose();
  }

  {
    /* Where other programs have a conversation open, on its list row */
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const { createProcesses, startOf } = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
    const home = tmp('claude-where-config');
    const store = tmp('claude-where-store');
    const pdir = path.join(home, 'projects', S.projectName(cwd));
    const sdir = path.join(home, 'sessions');
    fs.mkdirSync(pdir, { recursive: true });
    fs.mkdirSync(sdir, { recursive: true });
    const W = (n) => `99999999-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
    const ids = { term: W(1), panel: W(2), desk: W(3), bg: W(4), aside: W(5), run: W(6), dead: W(7), reused: W(8), mine: W(9) };
    for (const [name, sid] of Object.entries(ids)) {
      fs.writeFileSync(path.join(pdir, `${sid}.jsonl`), [
        JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: `Open in ${name}` }] }, uuid: `${name}-u`, timestamp: '2026-12-05T10:00:01.000Z', cwd, sessionId: sid }),
        JSON.stringify({ type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Yes.' }] }, uuid: `${name}-a`, timestamp: '2026-12-05T10:00:02.000Z', cwd, sessionId: sid }),
      ].join('\n') + '\n');
    }
    const kids = [];
    const kid = () => { const k = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' }); kids.push(k); return k.pid; };
    const record = (pid, sid, o) => fs.writeFileSync(path.join(sdir, `${pid}.json`), JSON.stringify({ pid, sessionId: sid, cwd, ...(startOf(pid) ? { procStart: startOf(pid) } : {}), ...o }));
    const pids = {};
    for (const name of ['term', 'panel', 'desk', 'bg', 'aside', 'run', 'reused', 'host']) pids[name] = kid();
    try {
      record(pids.term, ids.term, { kind: 'interactive', entrypoint: 'cli', status: 'busy' });
      record(pids.panel, ids.panel, { kind: 'interactive', entrypoint: 'claude-vscode', status: 'idle' });
      record(pids.desk, ids.desk, { kind: 'interactive', entrypoint: 'claude-desktop', status: 'idle' });
      record(pids.bg, ids.bg, { kind: 'bg', entrypoint: 'cli', status: 'busy' });
      record(pids.aside, ids.aside, { kind: 'interactive', entrypoint: 'sdk-cli', status: 'idle' });
      record(pids.run, ids.run, { kind: 'interactive', entrypoint: 'sdk-cli', status: 'busy' });
      record(2 ** 22 + 77, ids.dead, { kind: 'interactive', entrypoint: 'cli' });
      if (process.platform === 'linux') record(pids.reused, ids.reused, { kind: 'interactive', entrypoint: 'cli', procStart: '1' });
      /* The engine of another window (its extension host still running) started the process that has `aside` open. */
      createProcesses({ dir: store, host: pids.host }).started(pids.aside, ids.aside);
      const eW = createEngine({ env: { ...env, CLAUDE_CONFIG_DIR: home }, storageDir: store, channels: () => [channel('Fake')], log: () => {} });
      const mine = await eW.session(ids.mine, { cwd });
      await withTimeout(mine.send('hi'), 20000, 'the conversation open here');
      record(mine.pid(), ids.mine, { kind: 'interactive', entrypoint: 'sdk-cli', status: 'idle' });
      const rows = await eW.listSessions();
      const where = (name) => { const r = rows.find((x) => x.id === ids[name]); return !r ? 'not listed' : (r.elsewhere || []).map((e) => [e.kind, e.label, e.running, e.detail[0]]); };
      const at = (name, kind, label, running) => [[kind, label, running, `pid ${pids[name]}`]];
      eq([where('term'), where('panel'), where('desk'), where('bg'), where('aside'), where('run'), where('dead'), where('mine'), process.platform === 'linux' ? where('reused') : []],
        [at('term', 'terminal', 'a terminal', true), at('panel', 'other', 'Claude Code\'s panel in this window', false), at('desk', 'desktop', 'Claude Desktop', false),
          at('bg', 'exec', 'a claude --bg session', true), at('aside', 'vscode', 'another VS Code window', false), at('run', 'exec', 'a claude -p run', true), [], [], []],
        'a list row says where other programs have the conversation open, from the processes Claude Code records: a terminal, Claude Code\'s panel, Claude Desktop, a claude --bg session, another window of the extension, a claude -p run; not a process that is gone, one that took a dead one\'s pid, or the one this engine runs');
      eq([await eW.runningElsewhere(ids.aside), await eW.runningElsewhere(ids.desk), await eW.runningElsewhere(ids.mine)], ['another VS Code window', 'Claude Desktop', ''],
        'runningElsewhere() names the same places');
      await eW.dispose();
    } finally {
      for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
    }
  }

  {
    /* A conversation started with no message has no transcript, yet after the engine starts again its id is still
       this engine's, and its first message starts it under that id. */
    const store = tmp('claude-unsent-store');
    const first = createEngine({ env, storageDir: store, channels: () => [channel('Fake')], log: () => {} });
    const id = (await first.createSession(cwd, { effort: 'high' })).id;
    await first.dispose();
    const again = createEngine({ env, storageDir: store, channels: () => [channel('Fake')], log: () => {} });
    eq(await again.owns(id), true, 'a conversation started with no message is still the engine\'s after it starts again');
    const d = await again.session(id, {});
    const before = starts().length;
    const end = await withTimeout(d.send('first'), 20000, 'the first message after a restart');
    const s = starts()[before] || { args: [] };
    eq([d.id, end.reason, s.args.includes('--resume'), s.args[s.args.indexOf('--session-id') + 1], s.args[s.args.indexOf('--effort') + 1]], [id, 'endTurn', false, id, 'high'],
      'and its first message starts it under the same id, with the effort it was created with');
    await again.dispose();
  }

  {
    /* One process per conversation across a reload, without stopping it. The window going away (here, the
       conversation let go) closes the process's input: it finishes its turn and exits. A window opening the
       conversation meanwhile does not count that process as open elsewhere and starts its own only after it. */
    const { createProcesses } = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
    const aliveNow = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
    const startOf = (sid) => starts().filter((r) => r.args.includes(sid)).pop();
    const untilTrue = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(50); } return fn(); };

    const e7 = createEngine({ env, storageDir: tmp('claude-letgo-store'), channels: () => [channel('Fake')], log: () => {} });
    const c7 = await e7.createSession(cwd, {});
    const turn7 = c7.send('pause');
    await untilTrue(() => !!startOf(c7.id), 10000);
    const pid7 = (startOf(c7.id) || {}).pid;
    /* Let go once the program has the message: on a slow machine it may still be starting. */
    await untilTrue(() => records().some((r) => r.pid === pid7 && r.received === 'pause'), 10000);
    c7.dispose();
    await wait(300);
    const kept7 = aliveNow(pid7);
    const end7 = await withTimeout(turn7, 10000, 'the turn of a conversation let go');
    eq([!!pid7, kept7, end7.reason, await untilTrue(() => !aliveNow(pid7), 5000)], [true, true, 'endTurn', true],
      'a conversation let go in the middle of a turn is not stopped: its process finishes the turn, then exits');
    await e7.dispose();

    /* A tab lets a conversation go and another opens it again: the same conversation comes back with the engine's
       listeners and Account & usage on it again. */
    {
      const e8 = createEngine({ env, storageDir: tmp('claude-reopen-store'), channels: () => [channel('Fake')], log: () => {} });
      const seen = [];
      const sub8 = e8.onDidChangeSessions((x) => seen.push(x.sessionId || ''));
      const c8 = await e8.createSession(cwd, {});
      await withTimeout(c8.send('hello'), 20000, 'the turn before the tab lets it go');
      c8.dispose();
      const gone = JSON.stringify(e8.accountInfo(c8.id));
      const back = await e8.session(c8.id);
      const n = seen.length;
      await withTimeout(back.send('again'), 20000, 'the turn after a tab opens it again');
      await wait(100);
      eq([back === c8, gone.includes('No conversation running'), seen.slice(n).includes(c8.id), JSON.stringify(e8.accountInfo(c8.id)).includes('Estimated cost')],
        [true, true, true, true], 'a conversation a tab let go and another opened again tells of its turns again and counts in Account & usage again');
      /* Let go and opened again at once, before its program has exited: the next message waits for that exit and
         starts the program anew rather than writing to the one whose input was closed. */
      const before = starts().filter((r) => r.args.includes(c8.id)).length;
      const paused = back.send('pause');
      await untilTrue(() => back.status === 'working', 5000);
      back.dispose();
      const again = await e8.session(c8.id);
      const quick = await withTimeout(again.send('at once'), 20000, 'the turn right after a tab let it go');
      await withTimeout(paused, 20000, 'the turn the tab let go');
      const after = starts().filter((r) => r.args.includes(c8.id));
      eq([quick && quick.reason, after.length - before, (after.pop() || { args: [] }).args.includes('--resume')], ['endTurn', 1, true],
        'a conversation let go in the middle of a turn and opened again at once goes on in a program started anew once the old one has exited');
      sub8.dispose();
      await e8.dispose();
    }

    const store = tmp('claude-reload-store');
    const gone = 2 ** 22 + 4321;
    const left = createEngine({ env, storageDir: store, channels: () => [channel('Fake')], log: () => {}, processes: createProcesses({ dir: store, host: gone }) });
    const c8 = await left.createSession(cwd, {});
    const turn8 = c8.send('pause');
    await untilTrue(() => !!startOf(c8.id), 10000);
    const p8 = startOf(c8.id) || {};
    await untilTrue(() => records().some((r) => r.pid === p8.pid && r.received === 'pause'), 10000);
    c8.stop();
    /* Claude Code records an open conversation in its sessions folder; this process is one an earlier window left. */
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(config, 'sessions', `${p8.pid}.json`), JSON.stringify({ pid: p8.pid, sessionId: c8.id, kind: 'interactive', entrypoint: 'sdk-cli' }));
    const reloaded = createEngine({ env, storageDir: store, channels: () => [channel('Fake')], log: () => {} });
    const where = await reloaded.runningElsewhere(c8.id);
    let gone8 = 0;
    const watch = (async () => { await untilTrue(() => !aliveNow(p8.pid), 15000); gone8 = Date.now(); })();
    const d8 = await reloaded.session(c8.id, {});
    const end8 = await withTimeout(d8.send('again'), 20000, 'the message after a reload');
    await watch;
    const again = starts().filter((r) => r.args.includes(c8.id) && r.pid !== p8.pid).pop();
    const first8 = await withTimeout(turn8, 10000, 'the turn the earlier window left');
    eq([where, first8.reason, end8.reason, !!again, !!again && gone8 > 0 && again.at >= gone8 - 50], ['', 'endTurn', 'endTurn', true, true],
      'after a reload the process an earlier window left is not taken as open elsewhere; it finishes its turn, and the conversation goes on in a new process only after it exits');
    try { fs.unlinkSync(path.join(config, 'sessions', `${p8.pid}.json`)); } catch (_) { /* gone */ }
    await reloaded.dispose();
    await left.dispose();
  }

  {
    /* The program writes a chat page's conversation as it writes a claude -p run: entry point sdk-cli, prompts given to
       the SDK. The list leaves out such sessions, but keeps the ones a message was sent in from here. */
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const store = tmp('claude-list-store');
    const home = tmp('claude-list-config');
    const envL = { ...env, CLAUDE_CONFIG_DIR: home };
    const e9 = createEngine({ env: envL, storageDir: store, channels: () => [channel('Fake')], log: () => {} });
    const mine = await e9.createSession(cwd, {});
    await withTimeout(mine.send('hi'), 20000, 'a conversation of a chat page');
    await e9.dispose();
    const pdir = path.join(home, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const write = (sid, first, prompt, text) => fs.writeFileSync(path.join(pdir, `${sid}.jsonl`), [
      JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: '2026-12-03T10:00:00.000Z', sessionId: sid }),
      JSON.stringify({ parentUuid: null, type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, uuid: `${sid}-u`, timestamp: '2026-12-03T10:00:01.000Z',
        cwd, sessionId: sid, version: '2.1.346', userType: 'external', ...first, ...prompt }),
      JSON.stringify({ parentUuid: `${sid}-u`, type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Done.' }] },
        timestamp: '2026-12-03T10:00:02.000Z', cwd, sessionId: sid, ...first }),
    ].join('\n') + '\n');
    const panel = '88888888-1111-4111-8111-111111111111', worker = '88888888-2222-4222-8222-222222222222';
    const bg = '88888888-3333-4333-8333-333333333333', fromBash = '88888888-4444-4444-8444-444444444444';
    write(mine.id, { entrypoint: 'sdk-cli' }, { turnOrigin: 'sdk' }, 'hi');
    write(panel, { entrypoint: 'claude-vscode' }, { origin: { kind: 'human' } }, 'Typed in the panel');
    write(worker, { entrypoint: 'sdk-cli' }, { turnOrigin: 'sdk' }, 'Run by claude -p');
    write(bg, { entrypoint: 'cli', sessionKind: 'bg' }, { origin: { kind: 'human' } }, 'A claude --bg session');
    write(fromBash, { entrypoint: 'claude-vscode' }, { turnOrigin: 'sdk' }, 'Run by claude -p from a conversation');
    const e10 = createEngine({ env: envL, storageDir: store, channels: () => [channel('Fake')], log: () => {} });
    const ids = (await e10.listSessions()).map((r) => r.id);
    const e11 = createEngine({ env: envL, storageDir: tmp('claude-list-other'), channels: () => [channel('Fake')], log: () => {} });
    const elsewhereIds = (await e11.listSessions()).map((r) => r.id);
    eq([ids.includes(panel), ids.includes(mine.id), ids.includes(worker), ids.includes(bg), ids.includes(fromBash), elsewhereIds.includes(mine.id), elsewhereIds.includes(panel)],
      [true, true, false, false, false, false, true],
      'the list leaves out claude -p runs and claude --bg sessions; a conversation a message was sent in from here is listed, though its transcript reads like a claude -p run');
    await e10.dispose();
    await e11.dispose();
  }

  /* A host that holds the program's pipes in a runner of its own gives the engine its spawn, which then starts every
     program. */
  {
    const used = [];
    const hosted = createEngine({ env, storageDir: tmp('claude-storage-hosted'), channels: () => [channel('Hosted')], log: () => {},
      spawn: (command, args, o) => { used.push(path.basename(String(args[0] || command))); return require('child_process').spawn(command, args, o); } });
    const h = await hosted.createSession(cwd, {});
    const end = await withTimeout(h.send('hi'), 20000, 'the hosted turn');
    eq([end.reason, used], ['endTurn', ['fake-claude.js']], 'the engine starts the program with the spawn its context gives');
    await hosted.dispose();
  }

  {
    /* The list of a folder: the transcripts in it, under its own name and its real path's, all of them
       however many other folders hold, and its background sessions counted apart */
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const { LIST_MAX } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const home = tmp('claude-folders-config');
    const envF = { ...env, CLAUDE_CONFIG_DIR: home };
    const work = fs.realpathSync(tmp('claude-folders-work'));
    const app = path.join(work, 'real', 'app'), sibling = path.join(work, 'real', 'app-old'), elsewhere = path.join(work, 'other');
    for (const d of [path.join(app, 'sub'), sibling, elsewhere]) fs.mkdirSync(d, { recursive: true });
    let linked = app;
    if (process.platform !== 'win32') { fs.symlinkSync(path.join(work, 'real'), path.join(work, 'link')); linked = path.join(work, 'link', 'app'); }
    const T0 = Date.parse('2026-12-04T10:00:00.000Z');
    let n = 0;
    const id = () => `aaaaaaaa-${String(++n).padStart(4, '0')}-4000-8000-000000000000`;
    const write = (folder, text, minute, first = {}) => {
      const sid = id();
      const pdir = path.join(home, 'projects', S.projectName(folder));
      fs.mkdirSync(pdir, { recursive: true });
      const file = path.join(pdir, `${sid}.jsonl`);
      const when = new Date(T0 + minute * 60000).toISOString();
      fs.writeFileSync(file, [
        JSON.stringify({ parentUuid: null, type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, uuid: `${sid}-u`, timestamp: when, cwd: folder, sessionId: sid,
          version: '2.1.346', entrypoint: 'cli', origin: { kind: 'human' }, ...first }),
        JSON.stringify({ parentUuid: `${sid}-u`, type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Done.' }] }, timestamp: when, cwd: folder, sessionId: sid }),
      ].join('\n') + '\n');
      fs.utimesSync(file, new Date(T0 + minute * 60000), new Date(T0 + minute * 60000));
      return sid;
    };
    const appOne = write(app, 'In the app', 0), subOne = write(path.join(app, 'sub'), 'In a folder below', 1), oldOne = write(sibling, 'In a folder beside', 2);
    for (let i = 0; i < LIST_MAX; i++) write(app, `Background ${i}`, 100 + i, { sessionKind: 'bg' });
    const others = [];
    for (let i = 0; i < LIST_MAX + 5; i++) others.push(write(elsewhere, `Elsewhere ${i}`, 1000 + i));
    const e12 = createEngine({ env: envF, storageDir: tmp('claude-folders-store'), channels: () => [channel('Fake')], log: () => {} });
    try {
      const rows = await e12.listSessions({ folders: [linked] });
      const row = (sid) => rows.find((r) => r.id === sid);
      eq([!!row(appOne), row(appOne) && row(appOne).cwd, !!row(subOne), row(subOne) && row(subOne).cwd, !!row(oldOne), rows.length],
        [true, linked, false, null, false, 1 + LIST_MAX],
        'a folder\'s list has its conversations, found under its real path and named in its own form, and not those of a subfolder or of a sibling folder whose name starts the same way');
      eq(rows.filter((r) => r.kind !== 'background').length, 1, 'its background sessions are rows of their own, marked background');
      const both = await e12.listSessions({ folders: [linked, elsewhere] });
      const legacy = (await e12.listSessions()).map((r) => r.id);
      eq([both.some((r) => r.id === appOne), both.filter((r) => others.includes(r.id)).length, legacy.includes(appOne), legacy.length],
        [true, LIST_MAX + 5, false, LIST_MAX],
        'each folder gets all of its rows, with background sessions counted separately, where taking the LIST_MAX most recent across folders would leave its older conversations out');
    } finally {
      await e12.dispose();
    }
  }

  {
    /* A conversation started again: in a folder that exists, with what was chosen for it */
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const store = tmp('claude-choices-store');
    const sid = '99999999-1111-4111-8111-111111111111';
    const began = fs.realpathSync(tmp('claude-began-here'));
    const gone = path.join(began, 'removed-worktree');
    const pdir = path.join(config, 'projects', S.projectName(began));
    fs.mkdirSync(pdir, { recursive: true });
    fs.writeFileSync(path.join(pdir, `${sid}.jsonl`), [
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Started here' }] }, uuid: 'c1', timestamp: '2026-12-05T09:00:00.000Z', cwd: began }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Moved.' }] }, timestamp: '2026-12-05T09:00:05.000Z', cwd: gone }),
    ].join('\n') + '\n');
    const engineOf = () => createEngine({ env, storageDir: store, channels: () => [channel('Fake')], log: () => {} });
    const argsAfter = async (e, text) => {
      const d = await e.session(sid, {});
      const before = starts().length;
      const end = await withTimeout(d.send(text), 20000, text);
      const s = starts()[before] || { args: [], cwd: '' };
      const arg = (k) => (s.args.includes(k) ? s.args[s.args.indexOf(k) + 1] : '');
      return { d, end, cwd: s.cwd, resume: arg('--resume'), model: arg('--model'), effort: arg('--effort'), mode: arg('--permission-mode') };
    };
    const e13 = engineOf();
    const c = await e13.session(sid, {});
    await c.setModel('claude/claude-fake-2');
    await c.setOption('effort', 'high');
    await c.setOption('mode', 'acceptEdits');
    await e13.dispose();
    const e14 = engineOf();
    const r = await argsAfter(e14, 'again');
    eq([c.cwd, r.end.reason, r.cwd, r.resume, r.model, r.effort, r.mode, r.d.getModel()], [began, 'endTurn', began, sid, 'claude-fake-2', 'high', 'acceptEdits', 'claude/claude-fake-2'],
      'a conversation whose last folder is gone starts in the one it began in, and with the model, effort and permission mode last chosen for it');
    await e14.dispose();
    const e15 = engineOf();
    eq(typeof e15.keepSupervisorChoice === 'function' && await e15.keepSupervisorChoice(sid, { model: 'claude/default', effort: 'low' }), true, 'a supervisor\'s choice is kept for a conversation not open here');
    const r2 = await argsAfter(e15, 'and again');
    eq([r2.model, r2.effort, r2.mode], ['default', 'low', 'acceptEdits'],
      'and used when it starts, the program\'s own model as its default alias, so that a model the user settings name since does not replace it');
    await e15.dispose();
  }

  /* The model and effort the first turn names, with programs that say what they apply, do not, or are slow to start. */
  {
    const withEnv = (name, extra) => { const ch = channel(name); return { ...ch, env: { ...ch.env, ...extra } }; };
    const firstTurn = async (ch, text = 'hi') => {
      const e = createEngine({ env, storageDir: tmp(`claude-start-${ch.name}`), channels: () => [ch], log: () => {} });
      const d = await e.createSession(cwd, {});
      const seen = [];
      let t0 = 0;
      d.on((ev) => { if (ev.type === 'turnStart') seen.push({ ...ev, after: Date.now() - t0 }); });
      t0 = Date.now();
      const end = await withTimeout(d.send(text), 20000, `the first turn on ${ch.name}`);
      const effortName = (d.options().find((o) => o.id === 'effort') || { values: [{}] }).values[0].name;
      const model = d.getModel();
      await e.dispose();
      return { end, start: seen[0] || {}, effortName, model };
    };
    const chosen = await firstTurn(withEnv('Settings', { FAKE_SETTINGS_MODEL: 'claude-fake-3' }));
    eq([chosen.start.modelId, chosen.model, chosen.end.reason], ['claude/claude-fake-3', 'claude/claude-fake-3', 'endTurn'],
      'a model the user\'s settings choose, which the default model\'s entry does not know, is the one the first turn names');
    const older = await firstTurn(withEnv('Older', { FAKE_NO_SETTINGS: '1' }));
    eq([older.start.modelId, older.start.effort, older.effortName, older.end.reason], ['claude/claude-fake-1', undefined, 'Auto', 'endTurn'],
      'a program that does not say what it applies: the first turn names the default model and no effort, and the effort is Auto, as Claude Code\'s panel says it with no level set');
    const slow = await firstTurn(withEnv('Slow', { FAKE_SLOW_INIT: String(ANNOUNCE_WAIT_MS + 1500) }));
    eq([slow.start.after >= ANNOUNCE_WAIT_MS - 100 && slow.start.after < ANNOUNCE_WAIT_MS + 1000, slow.start.modelId, slow.end.reason], [true, undefined, 'endTurn'],
      'a program slow to start: the turn begins after a short wait without naming the model, and goes on once the program answers');

    const e = createEngine({ env, storageDir: tmp('claude-no-background'), channels: () => [withEnv('Foreground', { FAKE_NO_BACKGROUND: '1', FAKE_FG_MS: '600' })], log: () => {} });
    const d = await e.createSession(cwd, {});
    const moves = [];
    const texts = [];
    d.on((ev) => { if (ev.type === 'foreground') moves.push(d.runInBackground(ev.toolId)); if (ev.type === 'text') texts.push(ev.delta); });
    const end = await withTimeout(d.send('fg'), 20000, 'the command that cannot move');
    eq([await Promise.all(moves), texts.join(''), end.reason], [['disabled'], 'it finished', 'endTurn'],
      'in a session that runs nothing in the background, moving a command says so, and the command runs to its end');
    await e.dispose();
  }

  {
    const e3 = createEngine({ env, storageDir, channels: () => [{ name: 'Missing', program: path.join(cwd, 'no-such-claude'), args: [], env: {} }] });
    const d = await e3.createSession(cwd, {});
    const ends = [];
    d.on((ev) => { if (ev.type === 'turnEnd') ends.push(ev); });
    const end = await withTimeout(d.send('hi'), 10000, 'the missing program');
    await wait(100);
    eq([end.reason, /could not be started/.test(end.error && end.error.message), ends.length], ['error', true, 1], 'a program that does not start ends the turn once, saying why');
    await e3.dispose();
  }

  {
    const m = contentOf('look', { images: [{ mediaType: 'image/png', data: 'AAA', name: 'shot.png' }], files: [{ path: '/w/a.js' }, { path: '/w/b.js', text: 'x = 1', startLine: 3, endLine: 4 }] });
    eq([m.blocks.map((b) => b.type), m.blocks.find((b) => b.type === 'text').text, m.attachments.map((x) => [x.kind, x.name])],
      [['image', 'text'], 'look\n\n@/w/a.js\n\n/w/b.js:3-4:\n```\nx = 1\n```', [['image', 'shot.png'], ['file', 'a.js'], ['selection', 'b.js']]],
      'images go as image blocks, a file as its path for the program to read, and a selection with its lines');
  }
}

/* link.js reports a process's exit once its output and error output have been read, so what the program said last is
   in hand: an exit that comes before the last of its error output waits for it, and a pipe held open past the exit
   waits only DRAIN_MS. */
async function linkPart({ eq }) {
  const { EventEmitter } = require('events');
  const { PassThrough } = require('stream');
  const { startLink, DRAIN_MS } = require(path.join(__dirname, '..', '..', 'src', 'engines', 'claude', 'link.js'));
  const fake = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 4242; c.kill = () => {};
    return c;
  };
  let child = fake();
  const link = startLink({ command: 'claude', args: [], env: {} }, { spawn: () => child });
  const seen = [];
  link.onErrorOutput((t) => seen.push(`stderr:${t}`));
  link.output.on('data', () => {});
  const exited = new Promise((r) => link.onExit((code) => { seen.push(`exit:${code}`); r(); }));
  child.emit('exit', 1, null);
  child.stderr.end('Not logged in');
  child.stdout.end();
  await exited;
  let late = 0;
  child = fake();
  const held = startLink({ command: 'claude', args: [], env: {} }, { spawn: () => child });
  held.output.on('data', () => {});
  const t0 = Date.now();
  await new Promise((r) => { held.onExit(() => { late = Date.now() - t0; r(); }); child.emit('exit', 0, null); });
  eq([seen, late >= DRAIN_MS - 50 && late < DRAIN_MS + 1000], [['stderr:Not logged in', 'exit:1'], true],
    'an exit is reported after the error output the program wrote before its pipes closed, and at most a moment after the exit when a pipe stays open');
}

module.exports = async (h) => {
  await linkPart(h);
  await launchPart(h);
  await protocolPart(h);
  await mapperPart(h);
  await sessionsPart(h);
  await enginePart(h);
};

module.exports.fakeProgram = fakeProgram;
