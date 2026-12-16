// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host runs from a copy of the files src/agent-host/install.js lists (COPIED), so every file those
 * files require must be on the list too: an engine that requires a file left out loads in the repository and in the
 * window, and fails only in the host, which a check that runs the host from the repository does not see.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { COPIED } = require(path.join(root, 'src', 'agent-host', 'install.js'));
  const listed = (rel) => COPIED.some((c) => rel === c || rel.startsWith(`${c}/`));
  const starts = [];
  const walk = (abs) => {
    let st;
    try { st = fs.statSync(abs); } catch (_) { return; }
    if (st.isDirectory()) {
      for (const n of fs.readdirSync(abs)) if (n !== 'node_modules' && n !== 'test') walk(path.join(abs, n));
    } else if (/\.js$/.test(abs)) starts.push(abs);
  };
  for (const c of COPIED) walk(path.join(root, c));
  const seen = new Set();
  const missing = new Set();
  const visit = (abs) => {
    if (seen.has(abs)) return;
    seen.add(abs);
    let text;
    try { text = fs.readFileSync(abs, 'utf8'); } catch (_) { return; }
    for (const m of text.matchAll(/require\(\s*'(\.{1,2}\/[^']+)'\s*\)/g)) {
      const target = path.resolve(path.dirname(abs), m[1]);
      const file = [target, `${target}.js`, `${target}.json`, path.join(target, 'index.js')]
        .find((f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } });
      if (!file) continue;
      const rel = path.relative(root, file).split(path.sep).join('/');
      if (!listed(rel)) missing.add(rel);
      visit(file);
    }
  };
  starts.forEach(visit);
  eq([...missing].sort(), [], 'every file the host\'s copied files require is copied with them');

  /* A place named twice in COPIED, or inside a folder COPIED names, puts its files in filesOf() more than once, and the
     copy's manifest and the hash its build is named after then count them twice. */
  const { filesOf } = require(path.join(root, 'src', 'agent-host', 'install.js'));
  const twice = COPIED.filter((c, i) => COPIED.indexOf(c) !== i);
  const inside = COPIED.filter((c) => COPIED.some((o) => o !== c && c.startsWith(`${o}/`)));
  eq([twice, inside], [[], []], 'COPIED names each place once, and none inside a folder it names');
  const files = filesOf(root);
  eq(files.filter((f, i) => files.indexOf(f) !== i), [], 'each file the copy lists is listed once');

  /* One package installed twice is one build: VS Code's __metadata in the package.json it installs is not hashed. */
  const { buildOf } = require(path.join(root, 'src', 'agent-host', 'install.js'));
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-build-'));
  try {
    const at = (name) => path.join(tmp, name);
    const pkg = { name: 'agent-tower', version: '1.0.0', main: 'x.js' };
    for (const [name, json] of [['a', pkg], ['b', { ...pkg, __metadata: { installedTimestamp: 1, id: 'x' } }],
      ['c', { ...pkg, __metadata: { installedTimestamp: 2, id: 'x' } }], ['d', { ...pkg, version: '1.0.1', __metadata: { installedTimestamp: 2 } }]]) {
      fs.mkdirSync(at(name));
      fs.writeFileSync(path.join(at(name), 'package.json'), JSON.stringify(json, null, '\t'));
    }
    eq([buildOf(at('b')) === buildOf(at('c')), buildOf(at('c')) === buildOf(at('d'))], [true, false],
      'the same package installed at two times is one build; a change to the package is another');
    eq(buildOf(at('a')) === buildOf(at('b')), true, 'and one VS Code did not install is the same build as when it did');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
