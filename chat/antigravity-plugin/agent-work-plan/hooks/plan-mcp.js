#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan's row command as an MCP server for Antigravity, so a change of row is a tool call rather than a shell
 * command.
 *
 * Antigravity starts it from the plugin's mcp_config.json and names it to the model as agent-work-plan_work_plan. It
 * speaks MCP over standard input and output, one JSON-RPC message per line, and offers two tools that take the same
 * arguments as the row command, and two more that write the conversation's brief as its summary and status commands
 * do. Every call is handed to plan-row's run(), so the rules for what a row or the brief may say live in one place.
 *
 * Antigravity does not tell a server which conversation calls it, so each tool takes the plan file's path, which the
 * work plan block at the start of each turn gives. A path must be a plan file, named by a conversation id, in the data
 * directory of the Antigravity folder this copy is installed in (plan_agent.FALLBACK): the tools write only there.
 *
 * Antigravity loads a server's tools on demand, through its call_mcp_tool tool; each tool here asks, in its _meta, to be
 * listed with the model's other tools from the start, as the injected block names them.
 *
 * A client waits for the answer to each message before it sends the next, so main() reads its input a line at a time
 * (io.lines()) and writes each answer as soon as it has it, which pycompat.run_cli, reading the whole input first and
 * writing at the end, cannot do: serve() below is this script's entry instead.
 */
const fs = require('fs');
const nodePath = require('path');
const { json_dumps, json_loads, match, sleep, SystemExit } = require('./pycompat');
const { truthy, get, str, repr, strip, abspath, expanduser, realpath } = require('./pyextra');
const { BRIEF_WIDTH, PLAN_NAME, STATES, STATUS_PARTS, WAITING_ON, WAITING_ON_NONE } = require('./plan_path');
const plan_agent = require('./plan_agent');

function load_row_command() {
  return require(nodePath.join(__dirname, 'plan-row.js'));
}

const ROW = load_row_command();
const PROTOCOL = '2025-06-18';
const PLAN_DIR = realpath(plan_agent.FALLBACK);
const PLAN = { type: 'string', description: 'The plan file\'s absolute path, as the work plan block gives it at the start '
  + `of the turn. Before the conversation has a plan, it is ${PLAN_DIR}/$ANTIGRAVITY_CONVERSATION_ID.json.` };
const COMMON = {
  note: { type: 'string', description: 'Replace the row\'s note; an empty string removes it.' },
  /* No empty value in the enum: Gemini refuses the whole request for one. */
  waiting_on: { type: 'string', enum: [...WAITING_ON, WAITING_ON_NONE],
    description: `Who a waiting row waits on; ${WAITING_ON_NONE} removes it, and its question with it.` },
  question: { type: 'string', description: 'With waiting_on user: the one question the user has to answer.' },
  awaits: { type: 'string', description: 'On a waiting row, the conversation or row it waits for. For a '
    + 'conversation (waiting_on session), give its key: a Claude Code session id, codex:<thread id>, '
    + 'opencode:<session id> or antigravity:<conversation id>. For a row of this plan (waiting_on other), give '
    + 'its number, such as 4 or 2.1. An empty string removes it.' },
  awaits_title: { type: 'string', description: 'With awaits set to a conversation\'s key: that conversation\'s '
    + 'title, needed when no window lists it.' },
};
/* Each call changes or adds a row in this plugin's own plan file and nothing else, no tool deletes a row, and nothing
   leaves the machine. */
const ANNOTATIONS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const LISTED = { 'antigravity/alwaysLoad': true };
const STATUS_SAYS = ['What you are doing', 'The latest progress', 'Who it waits on, or the next step'];
const TOOLS = [
  { name: 'set_row', description: 'Put a row of this conversation\'s work plan in a state, or change its note, '
    + 'description, or who it waits on. The time is read from the clock.',
  annotations: { ...ANNOTATIONS, title: 'Change a work plan row' }, _meta: LISTED,
  inputSchema: { type: 'object', required: ['plan', 'row'], additionalProperties: false, properties: {
    plan: PLAN,
    row: { type: 'string', description: 'The number in front of the row, such as 3 or 2.1.' },
    state: { type: 'string', enum: [...STATES], description: 'Leave it out to keep the row\'s state.' },
    detail: { type: 'string', description: 'Replace the row\'s description; an empty string removes it.' },
    ...COMMON } } },
  { name: 'add_row', description: 'Add a row to this conversation\'s work plan, at the end or under another row. '
    + 'Creates the plan file when the conversation has none.',
  annotations: { ...ANNOTATIONS, title: 'Add a work plan row' }, _meta: LISTED,
  inputSchema: { type: 'object', required: ['plan', 'state', 'title'], additionalProperties: false, properties: {
    plan: PLAN,
    state: { type: 'string', enum: [...STATES] },
    title: { type: 'string' },
    under: { type: 'string', description: 'The row to add it under, such as 2.' },
    ...COMMON } } },
  { name: 'set_summary', description: 'Write this conversation\'s summary, which Agent Tower shows when its row is '
    + 'clicked: what the conversation is for, the stage it has reached, and the decisions made that later work must not '
    + 'forget. Write it for someone coming back to it, in the conversation\'s language, with no names coined in it. At '
    + `most ${BRIEF_WIDTH.summary} wide, a CJK character counting 2 and any other 1; a longer one is refused. The time is read from the clock.`,
  annotations: { ...ANNOTATIONS, title: 'Write the conversation\'s summary', idempotentHint: true }, _meta: LISTED,
  inputSchema: { type: 'object', required: ['plan', 'text'], additionalProperties: false, properties: {
    plan: PLAN, text: { type: 'string', description: 'The summary.' } } } },
  { name: 'set_status', description: 'Write where this conversation stands now, in three parts, for someone who '
    + 'stepped away and has to pick up at once: what you are doing, the latest progress, and who it waits on or the next '
    + 'step. In the conversation\'s language; write none in a part with nothing to say. Widths count a CJK character as '
    + '2 and any other as 1, and a part past its limit is refused. The time is read from the clock.',
  annotations: { ...ANNOTATIONS, title: 'Write where the conversation stands', idempotentHint: true }, _meta: LISTED,
  inputSchema: { type: 'object', required: ['plan', ...STATUS_PARTS], additionalProperties: false,
    properties: { plan: PLAN, ...Object.fromEntries(STATUS_PARTS.slice(0, STATUS_SAYS.length).map((part, i) => [part,
      { type: 'string', description: `${STATUS_SAYS[i]}, at most ${BRIEF_WIDTH[part]} wide.` }])) } } },
];

class Refused extends Error {
  constructor(message) { super(message); this.name = 'Refused'; }
}
/* A method this server does not have, as Python's KeyError(method) said it. */
class KeyError extends Error {
  constructor(key) { super(repr(key)); this.name = 'KeyError'; }
}

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/* Python's type name of a value read from JSON, for the error dict.get() on another kind gives. */
const typeName = (v) => (typeof v === 'string' ? 'str' : typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? (Number.isInteger(v) ? 'int' : 'float')
  : Array.isArray(v) ? 'list' : 'NoneType');
/* `(v or {}).get(key)` as Python reads it: v.get(key) on an object, {}.get() for a false value, and the AttributeError
   Python raises for a true value of another kind. */
function getOf(v, key) {
  if (!truthy(v)) return null;
  if (!isDict(v)) { const e = new Error(`'${typeName(v)}' object has no attribute 'get'`); e.name = 'AttributeError'; throw e; }
  return get(v, key);
}

function plan_path(value) {
  /* Resolved, so neither a symbolic link nor a look-alike directory elsewhere passes for the plan directory. */
  const path = realpath(abspath(expanduser(str(truthy(value) ? value : ''))));
  if (!match(PLAN_NAME, nodePath.basename(path)) || nodePath.dirname(path) !== PLAN_DIR) {
    throw new Refused(`${path} is not a work plan file: a plan is <conversation id>.json in ${PLAN_DIR}.`);
  }
  return path;
}

/* ROW.run(ns), with its refusal said as this server's. */
function runRow(ns) {
  try {
    return ROW.run(ns);
  } catch (e) {
    if (ROW.Refused && e instanceof ROW.Refused) throw new Refused(e.message);
    throw e;
  }
}

function call(name, args) {
  if (!isDict(args)) throw new Refused('The arguments are not an object.');
  if (name === 'set_summary' || name === 'set_status') {
    const ns = { plan: plan_path(get(args, 'plan')), action: name.slice(4), text: get(args, 'text') };
    for (const part of STATUS_PARTS) ns[part] = get(args, part);
    return runRow(ns);
  }
  if (name !== 'set_row' && name !== 'add_row') throw new Refused(`There is no tool named ${repr(name)}.`);
  const who = get(args, 'waiting_on');
  const ns = { plan: plan_path(get(args, 'plan')), note: get(args, 'note'), waiting_on: who === WAITING_ON_NONE ? '' : who,
    question: get(args, 'question'), awaits: get(args, 'awaits'), awaits_title: get(args, 'awaits_title') };
  if (name === 'set_row') {
    Object.assign(ns, { action: 'set', row: str(truthy(get(args, 'row')) ? get(args, 'row') : ''), state: get(args, 'state'), detail: get(args, 'detail') });
    if (ns.state !== null && !STATES.includes(ns.state)) throw new Refused(`state is one of ${STATES.join(', ')}, not ${repr(ns.state)}.`);
  } else {
    Object.assign(ns, { action: 'add', state: get(args, 'state'), title: str(truthy(get(args, 'title')) ? get(args, 'title') : ''), under: get(args, 'under') });
    ns.detail = null;
    if (!STATES.includes(ns.state)) throw new Refused(`state is one of ${STATES.join(', ')}, not ${repr(ns.state)}.`);
    if (ns.under !== null) ns.under = str(ns.under);
  }
  return runRow(ns);
}

function respond(msg) {
  const method = get(msg, 'method');
  if (method === 'initialize') {
    const asked = getOf(get(msg, 'params'), 'protocolVersion');
    return { protocolVersion: truthy(asked) ? asked : PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: { name: 'work_plan', version: '1.0.0' },
      instructions: 'Changes rows of this conversation\'s work plan and writes its brief; the plan file\'s '
        + 'path is in the work plan block at the start of each turn.' };
  }
  if (method === 'tools/list') return { tools: TOOLS };
  if (method === 'tools/call') {
    const params = truthy(get(msg, 'params')) ? get(msg, 'params') : {};
    let text;
    let error;
    try {
      const given = getOf(params, 'arguments');
      text = call(getOf(params, 'name'), truthy(given) ? given : {});
      error = false;
    } catch (e) {
      /* A bug here must not take the server down with it. */
      if (e instanceof Refused) text = e.message;
      else text = `The work plan tool failed: ${(e && e.message) || e}`;
      error = true;
    }
    return { content: [{ type: 'text', text }], isError: error };
  }
  if (method === 'ping') return {};
  throw new KeyError(method);
}

function answer(msg, io) {
  const reply = { jsonrpc: '2.0', id: msg.id };
  try {
    reply.result = respond(msg);
  } catch (e) {
    if (!(e instanceof KeyError)) throw e;
    reply.error = { code: -32601, message: `Method not found: ${str(get(msg, 'method'))}` };
  }
  io.out(`${json_dumps(reply, { ensure_ascii: false })}\n`);
}

/* The lines of the whole of `text`, for a caller that gives its input at once (io.stdin()). */
const linesOfText = (text) => String(text).split('\n');

function main(argv, io) {
  for (const raw of (io.lines ? io.lines() : linesOfText(io.stdin()))) {
    const line = strip(raw);
    if (!line) continue;
    let msg;
    try {
      msg = json_loads(line);
    } catch (_) {
      continue;
    }
    if (isDict(msg) && Object.prototype.hasOwnProperty.call(msg, 'id')) answer(msg, io);
  }
  return 0;
}

/* The lines of file descriptor `fd` as they come, each read as UTF-8 with what is not UTF-8 replaced, as Python reads
   sys.stdin.buffer a line at a time. A descriptor that is not ready yet (EAGAIN) is waited on. */
function* fdLines(fd) {
  const chunk = Buffer.alloc(65536);
  let held = Buffer.alloc(0);
  for (;;) {
    let n;
    try {
      n = fs.readSync(fd, chunk, 0, chunk.length, null);
    } catch (e) {
      if (e && e.code === 'EAGAIN') { sleep(0.01); continue; }
      if (e && e.code === 'EOF') break;
      throw e;
    }
    if (n === 0) break;
    held = Buffer.concat([held, chunk.subarray(0, n)]);
    let at;
    while ((at = held.indexOf(0x0a)) >= 0) {
      yield held.subarray(0, at + 1).toString('utf8');
      held = held.subarray(at + 1);
    }
  }
  if (held.length) yield held.toString('utf8');
}

/* Writes all of `text` to file descriptor `fd` now, waiting while a pipe that is full refuses it. */
function writeNow(fd, text) {
  let data = Buffer.from(String(text), 'utf8');
  while (data.length) {
    try {
      data = data.subarray(fs.writeSync(fd, data));
    } catch (e) {
      if (!e || e.code !== 'EAGAIN') throw e;
      sleep(0.01);
    }
  }
}

/* Runs main() as this process, as pycompat.run_cli does, with its input read a line at a time and each answer written
   at once. */
function serve({ argv = process.argv.slice(2) } = {}) {
  const io = { argv, env: process.env, lines: () => fdLines(0), stdin: () => fs.readFileSync(0, 'utf8'),
    out: (t) => writeNow(1, t), err: (t) => writeNow(2, t) };
  let code = 0;
  try {
    const got = main(argv, io);
    code = typeof got === 'number' ? got : 0;
  } catch (e) {
    if (e instanceof SystemExit && typeof e.code === 'number') code = e.code;
    else { writeNow(2, `${(e && e.stack) || e}\n`); code = 1; }
  }
  process.exitCode = code;
  return code;
}

module.exports = {
  ROW, PROTOCOL, PLAN_DIR, PLAN, COMMON, ANNOTATIONS, LISTED, TOOLS, Refused, load_row_command, plan_path, call, respond,
  answer, main, serve,
};

if (require.main === module) serve();
