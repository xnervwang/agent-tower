// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The refusal kinds that src/engines/claude/call-end.js reads are listed once: no two of its sets of words hold the
 * same kinds, so callEnd() and heldWord() cannot disagree on which kinds come from auto mode or a permission decision.
 * Each of those kinds is Blocked in both functions, and Not run in both when auto mode could not check the call.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const file = path.join(root, 'src', 'engines', 'claude', 'call-end.js');
  const C = require(file);
  const src = fs.readFileSync(file, 'utf8');
  const sets = [...src.matchAll(/const (\w+) = new Set\(\[((?:\s*'[^']*',?)+)\s*\]\)/g)].map((m) => [m[1], [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]).sort().join('|')]);
  const same = sets.filter(([, a], i) => sets.some(([, b], j) => j !== i && a === b)).map(([n]) => n);
  eq([sets.length > 3, same], [true, []], 'no two sets of words in call-end.js hold the same kinds');
  const kinds = ['blocked', 'automode-blocked', 'automode-unavailable', 'automode-parsing-error'];
  const both = (entry) => [C.callEnd({ tool: 'Edit', text: 'Refused.', isError: true, entry }), C.heldWord({ tool: 'Edit', text: 'Refused.', isError: true, entry })];
  eq(kinds.map((k) => both({ non_execution_kind: k })), kinds.map(() => ['Blocked', 'Blocked']), 'callEnd() and heldWord() both give Blocked for each kind that comes from auto mode or a permission decision');
  eq(both({ non_execution_kind: 'automode-unavailable', remedy: { kind: 'check_failed', check_failure: 'timed_out' } }), ['Not run', 'Not run'],
    'and a call auto mode could not check is Not run in both');
};
