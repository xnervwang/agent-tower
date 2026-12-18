// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex conversations whose queue the user's stop left waiting (src/engines/codex/paused-queues.js): kept in the
 * engine's own folder for every window, dropped one by one, left out past their age, and nothing known without a
 * folder.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createPausedQueues, FILE, MAX_AGE_MS } = require(path.join(root, 'src', 'engines', 'codex', 'paused-queues.js'));
  const dir = path.join(tmp('codex-paused-queues'), 'engines', 'codex');
  let t = 1797000000000;
  const now = () => t;
  const a = createPausedQueues({ dir, now });
  const b = createPausedQueues({ dir, now });
  a.add('thread-1');
  a.add('thread-2');
  eq([b.known, b.has('thread-1'), b.has('thread-2'), b.has('thread-3')], [true, true, true, false], 'another window reads the queues one kept as paused');
  eq(fs.existsSync(path.join(dir, FILE)), true, `in ${FILE} of the engine's own folder`);
  b.drop('thread-1');
  eq([a.has('thread-1'), a.has('thread-2')], [false, true], 'one dropped in one window is gone in the other');
  t += MAX_AGE_MS + 1;
  eq(a.has('thread-2'), false, 'one older than MAX_AGE_MS is left out');
  const none = createPausedQueues({});
  none.add('thread-4');
  eq([none.known, none.has('thread-4')], [false, false], 'without a folder nothing is known');
};
