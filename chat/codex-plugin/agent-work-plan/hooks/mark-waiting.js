#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Leave a mark while Codex asks the user to approve something, for the VS Code windows that cannot see the request.
 *
 * Codex asks its client for an approval over the app-server connection and writes nothing about it to any file, so a VS
 * Code window sees only the requests of its own app-server. A conversation running in another window, or in Codex's own
 * terminal interface, waits for the user unseen. PermissionRequest runs in the Codex process that has the conversation,
 * just before the approval is asked for, so this hook marks the conversation there; the extension reads the marks
 * (src/waiting-marks.js).
 *
 * A mark is waiting/<thread>.<key>.json beside the plans: <thread> is the conversation that asks (a sub-agent's own
 * thread, not the conversation that started it), <key> names the tool and what it runs, and the file holds
 * {"at": ms, "session", "thread", "turn", "tool"}. It is removed by the events that follow an approval: PostToolUse of the
 * same call once the tool has run, Stop, SubagentStop and Interrupt at the end of the thread's turn, and
 * UserPromptSubmit, which starts another turn. A denied call gets no PostToolUse, so its mark goes at the end of the
 * turn, or sooner when the window running the conversation sees the request answered.
 *
 * The hook writes nothing to standard output and always exits 0, which Codex takes as no decision. The Node form of
 * mark-waiting.py: the same marks for the same events (test/py-js/cases/codex-mark-waiting-*.json).
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { json_dumps, match, run_cli } = require('./pycompat');
const { SESSION_NAME, data_dir, read_payload, write_quietly } = require('./plan_path');

const WAITING_DIR = 'waiting';
const CLEARS = Object.freeze(['PostToolUse', 'Stop', 'SubagentStop', 'Interrupt', 'UserPromptSubmit']);

const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const get = (d, key) => (Object.prototype.hasOwnProperty.call(d, key) && d[key] !== undefined ? d[key] : null);
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : Boolean(v && (typeof v !== 'object' || Number(v) !== 0)));
/* str(v or ""), for the values of a hook's input: a float as Python writes it, a list or dict as its repr. */
const text = (v) => {
  if (!truthy(v)) return '';
  if (v === true) return 'True';
  if (Array.isArray(v) || isDict(v)) return repr(v);
  return typeof v === 'object' ? json_dumps(v) : String(v);
};
/* str.strip(): the characters str.isspace() calls space. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
function strip(s) {
  const c = [...s];
  let a = 0;
  let b = c.length;
  while (a < b && SPACE.includes(c[a])) a += 1;
  while (b > a && SPACE.includes(c[b - 1])) b -= 1;
  return c.slice(a, b).join('');
}

function thread_of(payload) {
  for (const field of ['agent_id', 'session_id']) {
    const value = strip(text(get(payload, field)));
    if (match(SESSION_NAME, value)) return value;
  }
  return '';
}

/* The key of one call, the same in PermissionRequest and PostToolUse, which share no call id: the tool and its command,
   or all its arguments except the description, which only the approval carries. */
function key_of(tool, tool_input) {
  let subject;
  if (isDict(tool_input) && typeof get(tool_input, 'command') === 'string') subject = tool_input.command;
  else if (isDict(tool_input)) subject = json_dumps(Object.fromEntries(Object.entries(tool_input).filter(([k]) => k !== 'description')), { sort_keys: true });
  else subject = json_dumps(tool_input, { sort_keys: true });
  /* As .encode("utf-8", "replace"): a lone surrogate is written as ?. */
  const raw = `${tool}\n${subject}`.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '?');
  return crypto.createHash('sha1').update(Buffer.from(raw, 'utf8')).digest('hex').slice(0, 16);
}

function marks_of(directory, thread) {
  const dir = path.join(directory, WAITING_DIR);
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return []; }
  return names.filter((n) => n.startsWith(`${thread}.`) && n.endsWith('.json') && n.length >= thread.length + 6).map((n) => path.join(dir, n));
}

function remove(file) {
  try { fs.unlinkSync(file); } catch (_) { /* gone */ }
}

function mark(directory, payload, thread, now) {
  fs.mkdirSync(path.join(directory, WAITING_DIR), { recursive: true });
  const key = key_of(text(get(payload, 'tool_name')), get(payload, 'tool_input'));
  write_quietly(path.join(directory, WAITING_DIR, `${thread}.${key}.json`), `${json_dumps({
    at: Math.trunc(now * 1000), session: text(get(payload, 'session_id')), thread,
    turn: text(get(payload, 'turn_id')), tool: text(get(payload, 'tool_name')) })}\n`);
}

function clear(directory, payload, thread) {
  const event = get(payload, 'hook_event_name');
  if (event === 'PostToolUse') {
    const key = key_of(text(get(payload, 'tool_name')), get(payload, 'tool_input'));
    remove(path.join(directory, WAITING_DIR, `${thread}.${key}.json`));
    return;
  }
  const turn = text(get(payload, 'turn_id'));
  for (const file of marks_of(directory, thread)) {
    /* A message the user sends into the running turn does not answer the approval that turn is waiting on. */
    if (event === 'UserPromptSubmit' && turn) {
      try {
        const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!isDict(kept)) throw new Error('not an object');
        if (get(kept, 'turn') === turn) continue;
      } catch (_) { /* removed below */ }
    }
    remove(file);
  }
}

function handle(payload, directory, now = null) {
  if (!isDict(payload)) return;
  const thread = thread_of(payload);
  if (!thread) return;
  const event = get(payload, 'hook_event_name');
  if (event === 'PermissionRequest') mark(directory, payload, thread, now === null ? Date.now() / 1000 : now);
  else if (CLEARS.includes(event)) clear(directory, payload, thread);
}

function main(argv, io) {
  try { handle(read_payload(io), data_dir()); } catch (_) { /* no decision */ }
  return 0;
}

/* repr() of lists, dicts, str and numbers, as Python writes them (for what a failed check got and wanted, and str() of a
   list or dict a hook's input holds). */
function repr(v) {
  if (typeof v === 'string') return `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  if (Array.isArray(v)) return `[${v.map(repr).join(', ')}]`;
  if (isDict(v)) return `{${Object.keys(v).map((k) => `${repr(k)}: ${repr(v[k])}`).join(', ')}}`;
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  return String(v);
}

function selftest(io) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp'));
  let bad = 0;
  const check = (what, got, want) => {
    const same = JSON.stringify(got) === JSON.stringify(want);
    if (!same) bad += 1;
    io.out(`${(same ? 'PASS' : 'FAIL').padEnd(4)} ${what}${same ? '' : `: got ${repr(got)}, want ${repr(want)}`}\n`);
  };
  const mainId = '01a2fa4e-0000-7000-8000-000000000003';
  const subId = '01a2fa4e-0000-7000-8000-000000000004';
  const listed = () => { try { return fs.readdirSync(path.join(root, WAITING_DIR)).filter((n) => n.endsWith('.json')).sort(); } catch (_) { return []; } };
  const ask = { hook_event_name: 'PermissionRequest', session_id: mainId, turn_id: 't1', tool_name: 'Bash',
    tool_input: { command: 'make test', description: 'Run the tests outside the sandbox' } };
  try {
    handle(ask, root, 1000.0);
    check('PermissionRequest leaves one mark, named by the thread', listed().map((n) => n.split('.')[0]), [mainId]);
    check('the mark says when, which turn and which tool', JSON.parse(fs.readFileSync(path.join(root, WAITING_DIR, listed()[0]), 'utf8')),
      { at: 1000000, session: mainId, thread: mainId, turn: 't1', tool: 'Bash' });
    handle({ ...ask, hook_event_name: 'PostToolUse', tool_input: { command: 'make lint' } }, root);
    check('PostToolUse of another call leaves it', listed().length, 1);
    handle({ ...ask, hook_event_name: 'PostToolUse', tool_input: { command: 'make test' }, tool_use_id: 'c1' }, root);
    check('PostToolUse of the same command, without the description, takes it away', listed(), []);
    handle({ ...ask, agent_id: subId, agent_type: 'worker' }, root);
    handle(ask, root);
    check('a sub-agent\'s request is marked under the sub-agent\'s own thread', listed().map((n) => n.split('.')[0]).sort(), [mainId, subId]);
    handle({ hook_event_name: 'Stop', session_id: mainId, turn_id: 't1' }, root);
    check('Stop takes away the marks of its own thread only', listed().map((n) => n.split('.')[0]), [subId]);
    handle({ hook_event_name: 'SubagentStop', session_id: mainId, agent_id: subId, turn_id: 't9' }, root);
    check('SubagentStop takes away the sub-agent\'s', listed(), []);
    handle(ask, root);
    handle({ hook_event_name: 'UserPromptSubmit', session_id: mainId, turn_id: 't1', prompt: 'also' }, root);
    check('a message sent into the same turn leaves the mark', listed().length, 1);
    handle({ hook_event_name: 'UserPromptSubmit', session_id: mainId, turn_id: 't2', prompt: 'next' }, root);
    check('the next turn\'s first message takes it away', listed(), []);
    handle(ask, root);
    handle({ hook_event_name: 'Interrupt', session_id: mainId, turn_id: 't1' }, root);
    check('Interrupt takes it away', listed(), []);
    handle({ ...ask, session_id: '../../etc' }, root);
    handle({ ...ask, tool_input: '*** Begin Patch' }, root);
    check('a session id that is not one is ignored; a tool input that is not an object is keyed as it is',
      listed().map((n) => n.split('.')[0]), [mainId]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  io.out(`${bad ? `${bad} checks FAILED` : 'all checks pass'}\n`);
  return bad ? 1 : 0;
}

module.exports = { WAITING_DIR, CLEARS, thread_of, key_of, marks_of, remove, mark, clear, handle, main, selftest };

if (require.main === module) run_cli((argv, io) => (argv.includes('--selftest') ? selftest(io) : main(argv, io)));
