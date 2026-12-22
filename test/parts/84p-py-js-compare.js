// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * shared/plugin/hooks/pycompat.js gives what Python gave (the expected values below are Python's own output), and the
 * cases of test/py-js/cases/ find the Python and Node forms of the plugin's modules agreeing, where a Python is at hand.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, note }) => {
  const say = typeof note === 'function' ? note : () => {};
  const P = require(path.join(root, 'shared', 'plugin', 'hooks', 'pycompat.js'));
  eq(P.json_dumps({ a: '中文é', b: [1, 2.5, {}], c: [], d: null, e: true, 'f"': 'x\\y\n\u007f' }),
    '{"a": "\\u4e2d\\u6587\\u00e9", "b": [1, 2.5, {}], "c": [], "d": null, "e": true, "f\\"": "x\\\\y\\n\\u007f"}', 'json_dumps as json.dumps(value)');
  eq(P.json_dumps({ a: '中文', b: [1, { x: [] }] }, { indent: 1, ensure_ascii: false }),
    '{\n "a": "中文",\n "b": [\n  1,\n  {\n   "x": []\n  }\n ]\n}', 'json_dumps as json.dumps(value, indent=1, ensure_ascii=False)');
  eq(P.json_dumps({ z: 1, a: [1e-7, 1e21, 0.1] }, { sort_keys: true, indent: 2 }),
    '{\n  "a": [\n    1e-07,\n    1e+21,\n    0.1\n  ],\n  "z": 1\n}', 'json_dumps with sort_keys, and floats written as Python writes them');
  eq(P.json_dumps('😀'), '"\\ud83d\\ude00"', 'a character past U+FFFF as a pair of escapes');
  eq(P.json_dumps([P.py_float(2), P.py_float(0.5), P.py_float(1e-7), P.py_float(1e16), P.py_float(123456789012345680), P.py_float(-0.0001), 3]),
    '[2.0, 0.5, 1e-07, 1e+16, 1.2345678901234568e+17, -0.0001, 3]', 'a float Python kept, given as py_float(), written as Python wrote it');
  eq(P.json_dumps([P.py_float(0), P.py_float(-0), -0, 0]), '[0.0, -0.0, 0, 0]', 'zero and minus zero as a float Python kept, and as an int');
  eq(P.json_dumps([0.00005, -0.00012345, 0.0001, 1e-7, 2.5, 1e21]), '[5e-05, -0.00012345, 0.0001, 1e-07, 2.5, 1e+21]', 'a number with a fraction written as Python writes a float, in exponent form below 1e-4');
  const re = /ab+/;
  eq([!!P.match(re, 'abbx'), !!P.match(re, 'xab'), !!P.fullmatch(re, 'abb'), !!P.fullmatch(re, 'abbx'), !!P.search(re, 'xabx')],
    [true, false, true, false, true], 're.match, re.fullmatch and re.search');
  eq([P.shlex_quote(''), P.shlex_quote('a-b/c.d'), P.shlex_quote("it's"), P.shlex_quote('a b')], ["''", 'a-b/c.d', "'it'\"'\"'s'", "'a b'"], 'shlex.quote');
  eq(P.isoformat(Date.UTC(2026, 0, 2, 3, 4, 5, 678)), '2026-01-02T03:04:05+00:00', 'isoformat in seconds, with +00:00');
  eq(P.isoformat(Date.UTC(2026, 0, 2, 3, 4, 5, 678), { timespec: 'microseconds' }), '2026-01-02T03:04:05.678000+00:00', 'isoformat in microseconds');

  const python = process.env.PYTHON || 'python3';
  const has = cp.spawnSync(python, ['--version'], { encoding: 'utf8' });
  if (has.error || has.status !== 0) { say(`no ${python} here: the Python and Node forms are not compared`); return; }
  const dir = path.join(root, 'test', 'py-js', 'cases');
  const cases = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f));
  /* The cases in four batches run side by side, each a process of its own that this one waits for without blocking, so
     that the run's guard against a part that stops answering does not end it while the cases take minutes. Each batch
     goes to compare.js in runs, one after another, whose command lines stay within COMMAND_CHARS: Windows starts no
     process whose command line is longer than 32,767 characters (spawn ENAMETOOLONG), and a quarter of the cases named
     by their full paths is longer than that. */
  const BATCHES = 4;
  const COMMAND_CHARS = 24000;
  const WINDOWS_COMMAND_CHARS = 32767;
  const compare = path.join(root, 'test', 'py-js', 'compare.js');
  /* A command line as Windows is given it: each word quoted, one space between them. */
  const commandChars = (words) => words.reduce((n, w) => n + w.length + 3, -1);
  let longest = 0;
  const once = (files) => new Promise((resolve) => {
    const words = [process.execPath, compare, ...files];
    longest = Math.max(longest, commandChars(words));
    let child;
    try { child = cp.spawn(words[0], words.slice(1), { env: { ...process.env, PYTHON: python } }); } catch (e) { resolve({ status: -1, stdout: '', stderr: e.message }); return; }
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => resolve({ status: -1, stdout, stderr: `${stderr}${e.message}` }));
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  /* `files` cut into runs, each as many as fit in one command line of at most COMMAND_CHARS. */
  const runsOf = (files) => {
    const out = [];
    let at = commandChars([process.execPath, compare]);
    for (const f of files) {
      const n = f.length + 3;
      if (!out.length || (out[out.length - 1].length && at + n > COMMAND_CHARS)) { out.push([]); at = commandChars([process.execPath, compare]); }
      out[out.length - 1].push(f);
      at += n;
    }
    return out;
  };
  const run = async (batch) => {
    const done = [];
    for (const files of runsOf(batch)) done.push(await once(files));
    return { status: done.some((x) => x.status !== 0) ? 1 : 0, stdout: done.map((x) => x.stdout).join(''), stderr: done.map((x) => x.stderr).join('') };
  };
  const batches = Array.from({ length: BATCHES }, (_, i) => cases.filter((_, j) => j % BATCHES === i)).filter((b) => b.length);
  const results = await Promise.all(batches.map(run));
  eq(longest <= WINDOWS_COMMAND_CHARS, true, `every command line given to compare.js is within Windows's ${WINDOWS_COMMAND_CHARS} characters (the longest has ${longest})`);
  const status = results.some((x) => x.status !== 0) ? 1 : 0;
  const stdout = results.map((x) => x.stdout).join('');
  const stderr = results.map((x) => x.stderr).join('');
  eq([status, stdout.split('\n').filter((l) => l.startsWith('FAIL'))], [0, []], `the Python and Node forms agree in every case of test/py-js/cases/ (${cases.length})${status ? `:\n${stdout}${stderr}` : ''}`);
};
