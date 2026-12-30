// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's requests (Agent Tower docs/protocol.md, "Supervisors in any agent"), on this extension's side of making
 * them. A conversation the user picked as a supervisor makes them in its agent's way:
 *
 *   OpenCode     the plugin's supervise_relay, supervise_manage, supervise_take_lead, supervise_hand_over,
 *                supervise_model, supervise_open, supervise_resume, supervise_close, supervise_archive,
 *                supervise_transfer and supervise_draft tools, which have the shared supervising.js write the request
 *                (`via` 'tool')
 *   Codex        the same tools, from the work plan's MCP server (named work_plan, so a call is work_plan_<tool>)
 *   Claude Code  steward-relay.js from its Bash or PowerShell tool, which writes the same requests, through
 *                supervising.js or itself (`via` 'command'; src/host/shell-calls.js reads the command back)
 *   Antigravity  the same command, run from agy's run_command (shell-calls.js shellCommand()), in PowerShell on
 *                Windows (shellDialect())
 *
 * The window that carries a request out asks this source, through Agent Tower's confirmRequest() and madeRequest(),
 * whether the conversation made it, so that no other process on the machine can act in its name.
 *
 * This watches each conversation open here (a window's chat pages, or the conversation host through Agent Tower's
 * src/agent-host/checks.js) for those calls, as src/host/messages.js watches the messages'.
 * A request is confirmed only by a call of its kind in that conversation's own events, made the way `via` says, whose
 * parameters, with defaults filled in, equal `text` and the other fields of `details` string for string. Besides `at`
 * and `via`, `details` holds exactly the tool's parameters; a command's are what steward-relay.js passes supervising.js
 * for it. The time this window saw the call stands for when it was made, and must lie between CALL_BEFORE_MS before
 * the request was written and CALL_AFTER_MS after; a call that waited at its permission prompt counts from the moment
 * it was allowed (approved-calls.js). A subagent's calls come inside `subagent` events and are not read.
 * Each call confirms one request. A conversation not open here has no calls recorded, so its requests are refused at
 * once.
 *
 * No editor API here: the conversation host loads this file too.
 */
const { relayRequests, asksByCommand, shellCommand, shellDialect } = require('./shell-calls');
const approvedCalls = require('./approved-calls');
const { planToolPrefixOf } = require('../../../src/engines/registry');

/* The tool's name as the conversation reports the call; OpenCode may put a prefix before a plugin's tool. An agent
   whose reports name the call after the MCP server it comes from (src/engines/registry.js planToolPrefix, Codex's
   <server>_<tool>) has to name it exactly so. */
const TOOL = /(?:^|[_.:/-])(supervise_(?:relay|manage|take_lead|hand_over|model|open|resume|close|archive|transfer|draft))$/;
/* Per kind: its tool, whether the request's `text` comes from the tool's `text` parameter (else it is ''; with
   `textDefault` the tool may leave it out), the tool's other parameters with their defaults (`undefined` for a required
   one), `flags`: the parameters a request carries only when they are true (--tab and --show, as steward-relay.js writes
   them), and `optional`: those it carries only when they are non-empty strings (an open's agent, model and effort, and
   its new worktree and the commit that starts from). A flag or an optional parameter that is false, empty or left out
   counts the same on both sides. */
const SHOWN = Object.freeze(['tab', 'show']);
const CHOICE = Object.freeze(['agent', 'model', 'effort', 'worktree', 'base']);
const KINDS = Object.freeze({
  relay: Object.freeze({ tool: 'supervise_relay', text: true, fields: Object.freeze({ to: undefined, action: 'send', asked: false }) }),
  manage: Object.freeze({ tool: 'supervise_manage', text: false, fields: Object.freeze({ op: undefined, key: '', value: '' }) }),
  'take-lead': Object.freeze({ tool: 'supervise_take_lead', text: false, fields: Object.freeze({ key: undefined, ask: false }) }),
  'hand-over': Object.freeze({ tool: 'supervise_hand_over', text: true, fields: Object.freeze({ key: undefined }) }),
  model: Object.freeze({ tool: 'supervise_model', text: false, fields: Object.freeze({ key: undefined, model: '', effort: '' }) }),
  /* steward-relay.js makes these for a Claude Code or an Antigravity supervisor, the tool of the same name for the
     others. */
  close: Object.freeze({ tool: 'supervise_close', text: false, fields: Object.freeze({ to: undefined, confirmed: false }) }),
  open: Object.freeze({ tool: 'supervise_open', text: true, fields: Object.freeze({ folder: undefined, temp: false }), flags: SHOWN, optional: CHOICE }),
  resume: Object.freeze({ tool: 'supervise_resume', text: true, textDefault: '', fields: Object.freeze({ to: undefined }), flags: SHOWN }),
  /* A conversation's hand-off to its lead, which only the script makes. */
  handoff: Object.freeze({ tool: 'steward-relay.js', text: true, fields: Object.freeze({}) }),
  draft: Object.freeze({ tool: 'supervise_draft', text: true, fields: Object.freeze({ to: undefined, row: undefined }) }),
  /* `ids`: the conversations named, joined with single spaces: each as the script reads its key, or as the tool got
     them. */
  archive: Object.freeze({ tool: 'supervise_archive', text: false, fields: Object.freeze({ ids: undefined }) }),
  /* `to`: the conversation they are moved to; `ids` as for archive; `text` the reason of a move with `auto`. */
  transfer: Object.freeze({ tool: 'supervise_transfer', text: true, textDefault: '', fields: Object.freeze({ to: undefined, ids: undefined, auto: false }) }),
});
/* A flag's or an optional parameter's value with false, empty and left out read alike. */
const flagOf = (v) => v === true;
const optionalOf = (v) => (v === undefined || v === null ? '' : v);
/* The protocol's window: no earlier than 5 minutes before the request was written. */
const CALL_BEFORE_MS = 5 * 60 * 1000;
/* OpenCode reports the call to this window at about the time the tool starts, which may be just after the shared
   Python has written the request. */
const CALL_AFTER_MS = 8000;
/* How long madeRequest() waits for the call: under the 10 seconds Agent Tower allows. */
const CONFIRM_MS = 8000;
const POLL_MS = 200;
/* Calls kept per conversation, the newest. */
const KEPT = 16;

/* The value a call gave parameter `name`, or `fallback` when it gave none. A value of the wrong type, such as a string
   where the default is a boolean, gives undefined, which matches nothing. */
function given(input, name, fallback) {
  const v = input[name];
  if (v === undefined || v === null) return fallback;
  if (typeof fallback === 'boolean') return typeof v === 'boolean' ? v : undefined;
  return typeof v === 'string' ? v : undefined;
}

/*
 * deps (all optional):
 *   isOpen(id)          whether the conversation is open in this window
 *   engineOf(id)        'opencode', 'claude', 'codex' or 'antigravity'; another answer counts as 'opencode'
 *   platform            process.platform's value for the machine the conversations run on; that one by default
 *   now(), confirmMs, pollMs, log(line)
 */
function createSuperviseChecks(deps = {}) {
  const now = deps.now || Date.now;
  const confirmMs = deps.confirmMs == null ? CONFIRM_MS : deps.confirmMs;
  const pollMs = deps.pollMs || POLL_MS;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const open = (id) => { try { return deps.isOpen ? deps.isOpen(id) === true : true; } catch (_) { return false; } };
  const engineOf = (id) => { try { return deps.engineOf ? String(deps.engineOf(id) || '') : ''; } catch (_) { return ''; } };
  const platform = deps.platform || process.platform;
  /* id -> [{ tool, input, via, toolId, at, waiting? }] for a tool's call, [{ kind, text, fields, via: 'command', command,
     toolId, at, waiting? }] for a command's, the calls seen in it lately, oldest first; a command's `text` is null when it
     came from a pipe, which `command` then has to contain */
  const calls = new Map();
  let gone = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function saw(id, call) {
    const list = (calls.get(id) || []).filter((c) => c.waiting || now() - c.at < CALL_BEFORE_MS + CALL_AFTER_MS);
    list.push({ ...call, at: now() });
    calls.set(id, list.slice(-KEPT));
  }

  /* Watches `conversation` for its agent's calls until the returned function is called. The stored history is not
     read: a call in it belongs to an earlier request, which has had its answer. */
  function track(id, conversation) {
    const engine = engineOf(id);
    const approvals = approvedCalls.follow({ now, get: () => calls.get(id) || [], set: (list) => calls.set(id, list) });
    const take = (ev) => {
      if (!ev || typeof ev !== 'object' || approvals(ev) || ev.type !== 'toolCall') return;
      const name = String(ev.name || '');
      const input = ev.input && typeof ev.input === 'object' && !Array.isArray(ev.input) ? { ...ev.input } : {};
      const toolId = String(ev.id || '');
      if (asksByCommand(engine)) {
        const command = shellCommand(engine, name, input);
        if (command === null) return;
        for (const r of relayRequests(command, shellDialect(engine, name, platform))) saw(id, { ...r, via: 'command', command, toolId });
        return;
      }
      const m = TOOL.exec(name);
      const prefix = planToolPrefixOf(engine);
      if (!m || (prefix && name !== `${prefix}${m[1]}`)) return;
      saw(id, { tool: m[1], input, via: 'tool', toolId });
    };
    let off = null;
    try { off = conversation && typeof conversation.on === 'function' ? conversation.on(take) : null; } catch (_) { /* nothing to follow */ }
    return () => { try { if (typeof off === 'function') off(); else if (off && off.dispose) off.dispose(); } catch (_) { /* gone */ } };
  }

  function matches(kind, spec, call, text, details) {
    if (call.via !== details.via) return false;
    const rest = (have) => (spec.flags || []).every((name) => flagOf(have[name]) === flagOf(details[name]))
      && (spec.optional || []).every((name) => optionalOf(have[name]) === optionalOf(details[name]));
    if (call.via === 'command') {
      if (call.kind !== kind) return false;
      if (spec.text ? (call.text === null ? !text || !call.command.includes(text) : call.text !== text) : text !== '') return false;
      return Object.keys(spec.fields).every((name) => call.fields[name] === details[name]) && rest(call.fields);
    }
    if (call.tool !== spec.tool) return false;
    if (spec.text ? given(call.input, 'text', spec.textDefault) !== text : text !== '') return false;
    for (const [name, fallback] of Object.entries(spec.fields)) {
      const v = given(call.input, name, fallback);
      if (v === undefined || v !== details[name]) return false;
    }
    /* A flag the tool got as anything but a boolean, or an optional parameter as anything but a string, matches
       nothing. */
    const typed = (spec.flags || []).every((name) => given(call.input, name, false) !== undefined)
      && (spec.optional || []).every((name) => given(call.input, name, '') !== undefined);
    return typed && rest(call.input);
  }

  /* Why `details` cannot stand for a call of `spec`'s tool, or '' when it can. */
  function shapeFault(spec, details) {
    if (!details || typeof details !== 'object' || Array.isArray(details)) return 'no details';
    if (details.via !== 'tool' && details.via !== 'command') return `via ${JSON.stringify(details.via)}, neither "tool" nor "command"`;
    if (!Number.isFinite(details.at) || details.at <= 0) return 'no time';
    const flags = spec.flags || [], optional = spec.optional || [];
    for (const name of flags) if (name in details && details[name] !== true) return `${name} ${JSON.stringify(details[name])}, not true`;
    for (const name of optional) if (name in details && (typeof details[name] !== 'string' || !details[name])) return `${name} ${JSON.stringify(details[name])}, not a non-empty string`;
    const want = Object.keys(spec.fields).sort().join(',');
    const named = Object.keys(details).filter((k) => k !== 'at' && k !== 'via').sort();
    const got = named.filter((k) => !flags.includes(k) && !optional.includes(k)).join(',');
    const extra = [...flags, ...optional];
    return want === got ? '' : `the fields ${named.join(',') || '(none)'}, not ${want}${extra.length ? ` and any of ${extra.join(', ')}` : ''}`;
  }

  /* A Claude Code or Antigravity conversation asks with a command, the others with a tool (registry.js planCalls). */
  function viaFault(id, via) {
    const want = asksByCommand(engineOf(id)) ? 'command' : 'tool';
    return via === want ? '' : `via "${via}", but this conversation asks with a ${want}`;
  }

  function find(id, kind, spec, text, details) {
    const at = details.at;
    const list = calls.get(id) || [];
    return list.findIndex((c) => c.at >= at - CALL_BEFORE_MS && c.at <= at + CALL_AFTER_MS && matches(kind, spec, c, text, details));
  }

  /* Agent Tower's madeRequest(sessionId, kind, text, details) for the kinds above: resolves to true once a matching
     call is seen, and otherwise to false, at the latest after confirmMs. */
  async function madeRequest(id, kind, text, details) {
    const spec = Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
    if (!spec || typeof id !== 'string' || typeof text !== 'string' || !open(id)) return false;
    const fault = shapeFault(spec, details) || viaFault(id, details.via);
    if (fault) { log(`${kind} request from ${id}: ${fault}`); return false; }
    for (let waited = 0; !gone; waited += pollMs) {
      const i = find(id, kind, spec, text, details);
      if (i >= 0) {
        calls.get(id).splice(i, 1);
        return true;
      }
      if (waited >= confirmMs) break;
      await sleep(pollMs);
    }
    log(`${kind} request from ${id}: no ${details.via === 'command' ? 'steward-relay.js command' : `${spec.tool} call`} with those parameters was seen in it`);
    return false;
  }

  return {
    track,
    madeRequest,
    kinds: () => Object.keys(KINDS),
    /* Call when the conversations open here change. */
    forget(ids) { const keep = new Set(ids); for (const id of [...calls.keys()]) if (!keep.has(id)) calls.delete(id); },
    dispose() { gone = true; calls.clear(); },
  };
}

module.exports = { createSuperviseChecks, KINDS, TOOL, CALL_BEFORE_MS, CALL_AFTER_MS, CONFIRM_MS };
