// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * shared/plugin/hooks/pycompat.js gives what Python gave (the expected values below are Python's own output). Every case
 * of test/py-js/cases/ has its expected values (test/py-js/expected/), the comparison with them finds one that changed
 * or is missing, and the Node forms of the plugin's modules give them in every case, where the system keeps them; a
 * case whose Python form is there is also run in both forms, where a Python is at hand.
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
  eq([null, false, true, 0, P.py_float(0), P.py_float(-0), NaN, 2.5, '', 'a', [], [0], {}, { a: 1 }].map(P.truthy),
    [false, false, true, false, false, false, true, true, false, true, false, true, false, true], 'truthy as bool()');
  eq([null, 'a', true, 1, 2.5, P.py_float(2), [], {}].map(P.type_name), ['NoneType', 'str', 'bool', 'int', 'float', 'float', 'list', 'dict'],
    'type_name as type(v).__name__');
  eq([{}, { a: [1] }, [], null, 'x', 1].map(P.is_dict), [true, true, false, false, false, false], 'is_dict as isinstance(v, dict)');
  eq([{}, [], null, P.py_float(1)].map(P.is_object), [true, false, false, true], 'is_object: any object but a list');
  const e = P.py_error('ValueError', 'bad value');
  eq([e.name, e.message, e instanceof Error], ['ValueError', 'bad value', true], "py_error as ValueError('bad value')");
  eq([P.strip('  \u3000a b\u0085\n'), P.strip('\ufeffx ')], ['a b', '\ufeffx'], 'strip as str.strip(): white space is what str.isspace() takes');
  eq(P.str_split(' a\u00a0b\tc\u200bd\x1c'), ['a', 'b', 'c\u200bd'], 'str_split as str.split()');
  eq(['\x1c', '\u200b', '\ufeff', ' ', '\u3000', 'a', '\x85'].map(P.is_space), [true, false, false, true, true, false, true], 'is_space as str.isspace()');
  eq([P.cp_length('a\u{1f600}b'), P.cp_head('a\u{1f600}bc', 2), P.cp_head('a\u{1f600}bc', -1)], [3, 'a\u{1f600}', 'a\u{1f600}b'],
    'cp_length and cp_head count code points, as len(s) and s[:n]');
  eq(['12', '\u00b2', '\u0661\u0662', '\u00bd', '', '1a', '\u2460'].map(P.isdigit), [true, true, true, false, false, false, true], 'isdigit as str.isdigit()');
  eq(P.hex(255, 4), '00ff', "hex as format(n, '04x')");
  eq([1, 1e-7, 1e16, NaN, Infinity, -0, 0.1, 123.456].map(P.float_repr), ['1.0', '1e-07', '1e+16', 'nan', 'inf', '-0.0', '0.1', '123.456'],
    'float_repr as repr() of a float');
  eq(P.py_repr({ a: [1, P.py_float(2), null, true, "it's", 2 ** 70] }), "{'a': [1, 2.0, None, True, \"it's\", 1180591620717411303424]}",
    'py_repr as repr() of what json.load gives');
  eq(['x', null, P.py_float(2), [1]].map(P.py_str), ['x', 'None', '2.0', '[1]'], 'py_str as str()');
  eq([true, 1, P.py_float(1), 2.5, '1', null].map(P.is_int), [true, true, false, false, false, false], 'is_int as isinstance(v, int)');
  eq([true, 2.5, P.py_float(3), 'x'].map(P.numeric), [1, 2.5, 3, null], 'numeric: the number Python compares a value as');
  const f = P.kw(['a', 'b'], 1, function f(a, b = 2) { return [a, b]; });
  const raised = (call) => { try { call(); return null; } catch (err) { return [err.name, err.message]; } };
  eq([f(1), f({ b: 3, a: 1 }), raised(() => f()), raised(() => f(1, 2, 3)), raised(() => f(1, { a: 2 }))],
    [[1, 2], [1, 3], ['TypeError', "f() missing 1 required positional argument: 'a'"],
      ['TypeError', 'f() takes from 1 to 2 positional arguments but 3 were given'], ['TypeError', "f() got multiple values for argument 'a'"]],
    'kw binds arguments as def f(a, b=2) binds them, with the TypeErrors Python raises');
  const windows = process.platform === 'win32';
  eq(['a//b/./c/../d', '', windows ? 'C:/x/../y' : '//x/../y'].map(P.os_path.normpath), windows ? ['a\\b\\d', '.', 'C:\\y'] : ['a/b/d', '.', '//y'],
    'os_path.normpath as os.path.normpath (ntpath on Windows)');
  const pkg = path.join(root, 'package.json');
  eq([P.os_path.exists(pkg), P.os_path.isdir(pkg), P.os_path.isdir(root), P.os_path.exists(path.join(root, 'no such file')), P.os_path.islink(root)],
    [true, false, true, false, false], 'os_path.exists, isdir and islink as os.path gives them');
  eq([P.fspath('a'), raised(() => P.fspath(null))], ['a', ['TypeError', 'expected str, bytes or os.PathLike object, not NoneType']], 'fspath as os.fspath');
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  if (windows) process.env.USERPROFILE = 'C:\\Users\\u'; else process.env.HOME = '/h/u/';
  const home = P.home();
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  eq(home, windows ? 'C:\\Users\\u' : '/h/u', "home as os.path.expanduser('~'), from USERPROFILE on Windows and HOME elsewhere");
  const made = path.join(tmp('makedirs'), 'x', 'y');
  P.makedirs(made);
  const code = (() => { try { P.makedirs(made); return null; } catch (err) { return err.code; } })();
  P.makedirs(made, true);
  eq([P.os_path.isdir(made), code], [true, 'EEXIST'], 'makedirs makes each folder; one already there is FileExistsError (EEXIST) unless exist_ok');

  /* The cases' expected values, which the Node forms are compared with where their Python forms are not there. */
  {
    const COMPARE = path.join(root, 'test', 'py-js', 'compare.js');
    const E = require(path.join(root, 'test', 'py-js', 'expected-values.js'));
    const caseDir = path.join(root, 'test', 'py-js', 'cases');
    const caseFiles = fs.readdirSync(caseDir).filter((f) => f.endsWith('.json')).map((f) => path.join(caseDir, f));

    /* Every case has an expected value on each system that keeps them and makes the case, and every expected value is
       one of a case's. */
    const wanted = new Set();
    for (const f of caseFiles) {
      const c = JSON.parse(fs.readFileSync(f, 'utf8'));
      for (const system of E.EXPECTED_ON) {
        if (!(Array.isArray(c.skip_on) && c.skip_on.includes(system))) wanted.add(path.basename(E.expectedPath('', f, system)));
      }
    }
    const kept = fs.readdirSync(E.EXPECTED);
    eq([[...wanted].filter((n) => !kept.includes(n)), kept.filter((n) => !wanted.has(n))], [[], []],
      `every case of test/py-js/cases/ has its expected value for ${E.EXPECTED_ON.join(' and ')} where it is made, and every file of test/py-js/expected/ is one`);

    /* The comparison with an expected value finds a change of one character in it, and one that is not there. */
    const sync = (args, preload = []) => cp.spawnSync(process.execPath, [...preload, COMPARE, ...args],
      { encoding: 'utf8', env: { ...process.env, PYTHON: path.join(tmp('no-python'), 'python3') } });
    const one = path.join(caseDir, 'scheduling-describe-numbers.json');
    const here = E.EXPECTED_ON.includes(process.platform);
    if (here) {
      const t = tmp('expected');
      const copy = E.expectedPath(t, one);
      fs.copyFileSync(E.expectedPath(E.EXPECTED, one), copy);
      const same = sync(['--expected', '--expected-dir', t, one]);
      fs.writeFileSync(copy, fs.readFileSync(copy, 'utf8').replace('123456789012345680000', '123456789012345680001'));
      const changed = sync(['--expected', '--expected-dir', t, one]);
      fs.rmSync(copy);
      const gone = sync(['--expected', '--expected-dir', t, one]);
      eq([same.status, changed.status, /^FAIL .*\n  call 1 \(describe\) differs:/m.test(changed.stdout), gone.status,
        gone.stdout.includes(`no expected value for ${process.platform}`)],
      [0, 1, true, 1, true], 'a case is compared with its expected value alone, and one changed or missing is found');

      /* A call marked "unordered" returns its list in the order the file system lists a folder in. Its expected value
         is kept once with call 1's two records in one order and once in the other: with the mark both agree, and
         with it taken off call 1 alone exactly one does, whichever order this file system lists them in. The case's
         other calls keep their marks: call 4 reads two records of the same folder. */
      const listed = path.join(caseDir, 'peeking-records.json');
      const orders = [tmp('unordered-a'), tmp('unordered-b')];
      const cases = tmp('unordered-cases');
      fs.cpSync(path.join(caseDir, 'peeking-records'), path.join(cases, 'peeking-records'), { recursive: true });
      const marked = JSON.parse(fs.readFileSync(listed, 'utf8'));
      const kept = JSON.parse(fs.readFileSync(E.expectedPath(E.EXPECTED, listed), 'utf8'));
      const pair = kept.calls[0].value;
      orders.forEach((t, i) => {
        const value = { ...kept, calls: [{ ...kept.calls[0], value: i ? [...pair].reverse() : pair }, ...kept.calls.slice(1)] };
        fs.writeFileSync(E.expectedPath(t, listed), `${JSON.stringify(value, null, 1)}\n`);
      });
      const agreeing = (c) => {
        const file = path.join(cases, 'peeking-records.json');
        fs.writeFileSync(file, `${JSON.stringify(c, null, 2)}\n`);
        return orders.filter((t) => sync(['--expected', '--expected-dir', t, file]).status === 0).length;
      };
      const { unordered, ...first } = marked.calls[0];
      const unmarked = { ...marked, calls: [first, ...marked.calls.slice(1)] };
      eq([pair.length, marked.calls[0].unordered, agreeing(marked), agreeing(unmarked)], [2, true, 2, 1],
        'a call marked unordered is compared whatever order its list comes in, and one not marked in the order it comes in');
    }
    /* On a system that keeps no expected values (macOS), a case compared with them is skipped and none is written. */
    const darwin = path.join(tmp('darwin'), 'darwin.js');
    fs.writeFileSync(darwin, "Object.defineProperty(process, 'platform', { value: 'darwin' });\n");
    const skipped = sync(['--expected', one], ['-r', darwin]);
    const refused = sync(['--write-expected', '--expected-dir', tmp('darwin-written'), one], ['-r', darwin]);
    eq([skipped.status, skipped.stdout.trim(), refused.status], [0, `skip  ${one} (no expected values are kept for darwin)`, 2],
      'where no expected values are kept, a case compared with them is skipped, not taken to agree, and none is written');

    /* A case that needs a file this machine does not have is skipped, compared with its expected value or, where they
       are kept, when its expected value is being written, and none is written for it. */
    const needing = path.join(tmp('needs'), 'needs-missing.json');
    const absent = path.join(tmp('needs-absent'), 'no-such-zone');
    fs.writeFileSync(needing, `${JSON.stringify({ module: 'tell-time-zone', needs: [absent], calls: [{ get: 'ZONE_DIRS' }] }, null, 1)}\n`);
    const written = tmp('needs-written');
    const needed = (here ? ['--expected', '--write-expected'] : ['--expected']).map((m) => sync([m, '--expected-dir', written, needing]));
    eq([needed.map((r) => [r.status, r.stdout.split('\n')[0]]), fs.readdirSync(written)],
      [needed.map(() => [0, `skip  ${needing} (this machine has no ${absent})`]), []],
      'a case that needs a file this machine does not have is skipped, and no expected value is written for it');

    /* Every case compared with its expected value, while the Python forms are still here too, so that an expected
       value the Node form no longer gives is found before they go; in four batches side by side, as below. */
    if (here) {
      const batch = (list) => new Promise((resolve) => {
        const child = cp.spawn(process.execPath, [COMPARE, '--expected', ...list]);
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (d) => { stdout += d; });
        child.stderr.on('data', (d) => { stderr += d; });
        child.on('error', (e) => resolve({ status: -1, stdout, stderr: `${stderr}${e.message}` }));
        child.on('close', (status) => resolve({ status, stdout, stderr }));
      });
      const results = await Promise.all([0, 1, 2, 3].map((i) => caseFiles.filter((_, j) => j % 4 === i)).filter((b) => b.length).map(batch));
      const status = results.some((x) => x.status !== 0) ? 1 : 0;
      const stdout = results.map((x) => x.stdout).join('');
      const stderr = results.map((x) => x.stderr).join('');
      const skips = stdout.split('\n').filter((l) => l.startsWith('skip'));
      if (skips.length) say(`${skips.length} of the ${caseFiles.length} cases are not compared with an expected value here:\n${skips.join('\n')}`);
      /* The cases that differ go on the message's first line: the annotations of a CI run hold that line alone. */
      const failing = stdout.split('\n').filter((l) => l.startsWith('FAIL'));
      const named = failing.map((l) => path.basename(l.replace(/^FAIL\s+/, '').replace(/ \(expected value\)$/, ''), '.json'));
      eq([status, failing], [0, []],
        `the Node forms give their expected values in every case of test/py-js/cases/ (${caseFiles.length})${status
          ? `, not in ${named.length ? named.join(', ') : 'any case it named'}:\n${stdout}${stderr}` : ''}`);
    } else say(`no expected values are kept for ${process.platform}: the Node forms are not compared with them`);
  }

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
  /* The cases whose Python form is there are run in both forms; the others are compared with their expected values
     above. */
  const { sideFile } = require(path.join(root, 'test', 'py-js', 'compare.js'));
  const dir = path.join(root, 'test', 'py-js', 'cases');
  const cases = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f))
    .filter((f) => fs.existsSync(sideFile(JSON.parse(fs.readFileSync(f, 'utf8')), 'py')));
  if (!cases.length) { say('no case has its Python form here: the Python and Node forms are not compared'); return; }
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
