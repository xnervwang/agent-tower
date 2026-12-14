// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's queue as test/fake-codex/conv.js keeps it, with the answers to thread/queue/list held back on request, for
 * test/parts/96s-codex-compat2.js: on a slower machine a turn Codex starts from its queue can be over before the list
 * read its thread/queue/changed asked for has come back. Loaded through FAKE_CODEX_EXTRA in place of conv.js.
 *
 *   fake/holdQueueLists    from now on, each thread/queue/list is answered only at fake/giveQueueLists, with the queue
 *                          as it was when the request came
 *   fake/giveQueueLists    the held answers go out, oldest first, before this request's own answer
 * Every other method is conv.js's.
 */
const conv = require('./conv');

let holding = false;
const held = [];

function handle(method, params, fake) {
  if (method === 'fake/holdQueueLists') { holding = true; fake.reply({}); return true; }
  if (method === 'fake/giveQueueLists') {
    holding = false;
    for (const give of held.splice(0)) give();
    fake.reply({});
    return true;
  }
  if (method === 'thread/queue/list' && holding) {
    return conv.handle(method, params, { ...fake, reply: (result) => { held.push(() => fake.reply(result)); } });
  }
  return conv.handle(method, params, fake);
}

module.exports = { handle };
