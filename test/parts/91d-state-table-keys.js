// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Every key Agent Tower writes under a constant into VS Code's global or workspace state is in the table of states
 * (test/vscode/chat/lib/state-stores.js GLOBAL and WORKSPACE). The chat window step state-stores checks the stores
 * against that table, but a key missing from it fails the step only when a step before it in the same window wrote the
 * key, so this part reads the sources instead: each `<store>.update(NAME, ...)` in src/, chat/src/ and chat/index.js,
 * with NAME a constant of that file (a string, or `${brand.prefix}.<name>`) or one it takes from another module by name.
 * A key built at run time (a `key` variable) is left to the window step.
 */
const fs = require('fs');
const path = require('path');

const WRITE = /\b(memo|memento|state|globalState|workspaceState|globalMemento|heirsMemo)\.update\(\s*([A-Z][A-Z0-9_]*)\s*,/g;

function jsFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) jsFiles(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

/* The key the constant `name` of `file` holds, following `const { name } = require('./m')` or
   `const { X: name } = require('./m')` to m's constant. */
function keyOf(file, name, prefix, depth = 0) {
  const text = fs.readFileSync(file, 'utf8');
  const lit = new RegExp(`\\bconst ${name}\\s*=\\s*(?:'([^'\\n]+)'|\`\\$\\{brand\\.prefix\\}\\.([^\`$\\n]+)\`)`).exec(text);
  if (lit) return lit[1] || `${prefix}.${lit[2]}`;
  if (depth >= 2) return null;
  for (const m of text.matchAll(/\bconst \{([^}]*)\}\s*=\s*require\('(\.{1,2}\/[^']+)'\)/g)) {
    const named = m[1].split(',').map((x) => x.trim().split(/\s*:\s*/)).find((p) => (p[1] || p[0]) === name);
    if (!named) continue;
    let to = path.resolve(path.dirname(file), m[2]);
    if (!to.endsWith('.js')) to += '.js';
    return fs.existsSync(to) ? keyOf(to, named[0], prefix, depth + 1) : null;
  }
  return null;
}

module.exports = async ({ eq, root }) => {
  const { GLOBAL, WORKSPACE } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'state-stores.js'));
  const { prefix } = require(path.join(root, 'chat', 'src', 'brand.js'));
  const files = [...jsFiles(path.join(root, 'src')), ...jsFiles(path.join(root, 'chat', 'src')), path.join(root, 'chat', 'index.js')];
  const writes = [];
  const unread = [];
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    for (const m of fs.readFileSync(file, 'utf8').matchAll(WRITE)) {
      const key = keyOf(file, m[2], prefix);
      if (key) writes.push([rel, m[2], key]);
      else unread.push([rel, m[2]]);
    }
  }
  eq(writes.length > 30, true, `the sources write keys into VS Code's state under constants (${writes.length} writes found)`);
  eq(unread, [], 'the key of each constant a write names is read from the sources');
  const listed = (k) => GLOBAL.some((re) => re.test(k)) || WORKSPACE.some((re) => re.test(k));
  const missing = [...new Map(writes.filter(([, , k]) => !listed(k)).map(([rel, name, k]) => [k, `${k} (${rel} ${name})`])).values()];
  eq(missing, [], 'each key Agent Tower writes into its global or workspace state is in the table of states');
};
