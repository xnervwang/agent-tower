// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The text the conversation host compares to tell whether a snap changed (src/agent-host/snap-json.js, used by
 * host.js freshSnap): the command list, most of a snap's size, is written out again only when the engine gives other
 * entries, so the snaps made for each piece of a reply cost no more than their small fields; a field that changes, a
 * new list, an entry replaced and a list made shorter all change the text; and a list given anew as a copy holding the
 * same entries, as Claude Code's engine gives it each time it is asked, is not written out again.
 */
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, root }) => {
  const { snapJson } = require(path.join(root, 'src', 'agent-host', 'snap-json.js'));
  let written = 0;
  const entry = (name) => ({ name, description: `the ${name} command`, toJSON() { written += 1; return { name: this.name, description: this.description }; } });
  const list = Array.from({ length: 500 }, (_, i) => entry(`c${i}`));
  const snap = (over = {}) => ({ title: 'Port the lexer', status: 'working', commands: list.slice(), options: [], ...over });
  const memo = {};
  const first = snapJson(snap(), memo);
  eq(written, 500, 'the first snap writes out each command once');
  let same = true;
  for (let i = 0; i < 200; i += 1) same = same && snapJson(snap(), memo) === first;
  eq([written, same], [500, true], 'two hundred more snaps with the same entries, each a new copy of the list, write out no command and give the same text');
  const working = snapJson(snap({ status: 'idle' }), memo);
  eq([working !== first, written], [true, 500], 'a field outside the list that changes changes the text, with the list not written out again');
  const swapped = list.slice(); swapped[7] = entry('c7-new');
  const other = snapJson(snap({ commands: swapped }), memo);
  eq([other !== first, other.includes('c7-new'), written], [true, true, 1000], 'an entry replaced writes the list out again, with the new entry in it');
  const shorter = snapJson(snap({ commands: swapped.slice(0, 499) }), memo);
  eq(shorter !== other, true, 'a shorter list changes the text');
  eq(snapJson({ title: 'x' }, {}), snapJson({ title: 'x', commands: [] }, {}), 'a snap with no list reads as one with an empty list');
  const host = fs.readFileSync(path.join(root, 'src', 'agent-host', 'host.js'), 'utf8');
  eq(/function freshSnap\(rec\) \{\n(?:.*\n)*?\s+const j = snapJson\(s, rec\.snapMemo \|\| \(rec\.snapMemo = \{\}\)\);\n\s+if \(j === rec\.snapJson\) return null;/.test(host), true,
    'the host compares snaps by this text, with one memo for each conversation');
};
