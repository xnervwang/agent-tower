// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages between conversations (Agent Tower docs/protocol.md, "Messages between conversations"), on this extension's
 * side of sending. Before Agent Tower sends a message, it asks the sender's source through madeRequest() whether the
 * conversation asked for it, so that no other process on the machine can send in its name. How a conversation asks
 * depends on its agent:
 *
 *   OpenCode     the plugin's message_conversation tool, which has the shared messaging.py write the request
 *   Codex        the same tool, from the work plan's MCP server (named work_plan, so the call is work_plan_<tool>)
 *   Claude Code  message.py send --to <key> with the message in a here-document, run from its Bash tool
 *                (src/host/shell-calls.js reads the command back)
 *   Antigravity  the same command, run from agy's run_command (shell-calls.js shellCommand())
 *
 * This watches each conversation open here for those calls, as src/host/retitle.js watches set_title's, and
 * confirms a request to send only when that conversation's own events hold a call with the same `to` and the same
 * text, made around the time the request was written, and made the way the request says (`via` 'tool' or 'command').
 * A subagent's calls are not the conversation's: the engines report them inside `subagent` events, which are not read.
 * Each call confirms one request. "Here" is a window's chat pages, or the conversation host, which feeds it the events
 * of the conversations it runs (Agent Tower's src/agent-host/checks.js).
 *
 * No editor API here: the conversation host loads this file too.
 */
const { messageSends, asksByCommand, shellCommand } = require('./shell-calls');
const approvedCalls = require('./approved-calls');

/* The tool's name as the conversation reports the call; OpenCode may put a prefix before a plugin's tool. */
const TOOL = /(?:^|[_.:/-])message_conversation$/;
/* Codex reports an MCP tool's call as <server>_<tool>. */
const CODEX_TOOL = 'work_plan_message_conversation';
/* The tool starts Python, which writes the request a moment after the call begins; a slow machine may take seconds. A call
   can also wait for the user's approval before it runs, and Codex's approval of an MCP tool's call names no call to count
   it from (approved-calls.js), so a call counts from up to five minutes before its request. */
const CALL_BEFORE_MS = 5 * 60 * 1000;
/* A command can wait at its permission prompt before it runs and writes the request, and Claude Code reports the call
   when the model makes it. A call a permission request names counts from the moment it is allowed (approved-calls.js). */
const COMMAND_BEFORE_MS = 5 * 60 * 1000;
/* OpenCode reports the call to this window at about the time the tool starts, which may be just after the request. */
const CALL_AFTER_MS = 8000;
/* How long madeRequest() waits for the call: under the 10 seconds Agent Tower allows. */
const CONFIRM_MS = 8000;
const POLL_MS = 200;
const KEPT = 16;

/*
 * deps (all optional):
 *   isOpen(id)          whether the conversation is open in this window
 *   engineOf(id)        'opencode', 'claude', 'codex' or 'antigravity'; another answer counts as 'opencode'
 *   now(), confirmMs, pollMs, log(line)
 */
function createMessageChecks(deps = {}) {
  const now = deps.now || Date.now;
  const confirmMs = deps.confirmMs == null ? CONFIRM_MS : deps.confirmMs;
  const pollMs = deps.pollMs || POLL_MS;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const open = (id) => { try { return deps.isOpen ? deps.isOpen(id) === true : true; } catch (_) { return false; } };
  const engineOf = (id) => { try { return deps.engineOf ? String(deps.engineOf(id) || '') : ''; } catch (_) { return ''; } };
  /* id -> [{ to, text, via, command, toolId, at, waiting? }], the calls seen in it lately, oldest first; `text` null for a
     command whose text came from a pipe, which `command` then has to contain */
  const calls = new Map();
  let gone = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function saw(id, call) {
    const list = (calls.get(id) || []).filter((c) => c.waiting || now() - c.at < (c.via === 'command' ? COMMAND_BEFORE_MS : CALL_BEFORE_MS) + CALL_AFTER_MS);
    list.push({ ...call, at: now() });
    calls.set(id, list.slice(-KEPT));
  }

  /* Watches `conversation` for the calls its agent sends with. The stored history is not read: a call in it belongs to
     an earlier request, which has had its answer. */
  function track(id, conversation) {
    const engine = engineOf(id);
    const approvals = approvedCalls.follow({ now, get: () => calls.get(id) || [], set: (list) => calls.set(id, list) });
    const take = (ev) => {
      if (!ev || typeof ev !== 'object' || approvals(ev) || ev.type !== 'toolCall') return;
      const name = String(ev.name || '');
      const input = ev.input && typeof ev.input === 'object' ? ev.input : {};
      const toolId = String(ev.id || '');
      if (asksByCommand(engine)) {
        const command = shellCommand(engine, name, input);
        if (command === null) return;
        for (const m of messageSends(command)) saw(id, { to: m.to.trim(), text: m.text, via: 'command', command, toolId });
        return;
      }
      if (engine === 'codex' ? name !== CODEX_TOOL : !TOOL.test(name)) return;
      if (typeof input.to === 'string' && typeof input.text === 'string') saw(id, { to: input.to.trim(), text: input.text, via: 'tool', toolId });
    };
    let off = null;
    try { off = conversation && typeof conversation.on === 'function' ? conversation.on(take) : null; } catch (_) { /* nothing to follow */ }
    return () => { try { if (typeof off === 'function') off(); else if (off && off.dispose) off.dispose(); } catch (_) { /* gone */ } };
  }

  function find(id, to, text, at, via) {
    const list = calls.get(id) || [];
    return list.findIndex((c) => c.to === to && c.via === via && (c.text === null ? !!text && c.command.includes(text) : c.text === text)
      && (!at || (c.at >= at - (via === 'command' ? COMMAND_BEFORE_MS : CALL_BEFORE_MS) && c.at <= at + CALL_AFTER_MS)));
  }

  /* Agent Tower's madeRequest(sessionId, kind, text, details): resolves to true once a matching call is seen within
     confirmMs, and to false otherwise. */
  async function madeRequest(id, kind, text, details) {
    if (kind !== 'send' || typeof id !== 'string' || typeof text !== 'string' || !open(id)) return false;
    const to = details && typeof details.to === 'string' ? details.to.trim() : '';
    const at = details && Number.isFinite(details.at) ? details.at : 0;
    /* A request without `via` comes from a plugin older than `via`, which had only the tool. */
    const via = details && details.via !== undefined ? details.via : 'tool';
    if (!to) return false;
    /* A Claude Code or Antigravity conversation sends with a command, the others with a tool. */
    if (via !== (asksByCommand(engineOf(id)) ? 'command' : 'tool')) { log(`message from ${id} to ${to}: via ${JSON.stringify(via)} is not how this conversation sends`); return false; }
    for (let waited = 0; !gone; waited += pollMs) {
      const i = find(id, to, text, at, via);
      if (i >= 0) {
        const list = calls.get(id);
        list.splice(i, 1);
        return true;
      }
      if (waited >= confirmMs) break;
      await sleep(pollMs);
    }
    log(`message from ${id} to ${to}: no ${via === 'command' ? 'message.py send command' : 'message_conversation call'} with that text was seen in it`);
    return false;
  }

  return {
    track,
    madeRequest,
    /* Call when the conversations open here change. */
    forget(ids) { const keep = new Set(ids); for (const id of [...calls.keys()]) if (!keep.has(id)) calls.delete(id); },
    dispose() { gone = true; calls.clear(); },
  };
}

module.exports = { createMessageChecks, TOOL, CODEX_TOOL, CALL_BEFORE_MS, COMMAND_BEFORE_MS, CALL_AFTER_MS, CONFIRM_MS };
