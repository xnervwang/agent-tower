// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stand-in app-server turns for testing the message sent with a denial (test/parts/96zzzg-codex-deny-words.js and the
 * window step cx-deny-words), loaded through FAKE_CODEX_EXTRA. After a denial its turns behave as Codex's do (codex
 * 0.179). When a command or file change is declined, a permissions request is granted nothing, or an MCP tool's
 * approval is declined or cancelled, the model is told and the turn goes on. When a command or file change is
 * cancelled, the turn ends at once as interrupted, and a later turn/steer gets the error Codex gives when no turn is
 * running.
 *
 *   turn/start "deny <kind>"         asks the approval of <kind>: command (item/commandExecution/requestApproval), file
 *                                    (item/fileChange/requestApproval), permissions (item/permissions/requestApproval)
 *                                    or mcp (Codex's elicitation to approve an MCP tool's call). Allowed, the call runs
 *                                    and the turn ends. If the denial lets the turn go on, the turn waits for the model
 *                                    until a turn/steer or turn/interrupt comes: nothing else ends it.
 *   turn/start "deny <kind> quick"   the same, except that the turn ends as the denial comes, as when the model's reply
 *                                    comes before the words do
 *   turn/start "deny <kind> late"    the same, except that when a turn/steer comes the turn ends first and the steer
 *                                    is refused
 *   turn/steer                       into a turn above that waits: { turnId }, the steered words as a userMessage item,
 *                                    the reply "Instead: <words>" and the turn's end
 *   turn/interrupt                   of a turn above that waits: ends it as interrupted
 *   turn/start with other text, in a thread where one of those turns ran: the text as a userMessage item, the reply
 *                                    "Got: <text>" and the turn's end
 * A turn/steer or turn/interrupt of a turn above is taken after the answer to the turn's request, as Codex takes a line
 * after the lines before it: one read before the turn has gone on from that answer is held until it has. The stand-in
 * reads its input in chunks, and a turn goes on from an answer only once every line read with the answer has been
 * handled, so on a busy machine the denial and the words sent right after it come in one chunk.
 * With FAKE_CODEX_WIRE set, the stand-in appends each line it reads to that file as soon as it reads it:
 * { method } for a request or notification, { answer: <id> } for the answer to one of its own requests, with its
 * `result`. (FAKE_CODEX_LOG has the requests only, and logs them as they are handled, which for a line read in the same
 * chunk as an answer is before the answer's turn goes on.)
 */
const fs = require('fs');
const { StringDecoder } = require('string_decoder');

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

/* The turns above, by id, from their turn/start to their end: { threadId, kind, late, waits, held, finish }. `waits`
   once the denial has let the turn go on; until then a turn/steer or turn/interrupt of it waits in `held`, and is
   handled once the turn waits or has ended, in the order they were read. finish(status, said) ends the turn, after the
   reply `said` when there is one. */
const turns = new Map();
/* The threads one of these turns ran in. */
const ours = new Set();

const release = (t) => { for (const go of t.held.splice(0)) go(); };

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
  const t = turns.get(turnId);
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const end = (status) => n('turn/completed', { turn: { id: turnId, items: [], status, error: null } });
  const reply = (said) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: said }, completedAtMs: Date.now() });
  t.finish = (status, said) => {
    if (turns.get(turnId) !== t) return;
    turns.delete(turnId);
    if (said) reply(said);
    end(status);
    release(t);
  };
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
  if (!d.denied) { t.finish('completed', `The ${kind} went ahead.`); return; }
  if (d.stops) { t.finish('interrupted'); return; }
  if (how === 'quick') { t.finish('completed', `The ${kind} was denied.`); return; }
  t.waits = true;
  release(t);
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
      turns.set(turnId, { threadId: params.threadId, kind: m[1], late: m[2] === 'late', waits: false, held: [], finish: null });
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
    const t = turns.get(params.expectedTurnId);
    if (!t) {
      if (!ours.has(params.threadId)) return false;
      fake.fail('no active turn to steer');
      return true;
    }
    const go = () => {
      if (turns.get(params.expectedTurnId) !== t) { fake.fail('no active turn to steer'); return; }
      if (t.late) {
        t.finish('completed', `The ${t.kind} was denied.`);
        fake.fail('no active turn to steer');
        return;
      }
      const words = textOf(params);
      fake.reply({ turnId: params.expectedTurnId });
      fake.send({ method: 'item/completed', params: { threadId: t.threadId, turnId: params.expectedTurnId,
        item: { type: 'userMessage', id: `u-${params.expectedTurnId}`, clientId: params.clientUserMessageId || null, content: [{ type: 'text', text: words, text_elements: [] }] }, completedAtMs: Date.now() } });
      setImmediate(() => t.finish('completed', `Instead: ${words}`));
    };
    if (t.waits) go(); else t.held.push(go);
    return true;
  }
  if (method === 'turn/interrupt' && turns.has(params.turnId)) {
    const t = turns.get(params.turnId);
    fake.reply({});
    if (t.waits) t.finish('interrupted'); else t.held.push(() => t.finish('interrupted'));
    return true;
  }
  return false;
}

module.exports = { handle };
