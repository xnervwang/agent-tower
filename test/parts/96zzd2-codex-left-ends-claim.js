// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ends a window has claimed to tell (src/engines/codex/left-ends.js) stay its own for as long as its notice waits,
 * as one held behind a card in the message box does, so an end is told once; a claim another process left is given
 * back once it is stale.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEnds, CLAIM_STALE_MS } = require(path.join(root, 'src', 'engines', 'codex', 'left-ends.js'));
  const { fakePid } = require(path.join(root, 'test', 'lib', 'fake-pids.js'));
  const dir = tmp('codex-left-ends-claim');
  let skew = 0;
  const ends = createEnds({ folder: () => dir, now: () => Date.now() + skew });
  const thread = '01a28206-86aa-7a32-87db-8aa4475a5777';

  eq(ends.record('d1', { thread, pid: 11, command: 'sleep 8' }), true, 'an end is written down');
  const c = ends.claim(thread);
  eq(c.ends.map((e) => e.key), ['d1'], 'and claimed to be told');
  skew = CLAIM_STALE_MS + 60e3;
  ends.waiting();
  eq(ends.waiting().has(thread), false, 'a claim this process holds is not given back while its notice waits, however long');
  c.done();
  eq([ends.waiting().has(thread), ends.told('d1')], [false, true], 'and once told, the end is not told again');

  /* One another process claimed and left. */
  skew = 0;
  eq(ends.record('d2', { thread, pid: 12, command: 'sleep 9' }), true, 'another end is written down');
  const from = path.join(dir, 'd2.json');
  fs.renameSync(from, `${from}.${fakePid(1)}.sending`);
  skew = CLAIM_STALE_MS + 60e3;
  ends.waiting();
  eq((ends.waiting().get(thread) || []).map((e) => e.key), ['d2'], 'a stale claim another process left is given back');
};
