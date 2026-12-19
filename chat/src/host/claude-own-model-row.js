// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of the model a Claude Code conversation chose, which its page's model list keeps after the program's list
 * drops it, as Claude Code's panel does (its session's own model row): while the list has a row for the choice and the
 * choice is held on a running program (conversation.js pickHeldBy), that row is remembered, locked when it was one of
 * the models the account cannot use. A later list with no row for the choice gets it back (after the models on offer,
 * or after the locked ones if it was locked) while the choice, the run of the program that holds it and the account the
 * list is for stay the same. A choice of Default remembers none; a program that ends, or another run, forgets it.
 *
 *   rowFor(rows, selection)   the row of `rows` (page rows, { id: 'claude/<value>', resolvedModel }) that names the
 *                             choice `selection` (a 'claude/<value>' id), as the panel finds it: Default for none; else
 *                             the row of that value, else a row other than Default that resolves to that model; null
 *                             for none
 *   keep(kept, now)           { kept, add }: what is remembered after `now` ({ offered, locked, selection, heldBy,
 *                             account }: the models on offer and the locked ones, the choice, pickHeldBy() and the
 *                             account the list is for), and the row the list gets back, { row, locked }, or null.
 *                             `kept` is what keep() last gave, or null
 *
 * Pure, so the host and its tests use it alike.
 */
const PROVIDER = 'claude/';

const valueOf = (id) => {
  const s = String(id || '');
  return s.startsWith(PROVIDER) ? s.slice(PROVIDER.length) : s;
};

function rowFor(rows, selection) {
  const v = valueOf(selection) || 'default';
  const list = (Array.isArray(rows) ? rows : []).filter((m) => m && typeof m.id === 'string' && m.id.startsWith(PROVIDER));
  return list.find((m) => valueOf(m.id) === v) || list.find((m) => valueOf(m.id) !== 'default' && m.resolvedModel === v) || null;
}

function keep(kept, now = {}) {
  const offered = Array.isArray(now.offered) ? now.offered : [];
  const locked = Array.isArray(now.locked) ? now.locked : [];
  const heldBy = String(now.heldBy || '');
  const account = String(now.account || '');
  const choice = valueOf(now.selection);
  let k = kept && typeof kept === 'object' && kept.row ? kept : null;
  if (k && k.heldBy !== heldBy) k = null;
  const all = [...offered, ...locked];
  const found = choice ? rowFor(all, PROVIDER + choice) : null;
  if (found && heldBy) {
    k = valueOf(found.id) === 'default' ? null
      : { row: { ...found, id: PROVIDER + choice }, locked: locked.includes(found), heldBy, account };
  }
  const add = k && valueOf(k.row.id) === choice && k.account === account && !rowFor(all, k.row.id) ? { row: k.row, locked: k.locked } : null;
  return { kept: k, add };
}

module.exports = { rowFor, keep };
