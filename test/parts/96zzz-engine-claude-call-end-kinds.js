// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The refusal kinds src/engines/claude/call-end.js reads, kept once: no two of its sets of words name the same ones, so
 * that callEnd() and heldWord() cannot drift apart on which kinds auto mode or a permission decision gives; and each of
 * those kinds is Blocked in both, and Not run in both when auto mode could not check the call.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const file = path.join(root, 'src', 'engines', 'claude', 'call-end.js');
  const C = require(file);
  const src = fs.readFileSync(file, 'utf8');
  const sets = [...src.matchAll(/const (\w+) = new Set\(\[((?:\s*'[^']*',?)+)\s*\]\)/g)].map((m) => [m[1], [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]).sort().join('|')]);
  const same = sets.filter(([, a], i) => sets.some(([, b], j) => j !== i && a === b)).map(([n]) => n);
  eq([sets.length > 3, same], [true, []], 'no two sets of words in call-end.js name the same ones');
  const kinds = ['blocked', 'automode-blocked', 'automode-unavailable', 'automode-parsing-error'];
  const both = (entry) => [C.callEnd({ tool: 'Edit', text: 'Refused.', isError: true, entry }), C.heldWord({ tool: 'Edit', text: 'Refused.', isError: true, entry })];
  eq(kinds.map((k) => both({ non_execution_kind: k })), kinds.map(() => ['Blocked', 'Blocked']), 'each kind auto mode or a permission decision gives is Blocked in callEnd() and in heldWord()');
  eq(both({ non_execution_kind: 'automode-unavailable', remedy: { kind: 'check_failed', check_failure: 'timed_out' } }), ['Not run', 'Not run'],
    'and a call auto mode could not check is Not run in both');
};
