// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A program that asks before the conversation's first message, for the window test's lib/claude-ask-first-view.js: a
 * channel of agentTower.chat.claude.channels starts it with Node, the stand-in claude program (claude-stand-in.js) as
 * its first argument and the engine's arguments after it. It starts the stand-in with those arguments and passes the
 * stream-json protocol through both ways; once the stand-in has answered the engine's initialize, it sends the engine
 * one can_use_tool request of its own, a Bash call of a long run of letters (ASK), as Claude Code asks about a call, with
 * no message of the user before it. The engine's answer to that request is kept from the stand-in, which did not ask.
 * Started without --input-format, it is the stand-in alone.
 *
 * CLAUDE_ASK_FIRST_LOG, when set, names a file it appends a JSON line to when it sends the request ({ asked }) and when
 * the answer comes ({ answered }).
 */
const fs = require('fs');
const cp = require('child_process');

const ID = 'ask-first-1';
/* The call it asks about: a command long enough that its card holds it in its box. */
const ASK = Object.freeze({ tool_name: 'Bash', tool_use_id: 'toolu_01AskFirstStandIn00000001',
  input: Object.freeze({ command: `echo ${'abcdefghij'.repeat(300)}`, description: 'Print a long run of letters' }),
  permission_suggestions: Object.freeze([Object.freeze({ type: 'addRules', rules: Object.freeze([]), behavior: 'allow', destination: 'session' })]) });

/* Calls `fn` with each line of `stream`. */
function lines(stream, fn) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) { fn(buf.slice(0, i)); buf = buf.slice(i + 1); }
  });
  stream.on('end', () => { if (buf) fn(buf); });
}
const parse = (l) => { try { return JSON.parse(l); } catch (_) { return null; } };

function main() {
  const [standIn, ...args] = process.argv.slice(2);
  const note = (o) => { if (process.env.CLAUDE_ASK_FIRST_LOG) fs.appendFileSync(process.env.CLAUDE_ASK_FIRST_LOG, `${JSON.stringify(o)}\n`); };
  const streaming = args.includes('--input-format');
  const child = cp.spawn(process.execPath, [standIn, ...args], { stdio: [streaming ? 'pipe' : 'ignore', 'pipe', 'inherit'] });
  child.on('exit', (code) => process.exit(code == null ? 1 : code));
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => child.kill(s));
  if (!streaming) { child.stdout.pipe(process.stdout); return; }
  let init = null;
  let asked = false;
  lines(process.stdin, (l) => {
    const m = parse(l);
    if (m && m.type === 'control_request' && m.request && m.request.subtype === 'initialize') init = m.request_id;
    if (m && m.type === 'control_response' && m.response && m.response.request_id === ID) { note({ answered: m.response }); return; }
    child.stdin.write(`${l}\n`);
  });
  process.stdin.on('end', () => child.stdin.end());
  lines(child.stdout, (l) => {
    process.stdout.write(`${l}\n`);
    const m = parse(l);
    if (asked || !init || !m || m.type !== 'control_response' || !m.response || m.response.request_id !== init) return;
    asked = true;
    process.stdout.write(`${JSON.stringify({ type: 'control_request', request_id: ID, request: { subtype: 'can_use_tool', ...ASK } })}\n`);
    note({ asked: ID });
  });
}

if (require.main === module) main();

module.exports = { ID, ASK };
