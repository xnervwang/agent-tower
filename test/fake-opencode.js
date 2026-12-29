// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for the opencode program, for test/parts/98-agent-host-durable.js: `--version` prints 2.4.1, `api ...`
 * prints an empty list, and `acp` speaks enough of the Agent Client Protocol over its standard input and output for
 * the conversation host to run conversations in it. A prompt's text says what the turn does:
 *
 *   "ask"              asks permission for a command, then says "allowed" or "denied" as answered
 *   "ask at once"      as "ask", with the command's tool_call update and the request in one write, which whatever
 *                      reads the output takes in as one piece
 *   "stream <n> <ms>"  n text deltas "0," "1," ... <ms> apart
 *   anything else      one reply "you said <text>"
 *
 * session/cancel ends the turn that runs as cancelled. Each line it reads is appended to FAKE_OPENCODE_LOG, when set.
 * With FAKE_OPENCODE_SESSIONS set, its sessions are kept in that file after each turn, so that a stand-in started
 * again loads them, as OpenCode loads the ones of its database. With FAKE_OPENCODE_DELETE set, it offers session/delete,
 * which removes the session and its subagents' from its list, as OpenCode's own does. With FAKE_OPENCODE_SUBAGENT set,
 * each turn of a session that is no subagent's starts one session for a subagent, which ACP does not name as one; `api
 * session.list` gives each kept session's parent (parentID), as OpenCode 2's /api session.list does. With
 * FAKE_OPENCODE_MARK set as well as FAKE_OPENCODE_LOG, an `acp` that starts writes { start, mark, profile } to the log
 * first: its process id, that variable's value and AWS_PROFILE's ('' when not set), by which a check tells which
 * settings and environment each program started with.
 */
const fs = require('fs');

const args = process.argv.slice(2);
if (args[0] === '--version') { process.stdout.write('2.4.1\n'); process.exit(0); }
const keptFile = process.env.FAKE_OPENCODE_SESSIONS || '';
const readKept = () => { try { return Object.entries(JSON.parse(fs.readFileSync(keptFile, 'utf8'))); } catch (_) { return []; } };
if (args[0] === 'api') {
  const rows = args[1] === 'session.list' && keptFile ? readKept().map(([id, s]) => ({ id, parentID: (s && s.parentID) || undefined, directory: (s && s.cwd) || '' })) : [];
  process.stdout.write(`${JSON.stringify({ data: rows })}\n`);
  process.exit(0);
}
if (args[0] !== 'acp') { process.stderr.write(`fake opencode: ${args.join(' ')} is not here\n`); process.exit(1); }

const sessions = new Map(keptFile ? readKept() : []);
const keep = () => {
  if (!keptFile) return;
  const tmp = `${keptFile}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(sessions))); fs.renameSync(tmp, keptFile); } catch (_) { /* not kept */ }
};
const waiting = new Map();
let agentId = 9000;
let n = sessions.size;
const line = (msg) => `${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`;
const send = (msg) => process.stdout.write(line(msg));
const updateOf = (sessionId, u) => ({ method: 'session/update', params: { sessionId, update: u } });
const update = (sessionId, u) => send(updateOf(sessionId, u));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/* `before`, messages written in the same write as the request. */
const ask = (method, params, before = []) => new Promise((resolve) => { const id = agentId++; waiting.set(id, resolve); process.stdout.write(before.map(line).join('') + line({ id, method, params })); });
const newId = () => `ses_fake${String(++n).padStart(6, '0')}`;
/* `id` and the sessions of its subagents and theirs. */
const withSubagents = (id) => {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const [c, s] of sessions) if (s && s.parentID === out[i] && !out.includes(c)) out.push(c);
  return out;
};

async function prompt(id, p) {
  const s = sessions.get(p.sessionId);
  const text = (Array.isArray(p.prompt) ? p.prompt : []).map((b) => (b && b.type === 'text' ? b.text : '')).join('');
  s.cancelled = false;
  s.turns.push({ user: text, reply: '' });
  const say = (t) => { s.turns[s.turns.length - 1].reply += t; update(p.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } }); };
  const m = /^stream (\d+) (\d+)$/.exec(text);
  if (text === 'ask' || text === 'ask at once') {
    const toolCall = { toolCallId: `call_${++n}`, title: 'echo hi', kind: 'execute', status: 'pending', rawInput: { command: 'echo hi' } };
    const told = updateOf(p.sessionId, { sessionUpdate: 'tool_call', ...toolCall });
    const together = text === 'ask at once';
    if (!together) send(told);
    const r = await ask('session/request_permission', { sessionId: p.sessionId, toolCall, options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'no', kind: 'reject_once', name: 'Reject' }] },
      together ? [told] : []);
    const yes = r && r.outcome && r.outcome.outcome === 'selected' && r.outcome.optionId === 'once';
    update(p.sessionId, { sessionUpdate: 'tool_call_update', toolCallId: toolCall.toolCallId, status: yes ? 'completed' : 'failed', content: [{ type: 'content', content: { type: 'text', text: yes ? 'hi' : 'rejected' } }] });
    say(yes ? 'allowed' : 'denied');
  } else if (m) {
    for (let i = 0; i < Number(m[1]) && !s.cancelled; i++) { say(`${i},`); await wait(Number(m[2])); }
  } else say(`you said ${text}`);
  if (process.env.FAKE_OPENCODE_SUBAGENT && !s.parentID) sessions.set(newId(), { cwd: s.cwd, parentID: p.sessionId, turns: [{ user: 'Look into it.', reply: 'looked' }], cancelled: false });
  keep();
  send({ id, result: { stopReason: s.cancelled ? 'cancelled' : 'end_turn' } });
}

function onMessage(msg) {
  if (msg.id !== undefined && !msg.method) { const w = waiting.get(msg.id); if (w) { waiting.delete(msg.id); w(msg.result); } return; }
  const p = msg.params || {};
  switch (msg.method) {
    case 'initialize':
      send({ id: msg.id, result: { protocolVersion: 1, agentInfo: { name: 'fake-opencode', version: '2.4.1' }, authMethods: [],
        agentCapabilities: { loadSession: true, promptCapabilities: {}, sessionCapabilities: { list: {}, close: {}, ...(process.env.FAKE_OPENCODE_DELETE ? { delete: {} } : {}) } } } });
      return;
    case 'session/new': {
      const sessionId = newId();
      sessions.set(sessionId, { cwd: p.cwd || '', parentID: '', turns: [], cancelled: false });
      keep();
      send({ id: msg.id, result: { sessionId, configOptions: [] } });
      return;
    }
    case 'session/list':
      send({ id: msg.id, result: { sessions: [...sessions].map(([sessionId, s]) => ({ sessionId, cwd: s.cwd, title: s.turns.length ? s.turns[0].user : '', updatedAt: new Date().toISOString() })) } });
      return;
    case 'session/load': {
      const s = sessions.get(p.sessionId);
      if (!s) { send({ id: msg.id, error: { code: -32602, message: 'no such session' } }); return; }
      s.turns.forEach((t, i) => {
        update(p.sessionId, { sessionUpdate: 'user_message_chunk', messageId: `msg_${i}`, content: { type: 'text', text: t.user } });
        if (t.reply) update(p.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t.reply } });
      });
      send({ id: msg.id, result: { configOptions: [] } });
      return;
    }
    case 'session/prompt': prompt(msg.id, p); return;
    case 'session/cancel': { const s = sessions.get(p.sessionId); if (s) s.cancelled = true; return; }
    case 'session/close': case 'session/set_config_option': send({ id: msg.id, result: { configOptions: [] } }); return;
    case 'session/delete':
      if (!process.env.FAKE_OPENCODE_DELETE) { send({ id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } }); return; }
      for (const x of withSubagents(p.sessionId)) sessions.delete(x);
      keep();
      send({ id: msg.id, result: {} });
      return;
    default:
      if (msg.id !== undefined) send({ id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } });
  }
}

if (process.env.FAKE_OPENCODE_LOG && process.env.FAKE_OPENCODE_MARK !== undefined) {
  try { fs.appendFileSync(process.env.FAKE_OPENCODE_LOG, `${JSON.stringify({ start: process.pid, mark: process.env.FAKE_OPENCODE_MARK, profile: process.env.AWS_PROFILE || '' })}\n`); } catch (_) { /* not logged */ }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    if (process.env.FAKE_OPENCODE_LOG) { try { fs.appendFileSync(process.env.FAKE_OPENCODE_LOG, `${line}\n`); } catch (_) { /* not logged */ } }
    let msg;
    try { msg = JSON.parse(line); } catch (_) { continue; }
    onMessage(msg);
  }
});
process.stdin.on('end', () => process.exit(0));
