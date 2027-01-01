// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The stand-in claude program's answers file (helper/claude-stand-in.js): with CLAUDE_STAND_IN_LOG set, each
   control_response it reads is a line of that file's name with `.answers` after it, saying which request it answers,
   what that request asked, how it was answered and when it was read, and a request an interrupt withdrew is a line too;
   the log itself keeps only its starts and the messages read. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');

const lines = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
const write = (child, m) => child.stdin.write(`${JSON.stringify(m)}\n`);
const user = (text) => ({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } });

/* The stand-in with its log in a folder of its own: { child, log, next(ok) }, next resolving with the first line it
   wrote, from the start, that `ok` takes, and rejecting once it exits first. */
function start(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stand-in-answers-')));
  const log = path.join(dir, 'stand-in.jsonl');
  const child = cp.spawn(process.execPath, [STAND_IN, '--input-format', 'stream-json', '--output-format', 'stream-json'],
    { env: { ...process.env, CLAUDE_STAND_IN_LOG: log }, stdio: ['pipe', 'pipe', 'ignore'] });
  t.after(() => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const seen = [];
  const waiters = [];
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      let m;
      try { m = JSON.parse(line); } catch (_) { continue; }
      seen.push(m);
      for (const w of waiters.splice(0)) if (!w.ok(m)) waiters.push(w); else w.resolve(m);
    }
  });
  const next = (ok) => new Promise((resolve, reject) => {
    const hit = seen.find(ok);
    if (hit) { resolve(hit); return; }
    waiters.push({ ok, resolve });
    child.on('exit', () => reject(new Error('the stand-in exited first')));
  });
  return { child, log, next };
}
const asks = (m) => m.type === 'control_request' && m.request && m.request.subtype === 'can_use_tool';
const answered = (id, response) => ({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });

test('a No the stand-in reads is a line of its answers file: the request, what it asked, the answer and when it came', async (t) => {
  const s = start(t);
  write(s.child, user('[turn:claude-command-cap] tall=20'));
  const asked = await s.next(asks);
  const before = Date.now();
  write(s.child, answered(asked.request_id, { behavior: 'deny', message: 'The user does not want this.', interrupt: true }));
  await s.next((m) => m.type === 'result');
  const after = Date.now();
  const got = lines(`${s.log}.answers`);
  assert.strictEqual(got.length, 1, JSON.stringify(got));
  const { at, ...rest } = got[0];
  assert.deepStrictEqual(rest, { pid: s.child.pid, request: asked.request_id,
    asked: { subtype: 'can_use_tool', tool: 'Bash', toolUseId: asked.request.tool_use_id }, outcome: 'success',
    behavior: 'deny', interrupt: true, message: 'The user does not want this.' });
  assert.ok(at >= before && at <= after, `read between ${before} and ${after}: ${at}`);
  assert.ok(lines(s.log).every((l) => 'args' in l || 'received' in l), 'the log itself has only its starts and the messages read');
  s.child.stdin.end();
});

test('an allow that changes the input, an answer to a request it did not send and a failed one are lines too', async (t) => {
  const s = start(t);
  write(s.child, user('[turn:claude-command-cap] tall=20'));
  const asked = await s.next(asks);
  write(s.child, answered(asked.request_id, { behavior: 'allow', updatedInput: { command: 'echo changed', description: 'Changed' } }));
  await s.next((m) => m.type === 'result');
  write(s.child, { type: 'control_response', response: { subtype: 'error', request_id: 'req_nobody', error: 'No such request.' } });
  /* It reads its input in order: once it answers a request written after that answer, it has read the answer too. */
  write(s.child, { type: 'control_request', request_id: 'init_1', request: { subtype: 'initialize' } });
  await s.next((m) => m.type === 'control_response' && m.response.request_id === 'init_1');
  const got = lines(`${s.log}.answers`).map(({ at, pid, ...rest }) => rest);
  assert.deepStrictEqual(got, [
    { request: asked.request_id, asked: { subtype: 'can_use_tool', tool: 'Bash', toolUseId: asked.request.tool_use_id }, outcome: 'success', behavior: 'allow', updatedInput: true },
    { request: 'req_nobody', asked: null, outcome: 'error', error: 'No such request.' },
  ]);
  s.child.stdin.end();
});

test('a request an interrupt withdraws is a line with outcome withdrawn, and without a log there is no answers file', async (t) => {
  const s = start(t);
  write(s.child, user('[turn:claude-command-cap] tall=20'));
  const asked = await s.next(asks);
  write(s.child, { type: 'control_request', request_id: 'stop_1', request: { subtype: 'interrupt' } });
  await s.next((m) => m.type === 'control_cancel_request' && m.request_id === asked.request_id);
  const got = lines(`${s.log}.answers`).map(({ at, pid, ...rest }) => rest);
  assert.deepStrictEqual(got, [{ request: asked.request_id, asked: { subtype: 'can_use_tool', tool: 'Bash', toolUseId: asked.request.tool_use_id }, outcome: 'withdrawn' }]);
  s.child.stdin.end();

  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stand-in-answers-none-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env };
  delete env.CLAUDE_STAND_IN_LOG;
  const bare = cp.spawn(process.execPath, [STAND_IN, '--input-format', 'stream-json', '--output-format', 'stream-json'], { cwd: dir, env, stdio: ['pipe', 'pipe', 'ignore'] });
  t.after(() => bare.kill());
  let out = '';
  bare.stdout.setEncoding('utf8');
  const ended = new Promise((resolve) => bare.stdout.on('data', (d) => { out += d; if (out.includes('"control_request"')) resolve(); }));
  write(bare, user('[turn:claude-command-cap] tall=20'));
  await ended;
  const id = JSON.parse(out.split('\n').find((l) => l.includes('"can_use_tool"'))).request_id;
  write(bare, answered(id, { behavior: 'deny', message: 'No.', interrupt: true }));
  bare.stdin.end();
  await new Promise((resolve) => bare.on('exit', resolve));
  assert.deepStrictEqual(fs.readdirSync(dir), [], 'nothing is written where it runs');
});
