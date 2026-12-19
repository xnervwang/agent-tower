// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for the words a denial carries (test/parts/96x-codex-deny-words.js and the window
 * step cx-deny-words), loaded through FAKE_CODEX_EXTRA. Its turns go on after a denial as Codex's do (codex 0.179):
 * a command's or a file change's declined, a request for permissions granted nothing, and an MCP tool's approval
 * declined or cancelled each tell the model and the turn goes on; a command or a file change cancelled ends the turn
 * at once, interrupted, and a turn/steer for it is then refused as Codex refuses one with no turn running.
 *
 *   turn/start "deny <kind>"         asks the approval of <kind>: command (item/commandExecution/requestApproval), file
 *                                    (item/fileChange/requestApproval), permissions (item/permissions/requestApproval)
 *                                    or mcp (Codex's elicitation to approve an MCP tool's call). Allowed, the call runs
 *                                    and the turn ends. Denied so that the turn goes on, it waits for the model until a
 *                                    turn/steer comes or HOLD_MS has passed, and then replies.
 *   turn/start "deny <kind> quick"   the same, except that the turn ends as the denial comes, as when the model's reply
 *                                    comes before the words do
 *   turn/start "deny <kind> late"    the same, except that the turn ends as a turn/steer comes, before the steer is
 *                                    refused: the order Codex answers in when the turn ends just before the steer
 *   turn/steer                       into a turn above that waits: { turnId }, the steered words as a userMessage item,
 *                                    the reply "Instead: <words>" and the turn's end
 *   turn/interrupt                   of a turn above that waits: it ends, interrupted
 *   turn/start of other words, in a thread one of those turns ran in: the words as a userMessage item, the reply
 *                                    "Got: <words>" and the turn's end
 * With FAKE_CODEX_WIRE set, each line the stand-in reads is written to that file as it comes, in the order it comes:
 * { method } for a request or notification, { answer: <id> } for the answer to one of its own requests, with its
 * `result`. (FAKE_CODEX_LOG has the requests only, and logs them as they are handled, which for a line read in the same
 * chunk as an answer is before the answer's turn goes on.)
 */
const fs = require('fs');
const { StringDecoder } = require('string_decoder');

const HOLD_MS = 30000;
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
const ASK = /^deny (command|file|permissions|mcp)(?: (quick|late))?$/;

const wire = process.env.FAKE_CODEX_WIRE || '';
if (wire) {
  const decoder = new StringDecoder('utf8');
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += typeof d === 'string' ? d : decoder.write(d);
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let m;
      try { m = JSON.parse(line); } catch (_) { continue; }
      const row = m.method ? { method: m.method, params: m.params || {} } : { answer: m.id, result: m.result === undefined ? null : m.result };
      fs.appendFileSync(wire, `${JSON.stringify(row)}\n`);
    }
  });
}

/* The turns that wait for the model after a denial, by turn id: { threadId, late, done, end } where done(words) ends
   the turn with the words and end(status) without them. */
const waiting = new Map();
/* The threads one of these turns ran in. */
const ours = new Set();

/* Whether `kind`'s answer `r` denies it, and whether the denial ends the turn. */
function denial(kind, r) {
  if (kind === 'command' || kind === 'file') {
    const d = r && r.decision;
    if (d === 'decline' || d === 'cancel') return { denied: true, stops: d === 'cancel' };
    if (d && typeof d === 'object' && (d.denied || d.applyNetworkPolicyAmendment)) return { denied: true, stops: false };
    return { denied: false, stops: false };
  }
  if (kind === 'permissions') {
    const p = r && r.permissions;
    return { denied: !p || !Object.keys(p).length, stops: false };
  }
  return { denied: !r || r.action !== 'accept', stops: false };
}

async function run(threadId, turnId, kind, how, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const end = (status) => n('turn/completed', { turn: { id: turnId, items: [], status, error: null } });
  const reply = (t) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: t }, completedAtMs: Date.now() });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const base = { threadId, turnId, startedAtMs: Date.now() };
  let r;
  if (kind === 'command') {
    const cmd = { type: 'commandExecution', id: `c-${turnId}`, command: 'rm -rf build', cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null, processId: null, source: 'agent' };
    n('item/started', { item: cmd, startedAtMs: Date.now() });
    r = await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: cmd.id, command: 'rm -rf build', cwd: '/w', reason: 'Clear the old build' });
    const d = denial(kind, r);
    n('item/completed', { item: { ...cmd, status: d.denied ? 'declined' : 'completed', exitCode: d.denied ? null : 0 }, completedAtMs: Date.now() });
  } else if (kind === 'file') {
    const change = { path: '/w/rates.csv', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-old\n+new' };
    n('item/started', { item: { type: 'fileChange', id: `f-${turnId}`, status: 'inProgress', changes: [change] }, startedAtMs: Date.now() });
    r = await fake.ask('item/fileChange/requestApproval', { ...base, itemId: `f-${turnId}`, reason: null });
    n('item/completed', { item: { type: 'fileChange', id: `f-${turnId}`, status: denial(kind, r).denied ? 'declined' : 'completed', changes: [change] }, completedAtMs: Date.now() });
  } else if (kind === 'permissions') {
    r = await fake.ask('item/permissions/requestApproval', { ...base, itemId: `p-${turnId}`, cwd: '/w', reason: 'Fetch the rates', permissions: { network: { enabled: true }, fileSystem: null } });
  } else {
    const call = { type: 'mcpToolCall', id: `mcp-${turnId}`, server: 'ledger', tool: 'delete_rows', arguments: { count: 2 }, status: 'inProgress' };
    n('item/started', { item: call });
    r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form', message: 'Allow the ledger MCP server to run tool "delete_rows"?',
      requestedSchema: { type: 'object', properties: {} }, _meta: { codex_approval_kind: 'mcp_tool_call', persist: ['session'], tool_name: 'delete_rows', tool_params: { count: 2 } } });
    n('item/completed', { item: { ...call, status: r && r.action === 'accept' ? 'completed' : 'failed', result: { content: [] } } });
  }
  const d = denial(kind, r);
  if (!d.denied) { reply(`The ${kind} went ahead.`); end('completed'); return; }
  if (d.stops) { end('interrupted'); return; }
  if (how === 'quick') { reply(`The ${kind} was denied.`); end('completed'); return; }
  /* The model is asked again with the denial; the words steered in meanwhile are what it reads with it. */
  await new Promise((resolve) => {
    const stop = (status, said) => { clearTimeout(timer); waiting.delete(turnId); if (said) reply(said); end(status); resolve(); };
    const timer = setTimeout(() => stop('completed', `The ${kind} was denied.`), HOLD_MS);
    waiting.set(turnId, { threadId, late: how === 'late', done: (words) => stop('completed', `Instead: ${words}`), end: (status) => stop(status, status === 'completed' ? `The ${kind} was denied.` : '') });
  });
}

function handle(method, params, fake) {
  if (method === 'turn/start') {
    const text = textOf(params);
    const m = ASK.exec(text);
    if (!m && !ours.has(params.threadId)) return false;
    const turnId = `turn-dw-${fake.uuid().slice(-6)}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    if (m) {
      ours.add(params.threadId);
      setImmediate(() => run(params.threadId, turnId, m[1], m[2] || '', fake));
    } else {
      setImmediate(() => {
        const n = (mm, p) => fake.send({ method: mm, params: { threadId: params.threadId, turnId, ...p } });
        n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
        n('item/completed', { item: { type: 'userMessage', id: `u-${turnId}`, clientId: params.clientUserMessageId || null, content: [{ type: 'text', text, text_elements: [] }] }, completedAtMs: Date.now() });
        n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: `Got: ${text}` }, completedAtMs: Date.now() });
        n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
      });
    }
    return true;
  }
  if (method === 'turn/steer') {
    const w = waiting.get(params.expectedTurnId);
    if (!w) {
      if (!ours.has(params.threadId)) return false;
      fake.fail('no active turn to steer');
      return true;
    }
    if (w.late) {
      w.end('completed');
      fake.fail('no active turn to steer');
      return true;
    }
    const words = textOf(params);
    fake.reply({ turnId: params.expectedTurnId });
    fake.send({ method: 'item/completed', params: { threadId: w.threadId, turnId: params.expectedTurnId,
      item: { type: 'userMessage', id: `u-${params.expectedTurnId}`, clientId: params.clientUserMessageId || null, content: [{ type: 'text', text: words, text_elements: [] }] }, completedAtMs: Date.now() } });
    setImmediate(() => w.done(words));
    return true;
  }
  if (method === 'turn/interrupt' && waiting.has(params.turnId)) {
    fake.reply({});
    waiting.get(params.turnId).end('interrupted');
    return true;
  }
  return false;
}

module.exports = { handle };
