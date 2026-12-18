// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations lib/cx-jumps-compare.js opens in Codex's own page and in Agent Tower's to read whether their parts
 * jump: a short one, a long one with long replies, and one Codex compacted twice, written by
 * test/corpus/codex-user-side.js. lib/cx-compare.js pictures them too.
 */
const path = require('path');
const { conversation } = require(path.join(__dirname, '..', '..', '..', 'corpus', 'codex-user-side.js'));

const DAY = 86400000;
/* Case ids: made up, one per case, in the form Codex gives its threads. */
const idOf = (n) => `019b2c00-0000-7000-8000-${String(n).padStart(12, '0')}`;
const WORDS = ['parser', 'totals', 'rounding', 'month', 'ledger', 'report', 'column', 'offset', 'value', 'rows', 'check', 'branch', 'cache', 'index', 'range'];
const para = (seed, n) => `${Array.from({ length: n }, (_, i) => WORDS[(seed * 7 + i * 3) % WORDS.length]).join(' ')}.`;
/* A long reply: a paragraph, a list, a code block and another paragraph. */
const longReply = (i) => [`Reply ${i}: ${para(i, 30)}`, `- ${para(i + 1, 8)}\n- ${para(i + 2, 9)}\n- ${para(i + 3, 7)}`,
  '```js\nfunction monthly(total) {\n  return Math.round(total / 12 * 100) / 100;\n}\n```', para(i + 4, 40)].join('\n\n');

function cases({ cwd, now }) {
  const start = now - 2 * DAY;
  const out = [];
  const add = (name, n, build, more = {}) => {
    const c = conversation({ id: idOf(n), cwd, start });
    build(c);
    out.push({ name, rollouts: [{ id: c.id, lines: c.lines }], ...more });
  };
  add('short', 1, (c) => { for (let i = 1; i <= 3; i++) c.turn({ user: `Short ${i}: check part ${i} of the ledger.`, reply: `Reply ${i}: ${para(i, 12)}` }); }, { ready: 'Short 3:' });
  add('long', 2, (c) => { for (let i = 1; i <= 60; i++) c.turn({ user: `Long ${i}: look at the ${WORDS[i % WORDS.length]} of part ${i}.`, reply: longReply(i) }); }, { ready: 'Long 60:' });
  add('compacted', 3, (c) => {
    for (let i = 1; i <= 30; i++) {
      const after = i === 10 || i === 20 ? [['compacted', { message: `Summary of turns 1 to ${i}: ${para(i, 20)}` }], ['event_msg', { type: 'context_compacted' }]] : [];
      c.turn({ user: `Compacted ${i}: go on with part ${i}.`, reply: longReply(i), after });
    }
  }, { ready: 'Compacted 30:' });
  return out;
}

module.exports = { cases, idOf };
