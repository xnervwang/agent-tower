// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * experimentalFeature/list for the checks of the memories part of src/engines/codex/settings.js, answered as Codex
 * 0.177.4 answers it: with no thread, or with a thread this stand-in started or resumed, the features in two pages with
 * memories on; with any other thread (one started with no folder has none here) it fails "thread not found: <id>", as
 * Codex answers for a thread it has not loaded. memory/status answers as for a CODEX_HOME with no memories yet.
 */

const FEATURES = [{ name: 'analytics_plan_history', stage: 'beta', enabled: false }, { name: 'memories', stage: 'stable', enabled: true }]
  .map((f) => Object.freeze({ ...f, displayName: null, description: null, announcement: null, defaultEnabled: false }));

function handle(method, params, fake) {
  if (method === 'memory/status') { fake.reply({ v2ConsolidatedThreads: 0, v2Ready: true }); return true; }
  if (method !== 'experimentalFeature/list') return false;
  const id = params && params.threadId ? String(params.threadId) : '';
  if (id && !fake.threads.has(id)) { fake.fail(`thread not found: ${id}`); return true; }
  if (params && params.cursor === 'f2') fake.reply({ data: FEATURES.slice(1), nextCursor: null });
  else fake.reply({ data: FEATURES.slice(0, 1), nextCursor: 'f2' });
  return true;
}

module.exports = { handle };
