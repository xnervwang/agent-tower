#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The one hook command of the plugin in Antigravity: it turns Antigravity's event into the one the shared scripts read,
 * runs the scripts TABLE lists for it with hook_runner, and turns their merged answer into Antigravity's.
 *
 *     <launcher> hooks/run-event.js [<plugin data directory>] < Antigravity's hook input
 *
 * Antigravity runs it from the plugin's folder, with the event on standard input in its own camelCase fields, and reads
 * one JSON object from standard output; an object with a key it does not know for the event is dropped whole. So the
 * answer holds only:
 *
 *   SessionStart, PreInvocation   {"injectSteps": [{"systemMessage": {"systemMessage": TEXT}}]}
 *   PostToolUse                   {"overwriteResult": TOOL OUTPUT + "\n\n" + TEXT}, only when the event carries the
 *                                 tool's output in `result`. Without it no script runs: the output would be replaced
 *                                 by the text alone
 *   Stop                          {"decision": "continue", "reason": TEXT}, for a script's block
 *   anything else                 {}
 *
 * The events, as the shared scripts see them:
 *
 *   SessionStart     SessionStart, source "startup"
 *   PreInvocation    UserPromptSubmit, on the first model call of a turn, with Antigravity's lastUserInput as the
 *                    prompt; the other model calls of the turn run nothing. A turn begins with the first call after a
 *                    Stop that ended the loop, or with the user's words changing
 *   PostToolUse      PostToolUse, with tool_name and tool_input from toolCall; a run_command call's CommandLine is also
 *                    its tool_input's `command`
 *   Stop             Stop, with continuationActive as stop_hook_active
 *
 * Each event carries session_id (the conversation id), cwd, turn_id (an id for the current turn, kept by this script)
 * and in_panel (plan_agent.PANEL_ENV is "1" in the environment: a chat page that draws a reply's images started this
 * agy). A subagent's events (rootConversationId names another conversation) run nothing.
 *
 * Antigravity's transcript has no documented format, so the scripts are given a turn record of the conversation's own
 * as transcript_path: TURNS_DIR/<conversation id>.jsonl in the data directory, with the user's words of each turn and
 * each tool call, in the shapes plan_agent describes, cut to its last KEEP_LINES lines at the start of each turn.
 * Beside it, <conversation id>.turn.json keeps the current turn: { turn, open, said }. Files of both kinds that nothing
 * wrote for SWEEP_DAYS go at a SessionStart. Both are written as run-event.py wrote them, with \r\n line ends on
 * Windows, so that the two read each other's files alike.
 *
 * The data directory is the first argument, else plan_agent.FALLBACK, the folder in Antigravity's home named for the
 * plugin.
 */
const crypto = require('crypto');
const fs = require('fs');
const { json_dumps, json_loads, match, run_cli } = require('./pycompat');
const { truthy, get, or_empty, str, strip, join, isabs, text_out, lines_in } = require('./pyextra');
const hook_runner = require('./hook_runner');
const plan_agent = require('./plan_agent');

const HOST = 'antigravity';
/* The shared scripts' event for each of Antigravity's, and the seconds each script may take. Each event's sum stays
   within its handler's timeout in hooks.json, less MARGIN. tell-skill-search is not among them: agy loads skills by
   their descriptions itself, and the extension writes no skill list for an Antigravity conversation, so a search the
   note offered could find nothing. */
const EVENTS = { SessionStart: 'SessionStart', PreInvocation: 'UserPromptSubmit', PostToolUse: 'PostToolUse', Stop: 'Stop' };
const TABLE = {
  SessionStart: [['tell-time-zone.js', 5], ['tell-reply-images.js', 5]],
  UserPromptSubmit: [['inject-work-plan.js', 10], ['tell-supervisor.js', 10], ['tell-time-zone.js', 5], ['tell-reply-images.js', 5],
    ['tell-message-from.js', 5]],
  PostToolUse: [['remind-work-plan.js', 15]],
  Stop: [['nudge-work-plan.js', 30]],
};
const TIMEOUTS = { SessionStart: 20, PreInvocation: 50, PostToolUse: 20, Stop: 40 };
const MARGIN = 2;
/* Left out while the plugin's config.json says `unloaded`: the note on a message from another conversation has no
   setting of its own, and the token mode's Interface features turns it off. */
const UNLOADED_SKIPS = ['tell-message-from.js'];
const TURNS_DIR = 'antigravity-turns';
const KEEP_LINES = 400;
const SWEEP_DAYS = 30;
/* Tool arguments longer than this are left out of the turn record: the scripts read a call's name and its command. */
const ARG_CHARS = 2000;

const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/* Sets `o[k]` as an own key, even a key such as __proto__ that plain assignment would not make one. */
const put = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });

function now_text() {
  return new Date().toISOString().replace(/\.\d+Z$/, 'Z');
}

/* The data directory from `argv`, the command's words as Python's sys.argv holds them (the script first). */
function data_dir(argv) {
  const given = argv.length > 1 ? argv[1] : '';
  return given && isabs(given) ? given : plan_agent.FALLBACK;
}

/* The conversation id, or "" when there is none of a conversation's shape, or the event is a subagent's. */
function conversation_of(raw) {
  const conv = strip(str(or_empty(get(raw, 'conversationId'))));
  const root = strip(str(or_empty(get(raw, 'rootConversationId'))));
  if (!conv || (root && root !== conv)) return '';
  return match(new RegExp(`^${plan_agent.SESSION_ID}$`), conv) ? conv : '';
}

function read_json(path) {
  let value;
  try {
    value = json_loads(fs.readFileSync(path, 'utf8'));
  } catch (_) {
    return null;
  }
  return isDict(value) ? value : null;
}

function write_atomic(path, text) {
  const tmp = `${path}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text_out(text), 'utf8');
  fs.renameSync(tmp, path);
}

function append(path, row) {
  fs.appendFileSync(path, text_out(`${json_dumps(row, { ensure_ascii: false })}\n`), 'utf8');
}

function trim(path) {
  let lines;
  try {
    lines = lines_in(fs.readFileSync(path, 'utf8'));
  } catch (_) {
    return;
  }
  if (lines.length > KEEP_LINES) write_atomic(path, lines.slice(-KEEP_LINES).join(''));
}

function sweep(folder, keep) {
  const cutoff = Date.now() - SWEEP_DAYS * 86400 * 1000;
  let names;
  try {
    names = fs.readdirSync(folder);
  } catch (_) {
    return;
  }
  for (const name of names) {
    const path = join(folder, name);
    if (name.startsWith(keep)) continue;
    try {
      if (fs.statSync(path).mtimeMs < cutoff) fs.unlinkSync(path);
    } catch (_) { /* gone, or not a file */ }
  }
}

/* The call's arguments without the long ones, and with a run_command call's CommandLine also as `command`. */
function short_args(args) {
  const out = {};
  for (const [key, value] of (isDict(args) ? Object.entries(args) : [])) {
    if (typeof value === 'string' && value.length > ARG_CHARS && [...value].length > ARG_CHARS) continue;
    put(out, key, value);
  }
  if (typeof get(out, 'CommandLine') === 'string' && !own(out, 'command')) put(out, 'command', out.CommandLine);
  return out;
}

function payload_of(raw, event, conv, record, turn) {
  const workspaces = Array.isArray(get(raw, 'workspacePaths')) ? get(raw, 'workspacePaths') : [];
  const cwd = get(raw, 'cwd');
  const first = workspaces.length ? workspaces[0] : '';
  const payload = {
    hook_event_name: event,
    session_id: conv,
    cwd: str(truthy(cwd) ? cwd : truthy(first) ? first : ''),
    transcript_path: record,
    [plan_agent.TURN_FIELD]: turn,
    in_panel: process.env[plan_agent.PANEL_ENV] === '1',
  };
  if (event === 'SessionStart') payload.source = 'startup';
  else if (event === 'UserPromptSubmit') payload.prompt = str(or_empty(get(raw, 'lastUserInput')));
  else if (event === 'PostToolUse') {
    const call = isDict(get(raw, 'toolCall')) ? get(raw, 'toolCall') : {};
    payload.tool_name = str(or_empty(get(call, 'name')));
    payload.tool_input = short_args(get(call, 'args'));
  } else if (event === 'Stop') payload.stop_hook_active = get(raw, 'continuationActive') === true;
  return payload;
}

function scripts_for(event, data) {
  const scripts = own(TABLE, event) ? TABLE[event] : [];
  try {
    const { settings } = require('./plan_path');
    if (truthy(settings(data).unloaded)) return scripts.filter((s) => !UNLOADED_SKIPS.includes(s[0]));
  } catch (_) { /* the whole table */ }
  return scripts;
}

function context_of(merged) {
  const specific = get(merged, 'hookSpecificOutput');
  const text = isDict(specific) ? get(specific, 'additionalContext') : '';
  return typeof text === 'string' ? strip(text) : '';
}

/* Antigravity's answer to the event `raw`, as an object ({} for no opinion); `io` is the streams hook_runner's lines on
   standard error go to. */
function answer(raw, data, { io = null } = {}) {
  const name = get(raw, 'hookEventName');
  const event = typeof name === 'string' && own(EVENTS, name) ? EVENTS[name] : null;
  const conv = conversation_of(raw);
  if (!event || !conv) return {};
  const folder = join(data, TURNS_DIR);
  fs.mkdirSync(folder, { recursive: true });
  const record = join(folder, `${conv}.jsonl`);
  const stateFile = join(folder, `${conv}.turn.json`);
  let state = read_json(stateFile) || {};
  const said = str(or_empty(get(raw, 'lastUserInput')));
  if (name === 'SessionStart') {
    sweep(folder, conv);
  } else if (name === 'PreInvocation') {
    if (truthy(get(state, 'open')) && truthy(get(state, 'turn')) && (!said || said === get(state, 'said'))) return {};
    state = { turn: crypto.randomUUID().replace(/-/g, ''), open: true, said };
    write_atomic(stateFile, json_dumps(state));
    trim(record);
    append(record, { type: 'user_message', timestamp: now_text(), text: said });
  } else if (name === 'PostToolUse') {
    const call = isDict(get(raw, 'toolCall')) ? get(raw, 'toolCall') : {};
    append(record, { type: 'tool_call', timestamp: now_text(), name: str(or_empty(get(call, 'name'))), input: short_args(get(call, 'args')) });
    /* Without the tool's output there is nowhere to put what the scripts say, and a reminder said once a turn would be
       spent on nothing. */
    if (typeof get(raw, 'result') !== 'string') return {};
  }
  const payload = payload_of(raw, event, conv, record, str(or_empty(get(state, 'turn'))));
  const merged = hook_runner.run(Buffer.from(json_dumps(payload), 'utf8'), event, scripts_for(event, data), HOST,
    { args: [data], budget: TIMEOUTS[name] - MARGIN, io });
  if (name === 'Stop') {
    const keep = get(merged, 'decision') === 'block';
    if (truthy(get(state, 'turn')) && get(state, 'open') !== keep) write_atomic(stateFile, json_dumps({ ...state, open: keep }));
    const reason = get(merged, 'reason');
    return keep && typeof reason === 'string' && strip(reason) ? { decision: 'continue', reason } : {};
  }
  const text = context_of(merged);
  if (!text) return {};
  if (name === 'PostToolUse') {
    const result = get(raw, 'result');
    return typeof result === 'string' ? { overwriteResult: `${result}\n\n${text}` } : {};
  }
  return { injectSteps: [{ systemMessage: { systemMessage: text } }] };
}

function main(argv, io) {
  let raw;
  try {
    raw = json_loads(io.stdin());
  } catch (_) {
    raw = null;
  }
  let out = {};
  if (isDict(raw)) {
    try {
      out = answer(raw, data_dir([__filename, ...argv]), { io });
    } catch (e) {
      /* Antigravity drops a hook that fails or prints no JSON; this one says why on standard error and has no
         opinion. */
      io.err(`run-event.js: ${(e && e.name) || 'Error'}: ${(e && e.message) || e}\n`);
      out = {};
    }
  }
  io.out(`${json_dumps(out)}\n`);
  return 0;
}

module.exports = {
  HOST, EVENTS, TABLE, TIMEOUTS, MARGIN, UNLOADED_SKIPS, TURNS_DIR, KEEP_LINES, SWEEP_DAYS, ARG_CHARS,
  now_text, data_dir, conversation_of, read_json, write_atomic, append, trim, sweep, short_args, payload_of, scripts_for,
  context_of, answer, main,
};

if (require.main === module) run_cli(main);
