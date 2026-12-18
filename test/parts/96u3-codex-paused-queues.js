// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record of Codex conversations whose queue is paused after a stop (src/engines/codex/paused-queues.js): it lives in
 * the engine's own folder, shared by every window; entries are dropped one at a time or once older than MAX_AGE_MS; and
 * without a folder there is no record.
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
  eq([b.known, b.has('thread-1'), b.has('thread-2'), b.has('thread-3')], [true, true, true, false], 'another window sees the paused queues the first one recorded');
  eq(fs.existsSync(path.join(dir, FILE)), true, `in ${FILE} of the engine's own folder`);
  b.drop('thread-1');
  eq([a.has('thread-1'), a.has('thread-2')], [false, true], 'an entry dropped in one window is gone in the other');
  t += MAX_AGE_MS + 1;
  eq(a.has('thread-2'), false, 'an entry older than MAX_AGE_MS is left out');
  const none = createPausedQueues({});
  none.add('thread-4');
  eq([none.known, none.has('thread-4')], [false, false], 'with no folder, the record knows nothing');
};
