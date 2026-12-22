// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * pyextra.js (shared/plugin/antigravity/), which the Antigravity plugin's Node scripts read values and paths with, gives
 * what the Python built-ins of the same names give, run here on the same inputs: truth, str(), repr(), str.strip(),
 * os.path.join(), isabs(), abspath(), expanduser() and realpath(), the last through a link and past the end of what
 * exists. It has no Python form, so test/py-js/compare.js cannot compare it.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const PY = `
import json, os, sys
calls = json.load(sys.stdin)
def run(name, a):
    if name == "truthy": return bool(a)
    if name == "str": return str(a)
    if name == "repr": return repr(a)
    if name == "strip": return a.strip()
    if name == "join": return os.path.join(*a)
    if name == "isabs": return os.path.isabs(a)
    if name == "abspath": return os.path.abspath(a)
    if name == "expanduser": return os.path.expanduser(a)
    if name == "realpath": return os.path.realpath(a)
    if name == "user_home": return os.path.expanduser("~")
    if name == "lines_in":
        with open(a, encoding="utf-8") as f: return f.readlines()
    if name == "text_out":
        with open(a[0], "w", encoding="utf-8") as f: f.write(a[1])
        with open(a[0], "rb") as f: return f.read().decode("utf-8")
out = []
for name, a in calls:
    out.append(run(name, a))
sys.stdout.write(json.dumps(out))
`;

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: pyextra.js was not compared with Python'); return; }
  /* The plugin's copy, beside the pycompat it requires (node build/copies.js). */
  const X = require(path.join(root, 'chat', 'antigravity-plugin', 'agent-work-plan', 'hooks', 'pyextra.js'));
  const win = process.platform === 'win32';
  const home = tmp('pyextra-home');
  const dir = tmp('pyextra-paths');
  const real = path.join(dir, 'real dir');
  fs.mkdirSync(path.join(real, 'sub'), { recursive: true });
  fs.symlinkSync(real, path.join(dir, 'link'), 'junction');
  const crlf = path.join(dir, 'crlf.txt');
  fs.writeFileSync(crlf, 'a\r\nb\rc\nd');
  const env = { ...process.env, HOME: home, USERPROFILE: home, PYTHONIOENCODING: 'utf-8' };

  const values = [null, true, false, 0, 1, -2, 1.5, 1e-7, '', 'x', [], [0], {}, { a: 1 }, ['it\'s', 'say "x"', 'both \' "', '\t\n\u0001\u007f\u00a0\u00e9\u200b\u{1F600}'],
    { k: [null, true, 2.5, { n: 'v' }] }];
  const calls = [
    ...values.map((v) => ['truthy', v]), ...values.map((v) => ['str', v]), ...values.map((v) => ['repr', v]),
    ...[' a ', '\t\n x \r\n', '\u3000x\u0085', '\ufeffx', '\u001cx\u001f', '', '\u200bx'].map((s) => ['strip', s]),
    ['join', ['a', 'b', 'c']], ['join', ['a/', 'b']], ['join', ['', 'b']], ['join', [path.join(dir, 'x'), 'y']],
    ...(win ? [['join', ['C:', 'x']], ['join', ['C:\\', 'x']], ['join', ['\\\\srv\\share', 'x']], ['join', ['C:/a', 'b']]] : [['join', ['//a', 'b']]]),
    ...['/a', 'a', '', 'C:\\a', 'C:a', '\\a', '\\\\srv\\share\\a', '//srv/a', 'C:/a'].map((p) => ['isabs', p]),
    ...['x', path.join(dir, 'a', '..', 'b'), ''].map((p) => ['abspath', p]),
    ...['~', '~/x', '~\\x', 'x~', '~nosuchuser-pyextra/x', ''].map((p) => ['expanduser', p]),
    ['realpath', path.join(dir, 'link')], ['realpath', path.join(dir, 'link', 'sub')], ['realpath', path.join(dir, 'link', 'missing', 'x.json')],
    ['realpath', path.join(dir, 'missing', 'link')], ['realpath', path.join(dir, 'link', 'sub', '..', 'y')],
    ['user_home', null], ['lines_in', crlf], ['text_out', [path.join(dir, 'out.txt'), 'one\ntwo\n']],
  ];
  const r = cp.spawnSync(python, ['-c', PY], { input: JSON.stringify(calls), encoding: 'utf8', env });
  let want = null;
  try { want = JSON.parse(r.stdout); } catch (_) { want = { unparsed: r.stdout, err: (r.stderr || '').slice(-500) }; }
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  let got;
  try {
    got = calls.map(([name, a]) => {
      if (name === 'join') return X.join(...a);
      if (name === 'user_home') return X.user_home();
      if (name === 'lines_in') return X.lines_in(fs.readFileSync(a, 'utf8'));
      if (name === 'text_out') { fs.writeFileSync(a[0], X.text_out(a[1])); return fs.readFileSync(a[0], 'utf8'); }
      return X[name](a);
    });
  } finally {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  const off = Array.isArray(want) ? calls.map((c, i) => [c, want[i], got[i]]).filter(([, w, g]) => JSON.stringify(w) !== JSON.stringify(g)) : [want];
  eq(off, [], 'pyextra gives what Python gives for each value, string and path asked about (a call, then Python\'s answer and pyextra\'s, where they differ)');
};
