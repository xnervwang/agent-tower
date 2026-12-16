// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The stand-in claude program started slow (helper/claude-stand-in.js CLAUDE_STAND_IN_START_MS), as lib/b44-earlysend.js
   starts it: it answers nothing, initialize included, until that time has passed, and a message the Claude Code engine
   (src/engines/claude/) is given meanwhile still reaches it and plays its turn. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const { TURN } = require(STAND_IN);
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'claude', 'index.js'));

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `b44-stand-in-${name}-`)));
const START_MS = 800;

test('started slow, the stand-in answers initialize only once its start time has passed', async () => {
  const child = cp.spawn(process.execPath, [STAND_IN, '--input-format', 'stream-json', '--output-format', 'stream-json'],
    { env: { ...process.env, CLAUDE_STAND_IN_START_MS: String(START_MS) }, stdio: ['pipe', 'pipe', 'ignore'] });
  const started = Date.now();
  const answered = new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      for (const line of buf.split('\n').slice(0, -1)) {
        let m;
        try { m = JSON.parse(line); } catch (_) { continue; }
        if (m.type === 'control_response') resolve({ m, after: Date.now() - started });
      }
      buf = buf.slice(buf.lastIndexOf('\n') + 1);
    });
    child.on('exit', () => reject(new Error('the stand-in exited without answering')));
  });
  child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: 'req_1', request: { subtype: 'initialize' } })}\n`);
  const { m, after } = await answered;
  child.stdin.end();
  assert.strictEqual(m.response.subtype, 'success');
  assert.strictEqual(m.response.request_id, 'req_1');
  assert.ok(after >= START_MS - 50, `answered ${after} ms after it started`);
});

test('a message the engine is given while the stand-in has not started reading reaches it and plays its turn', async (t) => {
  const cwd = tmp('cwd');
  fs.writeFileSync(path.join(cwd, TURN.read.file), `${TURN.read.content}\n`);
  const log = path.join(tmp('log'), 'stand-in.jsonl');
  const channels = () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_START_MS: String(START_MS) } }];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('storage'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => engine.dispose());
  const c = await engine.createSession(cwd, {});
  const end = await Promise.race([c.send('Sent before the program reads.'),
    new Promise((_, reject) => { const x = setTimeout(() => reject(new Error('the turn did not end in 30 s')), 30000); x.unref(); })]);
  const read = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => 'received' in l).map((l) => l.received);
  assert.deepStrictEqual(read, ['Sent before the program reads.']);
  assert.deepStrictEqual([end.type, end.reason], ['turnEnd', 'endTurn']);
});
