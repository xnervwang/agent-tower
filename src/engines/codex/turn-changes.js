// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of the files a live turn changed when Codex sends no turn/diff/updated for them, as it does not for a change
 * the user approved before Codex applied it: the turn would end with no change card, while a replay of the same turn
 * has one (the mapper's historyEvents builds it from the turn's applied file changes). This gives the same row at the
 * turn's end, from the same changes (items.js turnChangesOf), before its turnEnd. A turn Codex sent its own row for
 * keeps that one alone.
 *
 * createTurnChanges() is one per live mapper:
 *   item(item, turnId)      an item Codex finished in turn `turnId`; applied file changes are kept for it
 *   given(turnId)           Codex sent the turn's own turn/diff/updated row
 *   end(turnId, cwd, at)    the row for the turn's end, or null; forgets the turn either way
 */
const items = require('./items');
const native = require('./native');

/* As long as a replayed row's text may be (mapper.js TEXT_MAX). */
const TEXT_MAX = 200000;
const clip = (s) => (s.length > TEXT_MAX ? `${s.slice(0, TEXT_MAX)}…` : s);
/* A turn's changes are kept until it ends; these many turns at most, should an end never come. */
const TURNS_KEPT = 16;

function createTurnChanges() {
  const changes = new Map();
  const given = new Set();
  const keep = (map, id) => { while (map.size > TURNS_KEPT) map.delete(map.keys().next().value); return id; };
  return {
    item(item, turnId) {
      if (!item || item.type !== 'fileChange' || item.status !== 'completed' || !turnId) return;
      const id = String(turnId);
      const list = changes.get(id) || [];
      if (list.some((it) => it.id === item.id)) return;
      list.push(item);
      changes.set(keep(changes, id), list);
    },
    given(turnId) {
      if (!turnId) return;
      given.add(String(turnId));
      while (given.size > TURNS_KEPT) given.delete(given.values().next().value);
    },
    end(turnId, cwd, at) {
      const id = String(turnId || '');
      const list = changes.get(id);
      const had = given.has(id);
      changes.delete(id);
      given.delete(id);
      if (!id || had || !list) return null;
      const turn = items.turnChangesOf(list, String(cwd || ''));
      if (!turn) return null;
      return native.other('turn/diff/updated', items.diffTitleOf(turn.files), at, { id: `diff:${id}`, turnId: id, status: 'done', text: clip(turn.diff), detail: { files: turn.files } });
    },
  };
}

module.exports = { createTurnChanges };
