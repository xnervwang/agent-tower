// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The reads about one thread, for the checks of src/engines/codex/unstarted.js, answered as Codex 0.177.4 answers them.
 * For a thread this stand-in started or resumed, thread/backgroundTerminals/list lists none, thread/goal/get gives no
 * goal and mcpServerStatus/list lists one server; for any other thread (one started with no folder has none here), and
 * for the threads FAKE_CODEX_NOT_LOADED names, separated by commas, each fails "thread not found: <id>", as Codex
 * answers for a thread it has not loaded. mcpServerStatus/list with no thread lists the same server.
 */

const READS = new Set(['thread/backgroundTerminals/list', 'thread/goal/get', 'mcpServerStatus/list']);
const SERVER = Object.freeze({ name: 'docs', authStatus: 'unsupported', tools: { search: { name: 'search', title: 'Search the docs' } } });

function handle(method, params, fake) {
  if (!READS.has(method)) return false;
  const id = params && params.threadId ? String(params.threadId) : '';
  const gone = new Set((process.env.FAKE_CODEX_NOT_LOADED || '').split(',').filter(Boolean));
  if (id && (!fake.threads.has(id) || gone.has(id))) { fake.fail(`thread not found: ${id}`); return true; }
  if (method === 'thread/backgroundTerminals/list') fake.reply({ data: [], nextCursor: null });
  else if (method === 'thread/goal/get') fake.reply({ goal: null });
  else fake.reply({ data: [SERVER], nextCursor: null });
  return true;
}

module.exports = { handle };
