// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How much of its program's output a runner keeps, and how much a host knows of it before it reads any
 * (src/agent-host/runner.js, runners.js): a spawn's keepSegments goes into the program's spec, which a runner reads in
 * place of SEGMENTS_KEPT, up to SEGMENTS_MAX, and a spec without it, as an earlier host writes, keeps SEGMENTS_KEPT; and
 * a child gives outputSize, the bytes the runner has from its program, from the runner's ready line on, so that a host
 * taking a program on knows what it wrote while no host read it before it follows.
 */
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createRunners } = H('runners.js');
  const runner = H('runner.js');
  const until = async (f, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };

  /* ── keepSegments, from a spawn to the runner's spec ── */
  {
    eq([runner.segmentsKept({}), runner.segmentsKept({ keepSegments: 8 }), runner.segmentsKept({ keepSegments: 10000 }), runner.segmentsKept({ keepSegments: 0 }),
      runner.segmentsKept({ keepSegments: '8' }), runner.segmentsKept({ keepSegments: 2.5 })], [runner.SEGMENTS_KEPT, 8, runner.SEGMENTS_MAX, runner.SEGMENTS_KEPT, runner.SEGMENTS_KEPT, runner.SEGMENTS_KEPT],
    'a runner keeps the segments a spec asks for, up to its most, and its own number for a spec that asks for none or not a whole number above 0');
    const specs = [];
    const rd = dirs(tmp('runner-kept-spec'));
    const spawnProcess = (node, args) => {
      specs.push(JSON.parse(Buffer.from(String(args[2]), 'base64').toString('utf8')));
      const p = new EventEmitter();
      p.unref = () => {};
      setImmediate(() => p.emit('error', new Error('not started here')));
      return p;
    };
    const runners = createRunners({ d: rd, spawnProcess, startMs: 50 });
    for (const keep of [8, undefined, 0, 'x']) {
      const c = runners.spawn(process.execPath, ['-e', ''], { cwd: rd.base, env: process.env, ...(keep === undefined ? {} : { keepSegments: keep }) });
      await new Promise((r) => { c.once('exit', r); c.once('error', () => {}); });
    }
    eq(specs.map((x) => ('keepSegments' in x ? x.keepSegments : '-')), [8, '-', '-', '-'], 'a spawn\'s keepSegments goes into the program\'s spec when it is a whole number above 0, and nothing goes otherwise');
    eq(Object.keys(specs[1]).sort(), ['args', 'command', 'cwd', 'id'], 'a spec with none is the spec a runner from before it reads');
  }

  /* ── outputSize ── */
  if (process.platform === 'win32') { note('the runner checks run on Linux and macOS here; the window test covers Windows'); return; }
  {
    const rd = dirs(tmp('runner-kept-size'));
    const runners = createRunners({ d: rd });
    const prog = path.join(rd.base, 'writes.js');
    fs.writeFileSync(prog, "'use strict';\nprocess.stdout.write('x'.repeat(5000));\nprocess.stdin.resume();\nprocess.stdin.on('end', () => process.exit(0));\n");
    const child = runners.spawn(process.execPath, [prog], { cwd: rd.base, env: process.env });
    let got = 0;
    child.stdout.on('data', (b) => { got += b.length; });
    await until(() => got >= 5000);
    eq([got, child.outputSize], [5000, 5000], 'the child that started the program counts the bytes it has read of its output');
    child.checkpoint({ engine: 'check' });
    child.detach();
    const next = createRunners({ d: rd });
    const left = await next.inventory();
    const taken = left[0] && left[0].child;
    eq([left.length, taken && taken.outputSize, taken && taken.following], [1, 5000, false], 'a host that takes the program on knows how much it wrote before it reads any of it');
    if (taken) {
      taken.stop(500);
      await until(() => taken.exitCode !== null || !!taken.signalCode, 8000);
    }
  }
};
