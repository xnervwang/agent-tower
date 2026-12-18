// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cases lib/cx-compare.js pictures in Codex's own page and in Agent Tower's: the entries on the user's side of a
 * Codex conversation and around its turns, written by test/corpus/codex-user-side.js.
 */
const path = require('path');
const { conversation } = require(path.join(__dirname, '..', '..', '..', 'corpus', 'codex-user-side.js'));

const DAY = 86400000;
/* Case ids: made up, one per case, in the form Codex gives its threads. */
const idOf = (n) => `019b2a00-0000-7000-8000-${String(n).padStart(12, '0')}`;

function cases({ cwd, now }) {
  const start = now - 2 * DAY;
  const out = [];
  const add = (name, n, build, more = {}) => {
    const c = conversation({ id: idOf(n), cwd, start });
    build(c);
    out.push({ name, rollouts: [{ id: c.id, lines: c.lines }], ...more });
  };

  add('one-line', 1, (c) => c.turn({ user: 'Where is the retry delay of the inventory sync set?', reply: 'In `src/sync/retry.ts`: it starts at 250 ms and doubles up to 8 s.' }));

  add('many-turns', 2, (c) => {
    for (let i = 1; i <= 12; i++) c.turn({ user: `Step ${i}: look at part ${i} of the inventory service.`, reply: `Part ${i} reads its settings once at start-up and keeps them.` });
  }, { ready: 'Step 12:', marks: [{ name: 'first', text: 'Step 1: look at part 1' }, { name: 'middle', text: 'Step 6: look at part 6' }] });

  return out;
}

module.exports = { cases, idOf };
