// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether who supervises which conversation changed since the last look, for a window while the conversation host keeps
 * the supervisors (src/supervisors/window.js). The host changes the table then, and the window runs no pass of its own:
 * without this it would not tell its chat pages (src/host.js stewardsMoved), and a page that was open before a
 * conversation got its supervisor would go on drawing that supervisor's messages as any other conversation's.
 *
 * createTableWatch({ dir, stewardsOf }) gives changed(): true the first time and whenever a managed conversation's
 * supervisors or its lead differ from the last call. `stewardsOf(key)` is the service's (src/supervisors/service.js).
 *
 * No editor API here.
 */
const table = require('./table');

function createTableWatch({ dir, stewardsOf }) {
  let last = null;
  return function changed() {
    let now = '';
    try {
      const t = table.state(dir).table;
      const keys = [...new Set(Object.values(t).flatMap((e) => (e && Array.isArray(e.manages) ? e.manages : [])))].sort();
      now = JSON.stringify(keys.map((k) => [k, (stewardsOf(k) || []).map((s) => [s.key, s.lead === true])]));
    } catch (_) { return false; }
    if (now === last) return false;
    last = now;
    return true;
  };
}

module.exports = { createTableWatch };
