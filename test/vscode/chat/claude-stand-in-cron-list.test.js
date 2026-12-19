// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The stand-in claude program's answer to initialize (helper/claude-stand-in.js) with CLAUDE_STAND_IN_CRON_LIST, as
   lib/claude-stopped-timers.js starts it: while the file it names exists, the answer lists what the file holds as the
   prompts of its session that the program took up (work_in_flight.session_cron_list), as Claude Code 2.1.351 and later
   do; without the file, and without the variable, the answer has no work_in_flight, as before. The ids and words are
   made up. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `stand-in-cron-list-${name}-`)));

/* The stand-in's answer to initialize, started with `env` added to its environment. */
function initialize(env) {
  const child = cp.spawn(process.execPath, [STAND_IN, '--input-format', 'stream-json', '--output-format', 'stream-json'],
    { env: { ...process.env, CLAUDE_STAND_IN_CRON_LIST: '', ...env }, stdio: ['pipe', 'pipe', 'ignore'] });
  return new Promise((resolve, reject) => {
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      for (const line of buf.split('\n').slice(0, -1)) {
        let m;
        try { m = JSON.parse(line); } catch (_) { continue; }
        if (m.type === 'control_response' && m.response && m.response.request_id === 'req_1') { child.stdin.end(); resolve(m.response.response); }
      }
      buf = buf.slice(buf.lastIndexOf('\n') + 1);
    });
    child.on('exit', () => reject(new Error('the stand-in exited without answering')));
    child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: 'req_1', request: { subtype: 'initialize' } })}\n`);
  });
}

const LIST = [{ id: 'c1d2e3f4', schedule: '*/15 * * * *', recurring: true, prompt: 'Water the plants', next_fire_at: 1800000000000.25 }];

test('with CLAUDE_STAND_IN_CRON_LIST naming a file that exists, the answer to initialize lists what it holds', async () => {
  const file = path.join(tmp('list'), 'cron-list.json');
  fs.writeFileSync(file, JSON.stringify(LIST));
  const r = await initialize({ CLAUDE_STAND_IN_CRON_LIST: file });
  assert.deepStrictEqual(r.work_in_flight, { background_tasks: 0, session_crons: 1, session_cron_list: LIST, busy: false });
});

test('without the file, and without the variable, the answer has no work_in_flight', async () => {
  const none = await initialize({});
  const missing = await initialize({ CLAUDE_STAND_IN_CRON_LIST: path.join(tmp('missing'), 'cron-list.json') });
  assert.deepStrictEqual([none.work_in_flight, missing.work_in_flight, typeof none.claude_code_version], [undefined, undefined, 'string']);
});
