// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The runner (src/agent-host/runner.js) keeps what its program wrote to standard error before a host followed it, and
 * the first host to follow gets that before the rest: what a program says as it starts reaches the host's log. A host
 * that follows later gets only what comes after.
 */
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks run on Linux and macOS here; the window test covers Windows'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createRunners } = H('runners.js');
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };
  const rd = dirs(tmp('runner-stderr'));
  const runners = createRunners({ d: rd });
  const child = runners.spawn('sh', ['-c', 'echo first words >&2; echo more words >&2; read l; echo "after $l" >&2; echo done'], { cwd: rd.base, env: process.env });
  let err = '';
  let out = '';
  child.stderr.on('data', (b) => { err += b; });
  child.stdout.on('data', (b) => { out += b; });
  const exit = new Promise((r) => child.on('exit', (code) => r(code)));
  await until(() => err.includes('more words'), 5000);
  child.stdin.write('go\n');
  child.stdin.end();
  eq(await exit, 0, 'the program ends once its input closes');
  await until(() => out.includes('done'), 3000);
  eq(err.split('\n').filter(Boolean), ['first words', 'more words', 'after go'], 'what it wrote to standard error as it started comes first, once, then what came later');
};
