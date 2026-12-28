// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file another process may read while it is replaced is written whole to a file beside it and renamed over it. On
 * Windows that rename fails for a moment while an antivirus or the search indexer has the file open, so src/files.js
 * writeAtomic() tries it again, removes the file it wrote when it still fails, and names that file with a random part
 * so that two writers do not take each other's. A rename right after a write of its own, in src/ or chat/src/, is such
 * a write done again without those, and no file there has one: each writes through writeAtomic().
 */
const fs = require('fs');
const path = require('path');

/* The files that may still write and rename on their own, and how many times each may: the keeper of a scheduled
   command, which is copied alone, by the hash of its bytes, and uses Node's own modules only, so it cannot require
   src/files.js. */
const LEFT = new Map([['src/agent-host/command-run.js', 1]]);

/* The lines of `text` with a renameSync call that comes within four lines after a write. */
function ownWrites(text) {
  const lines = text.split('\n');
  const out = [];
  lines.forEach((l, i) => {
    if (!/renameSync\(/.test(l)) return;
    if (lines.slice(Math.max(0, i - 4), i).some((p) => /writeFileSync\(|writeSync\(/.test(p))) out.push(i + 1);
  });
  return out;
}

function jsFiles(dir, root) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...jsFiles(p, root));
    else if (e.isFile() && e.name.endsWith('.js')) out.push(path.relative(root, p).split(path.sep).join('/'));
  }
  return out;
}

module.exports = ({ eq, root }) => {
  eq([ownWrites("fs.writeFileSync(tmp, text);\nfs.renameSync(tmp, file);\n"), ownWrites("writeAtomic(file, text);\nfs.renameSync(a, b);\n")], [[2], []],
    'a rename right after a write of its own is found, and one with no write before it is not');
  const found = new Map();
  for (const f of [...jsFiles(path.join(root, 'src'), root), ...jsFiles(path.join(root, 'chat', 'src'), root)]) {
    if (f === 'src/files.js') continue;
    const n = ownWrites(fs.readFileSync(path.join(root, f), 'utf8')).length;
    if (n) found.set(f, n);
  }
  const more = [...found].filter(([f, n]) => n > (LEFT.get(f) || 0)).map(([f, n]) => `${f}: ${n} (at most ${LEFT.get(f) || 0})`);
  eq(more, [], 'no file in src/ or chat/src/ writes a file and renames it over another on its own: use src/files.js writeAtomic()');
  eq(found.has('src/agent-host/host-supervisors.js'), false, 'the host\'s list of the temporary conversations supervisors opened is written with writeAtomic()');
};
