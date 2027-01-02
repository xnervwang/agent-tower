// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The V8 flags the unit test runners give their Node processes (test/lib/v8-flags.js). --no-concurrent-recompilation
 * leaves this Node with no background compiles, so no compiler thread shares the main thread's rwlock that glibc
 * before 2.30 can leave both waiting on for good. test/check.js, copied into a stand-in repository with two stand-in
 * parts, gives it to each of its shards once, whether or not the run that started them had it; test/parts/97-chat.js,
 * run in a stand-in repository with one test file, gives it to that file's process.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const FLAG = '--no-concurrent-recompilation';

module.exports = async ({ eq, tmp, root }) => {
  const { FLAGS, withFlags } = require('../lib/v8-flags');
  eq(FLAGS.includes(FLAG), true, `the unit test runners' Node processes are given ${FLAG}`);
  const asks = (flags) => cp.spawnSync(process.execPath, [...flags, '--allow-natives-syntax', '-p', '%IsConcurrentRecompilationSupported()'], { encoding: 'utf8', timeout: 30000 });
  const off = asks(withFlags([]));
  const on = asks([]);
  const answers = [off.status, off.stdout.trim(), on.stdout.trim()];
  eq(answers, [0, 'false', 'true'], `with the flags this Node starts and compiles nothing in the background, which without them it does${
    answers[0] === 0 ? '' : `: ${off.stderr.trim().slice(-400)}`}`);
  shards({ eq, tmp, root });
  await chatFiles({ eq, tmp, root });
};

/* test/check.js in a stand-in repository, a whole run split over two shards, each part saying its process's Node flags. */
function shards({ eq, tmp, root }) {
  const repo = tmp('v8-flags-check-repo');
  for (const d of ['test/parts', 'test/lib', 'shared/plugin/hooks']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'check.js'), path.join(repo, 'test', 'check.js'));
  for (const f of fs.readdirSync(path.join(root, 'test', 'lib'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
  }
  fs.copyFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.js'), path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.js'));
  for (const name of ['a-flags', 'b-flags']) {
    fs.writeFileSync(path.join(repo, 'test', 'parts', `${name}.js`),
      "'use strict';\nmodule.exports = ({ ok }) => { ok(`pid ${process.pid} flags ${JSON.stringify(process.execArgv)}`); };\n");
  }
  const env = { ...process.env };
  delete env.AGENT_TOWER_CHECK_SHARDS;
  const said = (flags) => {
    const r = cp.spawnSync(process.execPath, [...flags, path.join(repo, 'test', 'check.js'), '--shards', '2'], { encoding: 'utf8', env, timeout: 60000 });
    const seen = [...String(r.stdout).matchAll(/^ {2}ok {4}pid (\d+) flags (\[.*\])$/gm)].map((m) => ({ pid: Number(m[1]), flags: JSON.parse(m[2]) }));
    return { r, seen };
  };
  for (const flags of [[], [FLAG]]) {
    const { r, seen } = said(flags);
    const got = [r.status, seen.length, new Set(seen.map((s) => s.pid)).size, seen.map((s) => s.flags.filter((f) => f === FLAG).length)];
    const fine = JSON.stringify(got) === JSON.stringify([0, 2, 2, [1, 1]]);
    eq(got, [0, 2, 2, [1, 1]], `each shard of a split run ${flags.length ? 'started with' : 'started without'} ${FLAG} has it once${
      fine ? '' : `: ${JSON.stringify(seen)} ${String(r.stdout).slice(-400)} ${String(r.stderr).slice(-400)}`}`);
  }
}

/* test/parts/97-chat.js in a stand-in repository with one test file, which writes its process's Node flags down. */
async function chatFiles({ eq, tmp, root }) {
  const repo = tmp('v8-flags-chat-repo');
  for (const d of ['test/parts', 'test/lib', 'chat/test', 'test/vscode/chat']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'parts', '97-chat.js'), path.join(repo, 'test', 'parts', '97-chat.js'));
  for (const f of ['file-limits.js', 'file-limits-preload.js', 'file-limits-reporter.js', 'v8-flags.js']) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
  /* The readings of made-up /proc folders that the real preload moves into the test files' processes have no part here. */
  fs.writeFileSync(path.join(repo, 'test', 'lib', 'scan-here-preload.js'), "'use strict';\n");
  fs.writeFileSync(path.join(repo, 'chat', 'test', 'flags.test.js'), `const test = require('node:test');
test('writes its flags down', () => { require('fs').writeFileSync(process.env.V8_FLAGS_OUT, JSON.stringify(process.execArgv)); });
`);
  const out = path.join(tmp('v8-flags-chat-out'), 'flags.json');
  const saved = process.env.V8_FLAGS_OUT;
  process.env.V8_FLAGS_OUT = out;
  const said = { ok: [], bad: [], note: [] };
  const harness = { ok: (m) => said.ok.push(m), bad: (m) => said.bad.push(m), note: (m) => said.note.push(m), root: repo,
    tmp: (name) => fs.mkdtempSync(path.join(tmp('v8-flags-chat-run'), `${name}-`)) };
  try {
    await require(path.join(repo, 'test', 'parts', '97-chat.js'))(harness);
  } finally {
    if (saved === undefined) delete process.env.V8_FLAGS_OUT; else process.env.V8_FLAGS_OUT = saved;
  }
  const flags = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
  const has = Array.isArray(flags) && flags.includes(FLAG);
  eq([said.bad, said.ok, has], [[], ['1 of 1 chat unit tests passed, in 1 files'], true],
    `the process of each chat test file 97-chat runs has ${FLAG}${has ? '' : `: ${JSON.stringify(flags)}`}`);
}
