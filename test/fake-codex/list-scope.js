// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the stand-in app-server answers for the checks of which rows of a Codex listing the engine reads more for
 * (test/parts/96gb-codex-list-scope.js).
 *   FAKE_CODEX_SCOPE   JSON { threads: [{ id, cwd }], moved: { thread id: folder } }: thread/list gives `threads`, those
 *                      of the folders it names when asked by folder, every one when asked for the newest of the machine;
 *                      thread/read gives a thread of `moved` that folder, as Codex gives the folder a conversation went
 *                      on in. thread/turns/list, thread/items/list and thread/goal/get answer with nothing, for any
 *                      thread.
 */
const scope = JSON.parse(process.env.FAKE_CODEX_SCOPE || '{"threads":[],"moved":{}}');

function handle(method, params, fake) {
  if (method === 'thread/list') {
    if (params.ancestorThreadId || params.archived || params.includedThreadIds) { fake.reply({ data: [], nextCursor: null }); return true; }
    const kinds = Array.isArray(params.sourceKinds) ? params.sourceKinds : [];
    if (!kinds.includes('appServer')) { fake.reply({ data: [], nextCursor: null }); return true; }
    const asked = params.cwd ? [].concat(params.cwd) : null;
    const data = scope.threads.filter((t) => !asked || asked.includes(t.cwd)).map((t) => ({ ...fake.thread(t.id, t.cwd), name: `Thread ${t.id.slice(-2)}` }));
    fake.reply({ data, nextCursor: null });
    return true;
  }
  if (method === 'thread/read' && scope.moved[params.threadId]) {
    fake.reply({ thread: fake.thread(params.threadId, scope.moved[params.threadId]) });
    return true;
  }
  if (method === 'thread/turns/list' || method === 'thread/items/list') { fake.reply({ data: [], nextCursor: null }); return true; }
  if (method === 'thread/goal/get') { fake.reply({ goal: null }); return true; }
  return false;
}

module.exports = { handle };
