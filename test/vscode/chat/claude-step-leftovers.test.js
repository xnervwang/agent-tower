// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What one step of the chat window test (run.js) can leave to the next, and how the steps keep from it
   (lib/claude-step-leftovers.js): the stand-in claude program taking messages late (helper/claude-stand-in.js
   CLAUDE_STAND_IN_TAKE_AFTER), readIn() of lib/t1-menu.js waiting for the program's read, and the steps' sources, which
   check a message the program read only through readIn() and find a file's tabs and documents by
   vscode.Uri.file(path).fsPath, run.js's own steps as well. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const LIB = path.join(__dirname, 'lib');
const { kit } = require(path.join(LIB, 't1-menu.js'));

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `step-leftovers-${name}-`)));
const lines = (file) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
const user = (text) => `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })}\n`;
const ask = (id) => `${JSON.stringify({ type: 'control_request', request_id: id, request: { subtype: 'initialize' } })}\n`;

test('with CLAUDE_STAND_IN_TAKE_AFTER the stand-in takes a message only once that file exists, then plays it', async (t) => {
  const dir = tmp('take');
  const log = path.join(dir, 'stand-in.jsonl');
  const gate = path.join(dir, 'take');
  const child = cp.spawn(process.execPath, [STAND_IN, '--input-format', 'stream-json', '--output-format', 'stream-json'],
    { env: { ...process.env, CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_TAKE_AFTER: gate }, stdio: ['pipe', 'pipe', 'ignore'] });
  t.after(() => child.kill());
  /* Each line it writes, and a promise of the first one `ok` takes. */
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

  child.stdin.write(user('Reply with the single word LATE.'));
  /* It reads its input in order: once it answers a request written after the message, it has read the message too. */
  child.stdin.write(ask('req_1'));
  await next((m) => m.type === 'control_response' && m.response.request_id === 'req_1');
  assert.deepStrictEqual(lines(log).filter((l) => 'received' in l), [], 'nothing is recorded while the file is not there');
  assert.ok(!seen.some((m) => m.type === 'result'), 'and no turn is played');

  fs.writeFileSync(gate, '');
  const result = await next((m) => m.type === 'result');
  assert.strictEqual(result.result, 'LATE');
  assert.deepStrictEqual(lines(log).filter((l) => 'received' in l).map((l) => l.received), ['Reply with the single word LATE.']);

  /* With the file there, the next message is taken as it comes. */
  child.stdin.write(user('Reply with the single word NOW.'));
  const second = await next((m) => m.type === 'result' && m.result === 'NOW');
  assert.strictEqual(second.result, 'NOW');
  assert.deepStrictEqual(lines(log).filter((l) => 'received' in l).map((l) => l.received), ['Reply with the single word LATE.', 'Reply with the single word NOW.']);
  child.stdin.end();
});

test("readIn() reads the stand-in's log again until a message it takes is there, and gives null when none comes", async () => {
  const log = path.join(tmp('read'), 'stand-in.jsonl');
  fs.writeFileSync(log, `${JSON.stringify({ pid: 1, args: ['--input-format'] })}\n`);
  /* An until() that tries `test` up to `times` times, the message written to the log after the first try. */
  const tries = (times, write) => async (testIt) => {
    for (let i = 0; i < times; i++) {
      const v = await testIt();
      if (v) return v;
      if (i === 0 && write) fs.appendFileSync(log, `${JSON.stringify({ pid: 1, received: write })}\n`);
    }
    return null;
  };
  const k = kit({ page: {}, call: async () => null, until: tries(3, '[turn:x] Go.') });
  assert.deepStrictEqual(await k.readIn(log, (w) => w.startsWith('[turn:x]')), ['[turn:x] Go.']);
  const none = kit({ page: {}, call: async () => null, until: tries(3, null) });
  assert.strictEqual(await none.readIn(log, (w) => w.startsWith('[turn:y]')), null);
});

const sources = () => fs.readdirSync(LIB).filter((n) => n.endsWith('.js')).map((n) => [n, fs.readFileSync(path.join(LIB, n), 'utf8')]);

test('no step checks what the stand-in read right after send(), before the program has had time to read it', () => {
  /* send() resolves once the page draws the message, which comes before the program reads it. */
  const at = sources().flatMap(([n, s]) => s.split('\n').map((l, i) => [n, i + 1, l])).filter(([, , l]) => /check\(\s*went\w*\s*&&\s*sentIn\(/.test(l))
    .map(([n, i]) => `${n}:${i}`);
  assert.deepStrictEqual(at, []);
});

test("no step finds an editor's tab by comparing its fsPath with a path as the step gives it", () => {
  /* fsPath has a Windows drive letter in lower case, a path from path.join() keeps the case it was given. The steps
     run.js has itself, and their files in steps/, count too. */
  const steps = fs.readdirSync(path.join(__dirname, 'steps')).filter((n) => n.endsWith('.js')).map((n) => [`steps/${n}`, fs.readFileSync(path.join(__dirname, 'steps', n), 'utf8')]);
  const at = [...sources(), ...steps, ['run.js', fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8')]].flatMap(([n, s]) => s.split('\n').map((l, i) => [n, i + 1, l])).filter(([, , l]) => /\.fsPath\s*===\s*arg\b/.test(l))
    .map(([n, i]) => `${n}:${i}`);
  assert.deepStrictEqual(at, []);
});
