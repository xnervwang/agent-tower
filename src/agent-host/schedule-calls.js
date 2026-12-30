// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation made a request about the scheduled tasks, judged from its own events as chat/src/host/
 * supervise.js judges a supervisor's (schedule-requests.js asks; checks.js createScheduleChecks() feeds it the events of
 * the conversations the host has open). A conversation asks in its agent's way:
 *
 *   OpenCode     the plugin's schedule_create, schedule_list, schedule_update and schedule_delete tools
 *   Codex        the same tools, from the work plan's MCP server (named work_plan, so a call is work_plan_<tool>)
 *   Claude Code  schedule-task.py <create|list|update|delete> from its Bash or PowerShell tool, or schedule-task.js
 *                through Agent Tower's Node launcher (chat/src/host/shell-calls.js scriptAt()), the tool's parameters
 *                as one JSON object in a here-document on the script's line, or in PowerShell in a here-string or a
 *                string piped straight into the script (none for list); the command is read the way that tool's shell
 *                reads it (shell-calls.js shellDialect())
 *
 * Which of the two an agent's conversations use is the registry's planCalls (src/engines/registry.js). Antigravity's
 * are commands, but its plugin has no scheduled-task tool or script, so none of its conversations asks here.
 *
 * A request is confirmed only by a call of its op in that conversation's own events, made the way `via` says ('tool'
 * or 'command', which must be its agent's way), whose parameters are those of the request (`call`) as JSON is compared:
 * keys in any order, a null the same as no key. The time this host saw the call stands for when it was made, and must
 * lie between CALL_BEFORE_MS before the request was written and CALL_AFTER_MS after; a call that waited at its
 * permission prompt counts from the moment it was allowed (chat/src/host/approved-calls.js). A subagent's calls come
 * inside `subagent` events and are not read. Each call confirms one request. A conversation the host has seen no event
 * of has no calls, so its requests are refused at once.
 *
 * No editor API here.
 */
const { scriptRuns, shellCommand, shellDialect, asksByCommand } = require('../../chat/src/host/shell-calls');
const approvedCalls = require('../../chat/src/host/approved-calls');
const { planToolPrefixOf } = require('../engines/registry');

const OPS = Object.freeze(['create', 'list', 'update', 'delete']);
/* The tool's name as the conversation reports the call; OpenCode may put a prefix before a plugin's tool. An agent
   whose reports name the call after the MCP server it comes from (src/engines/registry.js planToolPrefix, Codex's
   <server>_<tool>) has to name it exactly so. */
const TOOL = /(?:^|[_.:/-])schedule_(create|list|update|delete)$/;
/* The script as scriptRuns() names it: schedule-task.py run by Python, schedule-task.js by the launcher. */
const SCRIPT = 'schedule-task';
const CALL_BEFORE_MS = 5 * 60 * 1000;
const CALL_AFTER_MS = 8000;
/* How long madeRequest() waits for the call. */
const CONFIRM_MS = 8000;
const POLL_MS = 200;
const KEPT = 16;

/* `v` as JSON with every object's keys sorted and its null and undefined values left out. */
function canon(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canon(x))).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter((k) => v[k] !== null && v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v === undefined ? null : v);
}

/* Each run of schedule-task.py or schedule-task.js in `command`, read in `dialect` (shell-calls.js scriptRuns()), as
   { op, call }: `call` the JSON object of its here-document, or in PowerShell of the here-string or string piped into
   it, {} for a list without one; a run whose input is not a JSON object, or comes from anything else, is left out,
   since what the script read cannot be told from the command. */
function commandCalls(command, dialect = 'posix') {
  const out = [];
  for (const r of scriptRuns(command, SCRIPT, dialect)) {
    const op = r.args[0];
    if (!OPS.includes(op) || r.args.length > 2) continue;
    if (r.stdin === undefined) continue;
    if (r.stdin === null) { if (op === 'list') out.push({ op, call: {} }); continue; }
    let call = null;
    try { call = JSON.parse(r.stdin.trim() || (op === 'list' ? '{}' : 'null')); } catch (_) { call = null; }
    if (call && typeof call === 'object' && !Array.isArray(call)) out.push({ op, call });
  }
  return out;
}

/*
 * deps (all optional): now(), confirmMs, pollMs, log(line), and platform, process.platform's value for the machine the
 * conversations run on (that one by default).
 */
function createScheduleCalls(deps = {}) {
  const now = deps.now || Date.now;
  const platform = deps.platform || process.platform;
  const confirmMs = deps.confirmMs == null ? CONFIRM_MS : deps.confirmMs;
  const pollMs = deps.pollMs || POLL_MS;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  /* id -> [{ op, call: canon of the parameters, via, toolId, at, waiting? }], oldest first */
  const calls = new Map();
  /* id -> the engine its events came from */
  const engines = new Map();
  let gone = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function saw(id, call) {
    const list = (calls.get(id) || []).filter((c) => c.waiting || now() - c.at < CALL_BEFORE_MS + CALL_AFTER_MS);
    list.push({ ...call, at: now() });
    calls.set(id, list.slice(-KEPT));
  }

  /* Watches `conversation` of agent `engine` for its calls until the returned function is called. */
  function track(id, engine, conversation) {
    engines.set(id, String(engine || ''));
    const approvals = approvedCalls.follow({ now, get: () => calls.get(id) || [], set: (list) => calls.set(id, list) });
    const take = (ev) => {
      if (!ev || typeof ev !== 'object' || approvals(ev) || ev.type !== 'toolCall') return;
      const name = String(ev.name || '');
      const input = ev.input && typeof ev.input === 'object' && !Array.isArray(ev.input) ? ev.input : {};
      const toolId = String(ev.id || '');
      if (asksByCommand(engine)) {
        const command = shellCommand(engine, name, input);
        if (command === null) return;
        for (const c of commandCalls(command, shellDialect(engine, name, platform))) saw(id, { op: c.op, call: canon(c.call), via: 'command', toolId });
        return;
      }
      const m = TOOL.exec(name);
      const prefix = planToolPrefixOf(engine);
      if (!m || (prefix && name !== `${prefix}schedule_${m[1]}`)) return;
      saw(id, { op: m[1], call: canon(input), via: 'tool', toolId });
    };
    let off = null;
    try { off = conversation && typeof conversation.on === 'function' ? conversation.on(take) : null; } catch (_) { /* nothing to follow */ }
    return () => { try { if (typeof off === 'function') off(); else if (off && off.dispose) off.dispose(); } catch (_) { /* gone */ } };
  }

  /* Resolves to true once conversation `id`, of agent `engine`, is seen to have made a call of `op` with parameters
     `call`, around `details.at` and the way `details.via` says; to false otherwise, at the latest after confirmMs. */
  async function madeRequest(id, engine, op, call, details = {}) {
    if (typeof id !== 'string' || !OPS.includes(op) || !call || typeof call !== 'object' || Array.isArray(call)) return false;
    if (!engines.has(id)) { log(`scheduled-task ${op} request from ${id}: the host has seen nothing of this conversation`); return false; }
    if (engines.get(id) !== engine) { log(`scheduled-task ${op} request from ${id}: it names ${engine}, but the conversation is ${engines.get(id)}'s`); return false; }
    const via = details.via, at = Number(details.at);
    const want = asksByCommand(engine) ? 'command' : 'tool';
    if (via !== want) { log(`scheduled-task ${op} request from ${id}: via ${JSON.stringify(via)}, but this conversation asks with a ${want}`); return false; }
    if (!Number.isFinite(at) || at <= 0) { log(`scheduled-task ${op} request from ${id}: no time`); return false; }
    const text = canon(call);
    for (let waited = 0; !gone; waited += pollMs) {
      const list = calls.get(id) || [];
      const i = list.findIndex((c) => c.op === op && c.via === via && c.call === text && c.at >= at - CALL_BEFORE_MS && c.at <= at + CALL_AFTER_MS);
      if (i >= 0) { list.splice(i, 1); return true; }
      if (waited >= confirmMs) break;
      await sleep(pollMs);
    }
    log(`scheduled-task ${op} request from ${id}: no ${via === 'command' ? `${SCRIPT} command` : `schedule_${op} call`} with those parameters was seen in it`);
    return false;
  }

  return {
    track,
    madeRequest,
    /* Call when the conversations the host has open change. */
    forget(ids) {
      const keep = new Set(ids);
      for (const id of [...calls.keys()]) if (!keep.has(id)) calls.delete(id);
      for (const id of [...engines.keys()]) if (!keep.has(id)) engines.delete(id);
    },
    dispose() { gone = true; calls.clear(); engines.clear(); },
  };
}

module.exports = { createScheduleCalls, commandCalls, canon, OPS, TOOL, SCRIPT, CALL_BEFORE_MS, CALL_AFTER_MS, CONFIRM_MS };
