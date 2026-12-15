// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which managed conversations a supervisor's own plan waits on, for the notice of a turn's end
 * (src/supervisors/notices.js waitedOn), as Claude Code Plus reads it: a row waiting on the conversation, and any open
 * row whose title or note names it by its key, the first eight characters of a Claude Code id that no other on the list
 * shares, another agent's session id, or its title; a closed row names none.
 */
const fs = require('fs');
const path = require('path');

const A = 'abcdef12-0000-4000-8000-0000000000a1', B = 'abcdef12-0000-4000-8000-0000000000b2', C = '99999999-0000-4000-8000-0000000000c3';
const X = 'codex:019a0000-0000-7000-8000-00000000c0d1';

module.exports = async ({ eq, tmp, root }) => {
  const { planOf, waitedOn } = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const dir = tmp('waited-on');
  const file = path.join(dir, 'plan.json');
  const write = (nodes) => fs.writeFileSync(file, JSON.stringify({ nodes }));
  const ids = [A, B, C, X];
  const names = { [A]: 'Fix the build', [B]: 'Port the parser', [C]: 'Docs', [X]: 'Release checks' };
  const of = (nodes) => { write(nodes); return [...waitedOn(planOf(file), ids, names)].sort(); };
  eq(of([{ title: 'Watch "Port the parser" until it is green', state: 'doing' }]), [B], 'an open row naming its title');
  eq(of([{ title: 'Review', state: 'todo', note: `the turn of ${C}` }]), [C], 'or its key, in the note');
  eq(of([{ title: 'Wait for 99999999', state: 'waiting', waitingOn: 'build' }]), [C], 'or the first eight characters of a Claude Code id no other on the list shares');
  eq(of([{ title: 'Wait for abcdef12', state: 'doing' }]), [], 'not eight characters two of them share');
  eq(of([{ title: 'Check 019a0000-0000-7000-8000-00000000c0d1', state: 'parked' }]), [X], 'another agent\'s session id');
  eq(of([{ title: 'Watch "Port the parser"', state: 'done' }, { title: 'Docs', state: 'dropped' }]), [], 'a closed row names none');
  eq(of([{ title: 'Wait', state: 'waiting', waitingOn: 'session', awaits: { session: A } }]), [A], 'a row waiting on it, as before');
};
