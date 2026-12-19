// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the program's model list drops the model a Claude Code conversation chose, the page's model list still shows a
 * row for it, as Claude Code's panel keeps its session's own model row. While the list has a row for the choice and the
 * choice is held on a running program (conversation.js pickHeldBy), that row is remembered, marked locked if the
 * account cannot use that model. A later list without a row for the choice gets the remembered row back, placed after
 * the models on offer, or after the locked models for a locked row. This lasts while the choice, the run of the program
 * that holds it and the account the list is for stay the same. Nothing is remembered for a choice of Default, and the
 * row is forgotten when the program ends or another run starts.
 *
 *   rowFor(rows, selection)   the row of `rows` (page rows, { id: 'claude/<value>', resolvedModel }) that names the
 *                             choice `selection` (a 'claude/<value>' id), as the panel finds it: Default for none; else
 *                             the row of that value, else a row other than Default that resolves to that model; null
 *                             for none
 *   keep(kept, now)           { kept, add }: what is remembered after `now` ({ offered, locked, selection, heldBy,
 *                             account }, `heldBy` being pickHeldBy()), and the row the list gets back, { row, locked },
 *                             or null.
 *                             `kept` is what keep() last gave, or null
 *
 * Both functions are pure.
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
