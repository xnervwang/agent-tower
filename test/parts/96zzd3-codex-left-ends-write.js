// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An end is written down whole before any window can see it (src/engines/codex/left-ends.js): a window that lists the
 * shared folder at the moment another one writes an end finds no file or the whole one, never one still empty that it
 * would take for broken and delete, losing the end before it is told. A file that cannot be read yet is left alone for
 * a while, as one an older writer is still filling.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEnds, CLAIM_STALE_MS } = require(path.join(root, 'src', 'engines', 'codex', 'left-ends.js'));
  const dir = tmp('codex-left-ends-write');
  let skew = 0;
  const writer = createEnds({ folder: () => dir });
  const reader = createEnds({ folder: () => dir, now: () => Date.now() + skew });
  const thread = '01a28206-86aa-7a32-87db-8aa4475a5778';

  /* The other window lists the folder between the file being made and its words being written. */
  const real = fs.writeFileSync;
  let between = null;
  fs.writeFileSync = function (file, data, opts) {
    const fd = fs.openSync(file, (opts && opts.flag) || 'w');
    try { between = reader.waiting(); fs.writeSync(fd, String(data)); } finally { fs.closeSync(fd); }
  };
  let wrote;
  try { wrote = writer.record('e1', { thread, pid: 21, command: 'sleep 50' }); } finally { fs.writeFileSync = real; }
  eq(wrote, true, 'the end is written down');
  eq(!!between && between.has(thread), false, 'while it is written the other window has nothing to tell yet');
  eq((reader.waiting().get(thread) || []).map((e) => e.key), ['e1'], 'and then it finds the end, not a broken file it deleted');
  eq(fs.readdirSync(dir).filter((n) => !n.endsWith('.json')), [], 'nothing else is left in the folder');
  eq(writer.record('e1', { thread, pid: 21, command: 'sleep 50' }), false, 'the same end is not written down twice');

  /* One an older writer has made and not filled yet. */
  fs.writeFileSync(path.join(dir, 'e2.json'), '');
  reader.waiting();
  eq(fs.existsSync(path.join(dir, 'e2.json')), true, 'a file not readable yet is left alone for a while');
  skew = CLAIM_STALE_MS + 60e3;
  reader.waiting();
  eq(fs.existsSync(path.join(dir, 'e2.json')), false, 'and deleted once it has stayed broken');
};
