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

module.exports = async ({ eq, root, note, tmp }) => {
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

  /* argparse writes the choices of an invalid choice error with repr() in some Python releases and with str() in
     others; the comparison takes the two as the same list, and keeps a choice that is not a plain quoted word. */
  const { norm } = require(path.join(root, 'test', 'py-js', 'compare.js'));
  const someRoot = tmp('choices');
  const invalid = (list) => `error: argument state: invalid choice: 'nope' (choose from ${list})\n`;
  eq([norm(invalid("'todo', 'done'"), someRoot, [], 'js'), norm(invalid('todo, done'), someRoot, [], 'py'),
    norm(invalid("'it\\'s', done"), someRoot, [], 'py')],
  [invalid('todo, done'), invalid('todo, done'), invalid("'it\\'s', done")],
  'the comparison reads the choices of an argparse error written with repr() and with str() as one list');

  const python = process.env.PYTHON || 'python3';
  const has = cp.spawnSync(python, ['--version'], { encoding: 'utf8' });
  if (has.error || has.status !== 0) { say(`no ${python} here: the Python and Node forms are not compared`); return; }

  /* A calls case's module sees no arguments of the harness that imports it, on either side: a function that reads
     them would take the folder it was imported from as its own (run-event's table() has Python write bytecode there). */
  {
    const { PY_CALLS, JS_CALLS } = require(path.join(root, 'test', 'py-js', 'compare.js'));
    const mods = tmp('argv-module');
    fs.writeFileSync(path.join(mods, 'argv_seen.py'), 'import sys\ndef seen():\n    return sys.argv[1:]\n');
    fs.writeFileSync(path.join(mods, 'argv_seen.js'), "'use strict';\nmodule.exports = { seen: () => process.argv.slice(1) };\n");
    const calls = JSON.stringify([{ function: 'seen' }]);
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
    const py = cp.spawnSync(python, ['-c', PY_CALLS, mods, 'argv_seen'], { input: calls, env, encoding: 'utf8' });
    const js = cp.spawnSync(process.execPath, ['-e', JS_CALLS, mods, 'argv_seen'], { input: calls, env, encoding: 'utf8' });
    eq([py.stdout.trim(), js.stdout.trim()], ['[{"value": []}]', '[{"value":[]}]'],
      'a module of a calls case sees no arguments of the harness, from Python and from Node');
  }
  const dir = path.join(root, 'test', 'py-js', 'cases');
  const cases = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f));
  /* The cases in four batches run side by side, each a process of its own that this one waits for without blocking, so
     that the run's guard against a part that stops answering does not end it while the cases take minutes. */
  const BATCHES = 4;
  const run = (batch) => new Promise((resolve) => {
    const child = cp.spawn(process.execPath, [path.join(root, 'test', 'py-js', 'compare.js'), ...batch], { env: { ...process.env, PYTHON: python } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => resolve({ status: -1, stdout, stderr: `${stderr}${e.message}` }));
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  const batches = Array.from({ length: BATCHES }, (_, i) => cases.filter((_, j) => j % BATCHES === i)).filter((b) => b.length);
  const results = await Promise.all(batches.map(run));
  const status = results.some((x) => x.status !== 0) ? 1 : 0;
  const stdout = results.map((x) => x.stdout).join('');
  const stderr = results.map((x) => x.stderr).join('');
  eq([status, stdout.split('\n').filter((l) => l.startsWith('FAIL'))], [0, []], `the Python and Node forms agree in every case of test/py-js/cases/ (${cases.length})${status ? `:\n${stdout}${stderr}` : ''}`);
};
