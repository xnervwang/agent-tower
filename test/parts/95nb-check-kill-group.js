// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A part that sends a signal to pid 0, as one does when a pid it waited for never came and stayed 0, would signal the
 * whole process group of the run: the shards, the run that started them and what started it. test/check.js makes
 * such a call throw in the part, which then fails, while signal 0, which only asks whether processes exist, goes
 * through. Checked with test/check.js copied into a stand-in repository and run in a process group of its own, so
 * that a run without that guard ends only itself.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const repo = tmp('check-kill-group-repo');
  for (const d of ['test/parts', 'test/lib', 'shared/plugin/hooks']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'check.js'), path.join(repo, 'test', 'check.js'));
  for (const f of fs.readdirSync(path.join(root, 'test', 'lib'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
  }
  fs.copyFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.js'), path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.js'));
  fs.writeFileSync(path.join(repo, 'test', 'parts', 'a-kills.js'), `'use strict';
module.exports = ({ ok, bad }) => {
  const pid = 0;
  try { process.kill(pid, 'SIGTERM'); bad('SIGTERM to pid 0 was sent'); } catch (e) { ok('refused: ' + e.message); }
  try { process.kill(pid); bad('the default signal to pid 0 was sent'); } catch (e) { ok('refused: ' + e.message); }
  try { process.kill(pid, 0); ok('signal 0 goes through'); } catch (e) { bad('signal 0: ' + e.message); }
};
`);
  const env = { ...process.env };
  delete env.AGENT_TOWER_CHECK_SHARDS;
  const child = cp.spawn(process.execPath, [path.join(repo, 'test', 'check.js'), '--parts', 'a-kills'], { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  child.stdout.on('data', (b) => { text += b; });
  child.stderr.on('data', (b) => { text += b; });
  const timer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch (_) { /* gone */ } }, 60000);
  const [code, signal] = await new Promise((res) => child.on('close', (c, s) => res([c, s])));
  clearTimeout(timer);
  const lines = text.split('\n').filter((l) => /^ {2}(ok|FAIL) /.test(l)).map((l) => l.trim().replace(/: process\.kill.*$/, ''));
  eq([signal, lines], [null, ['ok    refused', 'ok    refused', 'ok    signal 0 goes through']],
    'a signal to pid 0 from a part throws in it and the run goes on; signal 0 goes through');
  eq([code, /would signal this test run's own process group/.test(text)], [0, true], 'the error says why');
};
