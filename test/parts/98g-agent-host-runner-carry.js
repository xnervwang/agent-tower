// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Several programs in one runner process (runner.js carry, runners.js spawn): programs started together share one
 * process up to CARRY_MAX, each with its own environment, input, output, folder and exit; one that stops leaves the
 * others running; a later host takes each on by its folder as before and starts its own programs in a process of its
 * own; and a failure in the runner's work for one program stops that program alone.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks run on Linux and macOS here; the window test covers Windows'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, runnerDirs } = H('dirs.js');
  const { createRunners } = H('runners.js');
  const { CARRY_MAX } = H('runner.js');
  const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(30); } };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (_) { return false; } };
  const pidOf = (d, child) => { try { return JSON.parse(fs.readFileSync(runnerDirs(d, child.runnerId).meta, 'utf8')).pid; } catch (_) { return 0; } };
  const started = (child) => new Promise((r) => { child.once('spawn', () => r(true)); child.once('error', () => r(false)); });
  const reader = (child) => { const r = { text: '' }; child.stdout.on('data', (b) => { r.text += b.toString(); }); return r; };
  const ended = (child) => new Promise((r) => { if (child.exitCode !== null || child.signalCode) r(); else child.once('exit', () => r()); });

  const d = dirs(tmp('runner-carry'));
  const runners = createRunners({ d });
  const start = (name) => runners.spawn('sh', ['-c', 'echo "$NAME"; while read l; do echo "$NAME $l"; done'], { cwd: d.base, env: { ...process.env, NAME: name } });

  /* Three programs started at once. */
  const three = ['a', 'b', 'c'].map(start);
  const outs = three.map(reader);
  eq(await Promise.all(three.map(started)), [true, true, true], 'three programs started at once all start');
  const pids = three.map((c) => pidOf(d, c));
  eq([pids[0] > 0, new Set(pids).size, new Set(three.map((c) => c.pid)).size], [true, 1, 3], 'they share one runner process, each a program of its own');
  three.forEach((c, i) => c.stdin.write(`line${i}\n`));
  await until(() => outs.every((o, i) => o.text.includes(`line${i}`)));
  eq(outs.map((o) => o.text), ['a\na line0\n', 'b\nb line1\n', 'c\nc line2\n'], 'each has its own environment, input and output');

  /* One stops; the others go on. */
  three[1].stdin.end();
  await ended(three[1]);
  eq([three[1].exitCode, alive(pids[0]), three[0].exitCode, three[2].exitCode], [0, true, null, null], 'one program ending leaves the process and the others running');
  three[0].stdin.write('more\n');
  await until(() => outs[0].text.includes('a more'));
  eq(outs[0].text.endsWith('a more\n'), true, 'and the others are still read and written');

  /* Past CARRY_MAX, another process. */
  const more = Array.from({ length: CARRY_MAX }, (_, i) => start(`m${i}`));
  eq((await Promise.all(more.map(started))).every(Boolean), true, `${CARRY_MAX} more programs start`);
  const counts = {};
  for (const c of [three[0], three[2], ...more]) { const p = pidOf(d, c); counts[p] = (counts[p] || 0) + 1; }
  eq(Object.values(counts).sort((x, y) => y - x), [CARRY_MAX, 2], `no process holds more than ${CARRY_MAX} programs`);

  /* A later host takes each program on by its folder, and starts its own in a process of its own. */
  for (const c of [three[0], three[2]]) c.checkpoint({ engine: 'test', name: 'kept' });
  for (const c of [three[0], three[2], ...more]) c.detach();
  const later = createRunners({ d });
  const found = await later.inventory();
  eq(found.map((f) => f.child.kept.name), ['kept', 'kept'], 'the later host finds the two programs checkpointed');
  const back = found.map((f) => { const r = reader(f.child); f.child.follow(0); return r; });
  await until(() => back.every((r) => r.text.length > 0));
  eq(back.map((r) => r.text.split('\n')[0]).sort(), ['a', 'c'], 'and reads each one\'s own output again');
  const own = later.spawn('sh', ['-c', 'echo own; cat'], { cwd: d.base, env: process.env });
  eq(await started(own), true, 'the later host starts a program of its own');
  eq(pids.includes(pidOf(d, own)), false, 'in a process of its own, not one an earlier host started');

  /* A failure in the runner's work for one program stops that one alone: here its output cannot be read back. */
  const x = later.spawn('sh', ['-c', 'echo x; cat'], { cwd: d.base, env: process.env });
  const y = later.spawn('sh', ['-c', 'echo y; cat'], { cwd: d.base, env: process.env });
  const yo = reader(y);
  await Promise.all([started(x), started(y)]);
  eq(pidOf(d, x) === pidOf(d, own) && pidOf(d, y) === pidOf(d, own), true, 'two more programs join the later host\'s process');
  if (typeof process.getuid === 'function' && process.getuid() === 0) note('a file made unreadable is still read as root: the failure check is left out');
  else {
    const rx = runnerDirs(d, x.runnerId);
    const seg = path.join(rx.dir, 'out-0.log');
    await until(() => fs.existsSync(seg) && fs.statSync(seg).size > 0);
    fs.chmodSync(seg, 0);
    const { connectRunner } = H('runners.js');
    /* A connection of the check's own has the runner read the segment back. The host's own follow may come to it
       first, and then the program is stopped, and may be gone, before this connection is made. */
    let conn = null;
    try { conn = await connectRunner(JSON.parse(fs.readFileSync(rx.meta, 'utf8')).socket, fs.readFileSync(rx.key, 'utf8').trim()); } catch (_) { conn = null; }
    if (conn) conn.send({ t: 'follow', from: 0 });
    await until(() => x.exitCode !== null || !!x.signalCode, 10000);
    if (conn) conn.sock.end();
    y.stdin.write('still\n');
    await until(() => yo.text.includes('still'));
    eq([x.exitCode !== null || !!x.signalCode, alive(pidOf(d, own)), yo.text], [true, true, 'y\nstill\n'],
      'the program whose output could not be read back stops, and the process and the program beside it go on');

    /* The same failure on the follow of the host that holds the program, before it has read anything: a later host
       takes the program on, and its output is made unreadable before it asks for it. */
    const d2 = dirs(tmp('runner-unreadable'));
    const first = createRunners({ d: d2 });
    const z = first.spawn('sh', ['-c', 'echo z; cat'], { cwd: d2.base, env: process.env });
    const zo = reader(z);
    eq(await started(z), true, 'a program to be taken on starts');
    const zpid = pidOf(d2, z);
    /* Its host has read its output, so that its own follow is over before the segment is made unreadable. */
    await until(() => zo.text === 'z\n');
    const segz = path.join(runnerDirs(d2, z.runnerId).dir, 'out-0.log');
    z.checkpoint({ engine: 'test', name: 'z' });
    z.detach();
    fs.chmodSync(segz, 0);
    const next = createRunners({ d: d2 });
    const taken = (await next.inventory()).map((f) => f.child);
    eq(taken.map((c) => c.kept.name), ['z'], 'a later host takes it on');
    const gaps = [];
    const zEnded = () => taken.every((c) => c.exitCode !== null || !!c.signalCode);
    for (const c of taken) { c.on('gap', (g) => gaps.push(g)); c.follow(0); }
    await until(zEnded, 10000);
    eq([zEnded(), gaps], [true, [{ from: 0, at: 2 }]],
      'a host whose follow cannot read the output back is told it is not kept, and has the exit of the program it stops');
    await until(() => fs.readdirSync(d2.runners).length === 0 && !alive(zpid), 15000);
    eq([fs.readdirSync(d2.runners), alive(zpid)], [[], false], 'and its runner, released, is gone with its folder');
  }

  await later.stopAll({ waitMs: 5000 });
  await until(() => fs.readdirSync(d.runners).length === 0, 15000);
  /* A folder still there is named with what it says of itself: whether its program's exit was written (exit.json) and
     whether the runner process that holds it is still running. */
  const left = (dir) => fs.readdirSync(dir).map((id) => {
    let pid = 0;
    try { pid = JSON.parse(fs.readFileSync(path.join(dir, id, 'runner.json'), 'utf8')).pid; } catch (_) { pid = 0; }
    return `${id} exit=${fs.existsSync(path.join(dir, id, 'exit.json'))} runner=${pid ? alive(pid) : 'unknown'}`;
  });
  eq(left(d.runners), [], 'once every program is stopped, no runner folder is left');
};
