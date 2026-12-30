// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/check.js's time limits, in a stand-in repository whose parts do not end. A whole run splits its parts over
 * shards and prints a part's lines only once the part ends, so a part that never ends is never printed, and before
 * these limits its run never reached its summary either: the run's last printed part was the last one to end, not the
 * one it waited for. Now, with AGENT_TOWER_CHECK_PART_SECONDS as the limit of one part:
 *
 *   a part whose promise never settles     FAIL under its own name once its limit is up, and its shard stops there
 *   a part that blocks its process's thread the shard's process cannot report it; the run ends that process a little
 *                                           after the limit and says so under the part
 *   a shard whose output a process it       the run does not wait for that process: it says the shard's output was
 *   started still holds after it exited     still open, and on Linux which process held it
 *
 * and the run reaches its summary line, with annotations under the parts that did not end. A run of one part by name
 * reports it the same way. Each stand-in that does not end ends itself after a minute, so the old runner, which waited
 * for them, still comes back.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const repo = tmp('check-limits-repo');
  for (const d of ['test/parts', 'test/lib', 'shared/plugin/hooks']) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'check.js'), path.join(repo, 'test', 'check.js'));
  for (const f of fs.readdirSync(path.join(root, 'test', 'lib'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
  }
  fs.copyFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.js'), path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.js'));
  const holderFile = path.join(tmp('check-limits-holder'), 'pid');
  /* The process c-holds starts gets neither the run's environment nor a folder in its scratch folder: a process that
     shows those is the run's own, which the run stops once the part that started it ends (test/lib/reaper.js), and
     this one stands for a process the run cannot tell for its own. */
  const parts = {
    'a-hangs': "module.exports = () => { setInterval(() => {}, 1000); setTimeout(() => process.exit(9), 60000); return new Promise(() => {}); };",
    'b-blocks': "module.exports = () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60000); process.exit(9); };",
    'c-holds': "module.exports = ({ ok }) => {\n"
      + "  const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: ['ignore', 'inherit', 'ignore'], env: {}, cwd: '/' });\n"
      + "  c.unref();\n  require('fs').writeFileSync(process.env.HOLDER_PID_FILE, String(c.pid));\n  ok('c is fine');\n};",
    'd-fine': "module.exports = ({ ok }) => { ok('d is fine'); };",
    'e-after': "module.exports = ({ ok }) => { ok('e ran'); };",
    'f-after': "module.exports = ({ ok }) => { ok('f ran'); };",
  };
  for (const [name, body] of Object.entries(parts)) fs.writeFileSync(path.join(repo, 'test', 'parts', `${name}.js`), `'use strict';\n${body}\n`);
  const env = { ...process.env, AGENT_TOWER_CHECK_PART_SECONDS: '2', HOLDER_PID_FILE: holderFile };
  delete env.AGENT_TOWER_CHECK_SHARDS;
  const check = (...args) => {
    const t0 = Date.now();
    const r = cp.spawnSync(process.execPath, [path.join(repo, 'test', 'check.js'), ...args], { encoding: 'utf8', env, timeout: 150000, killSignal: 'SIGKILL' });
    return { ...r, seconds: (Date.now() - t0) / 1000 };
  };
  const blocks = (text) => {
    const out = {};
    let at = null;
    for (const line of String(text).split('\n')) {
      const h = /^── (.+)$/.exec(line);
      if (h) { at = h[1]; out[at] = out[at] || []; continue; }
      if (at && line.trim()) out[at].push(line);
    }
    return out;
  };
  const fails = (lines) => (lines || []).filter((l) => /^ {2}FAIL {2}/.test(l)).map((l) => l.replace(/^ {2}FAIL {2}/, ''));

  const plan = check('--plan');
  eq(plan.stdout.split('\n').filter((l) => /^ {2}shard \d\/\d:/.test(l)).map((l) => l.replace(/:.*?: /, ': ')),
    ['  shard 1/4: a-hangs e-after', '  shard 2/4: b-blocks f-after', '  shard 3/4: c-holds', '  shard 4/4: d-fine'],
    'set up: the six stand-in parts go over four shards by count');

  try {
    const whole = check();
    const b = blocks(whole.stdout);
    const summary = whole.stdout.split('\n').filter((l) => /^\d+ passed, \d+ failed, \d+ could not run here$/.test(l));
    eq([whole.status, summary.length, whole.seconds < 40], [1, 1, true],
      `a whole run with parts that do not end comes to its summary line well before they would end themselves (in ${Math.round(whole.seconds)} s)`);
    eq(fails(b['a-hangs']), ['a-hangs did not end within 2 s, so its run stops here; its process still had going: 2 Timeout; the parts after it did not run: e-after'],
      'a part whose promise never settles fails under its own name once its time limit is up, with what its process still had going, and its shard runs nothing after it');
    eq(fails(b['b-blocks']).map((l) => l.replace(/after \d+ s/, 'after N s')),
      ['shard 2/4 was stopped in this part after N s: it had not ended within its time limit of 2 s, and the shard\'s process, whose thread it blocks, could not say so; '
        + 'the parts after it in the shard did not run: f-after'],
      'a part that blocks its process\'s thread is ended by the run a little after its limit, and named with what it kept from running');
    const held = fails(b.shards).filter((l) => /^shard 3\/4 /.test(l));
    const pid = fs.existsSync(holderFile) ? fs.readFileSync(holderFile, 'utf8').trim() : '';
    eq([held.length, /^shard 3\/4 exited, but its output was still open 2 s later: a process it started holds it/.test(held[0] || ''),
      process.platform !== 'linux' || new RegExp(`\\bpid ${pid} \\(\\S*node\\S* -e setTimeout`).test(held[0] || '')], [1, true, true],
    'a shard whose output a process it started still holds after it exited is not waited for: the run says so, and on Linux names that process');
    eq([b['d-fine'], b['c-holds']], [['  ok    d is fine'], ['  ok    c is fine']], 'the parts that end are printed as before');
    const { annotations } = require(path.join(root, 'test', 'lib', 'annotate.js'));
    const notes = annotations(whole.stdout, 'test/check.js', 'suite');
    eq([notes.some((n) => n.startsWith('::error title=test/check.js failed::a-hangs: a-hangs did not end')),
      notes.some((n) => n.startsWith('::error title=test/check.js failed::b-blocks: shard 2/4 was stopped in this part')),
      notes.some((n) => /^::error title=test\/check\.js failed::shards: shard 3\/4 exited/.test(n)), notes.some((n) => /title=test\/check\.js stopped/.test(n))],
    [true, true, true, false], 'the annotations name the parts that did not end, and the run is not one that stopped short of its summary');

    const one = check('a-hangs');
    eq([one.status, fails(blocks(one.stdout)['a-hangs']), /^0 passed, 1 failed, 0 could not run here$/m.test(one.stdout), one.seconds < 30],
      [1, ['a-hangs did not end within 2 s, so its run stops here; its process still had going: 2 Timeout'], true, true],
      'a run of that part by name, in its own process, reports it the same way and comes to its summary');
  } finally {
    const pid = fs.existsSync(holderFile) ? Number(fs.readFileSync(holderFile, 'utf8').trim()) : 0;
    if (pid > 0) { try { process.kill(pid); } catch (_) { /* ended */ } }
  }
};
