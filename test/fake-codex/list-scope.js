// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the stand-in app-server answers for test/parts/96gb-codex-list-scope.js, which checks which rows in a Codex
 * listing trigger further engine requests for questions, goals and turns.
 *   FAKE_CODEX_SCOPE   JSON { threads: [{ id, cwd }], moved: { thread id: folder } }: When a thread/list request names
 *                      folders, it returns only entries from `threads` whose cwd matches one of those folders. When the
 *                      request asks for the most recent conversations on the machine without naming a folder, it
 *                      returns all entries from `threads`. A thread/list that asks for sub-agents, archived threads or
 *                      named threads (ancestorThreadId, archived, includedThreadIds), or whose sourceKinds leaves out
 *                      appServer, gets an empty list. If a thread has an entry in `moved`, thread/read returns the
 *                      thread with the folder specified there, matching how Codex reports the folder where a
 *                      conversation continued. thread/turns/list, thread/items/list and thread/goal/get answer with
 *                      nothing, for any thread.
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
