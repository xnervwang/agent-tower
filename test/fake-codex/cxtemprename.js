// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's list of the conversations started and sent a message here, for the window step of a temporary conversation's
 * rename and deletion (test/vscode/chat/lib/cx-cxtemprename.js): as Codex lists a thread once its first turn has
 * written it down, thread/list gives each thread a turn was started in, under the name thread/name/set gave it, with
 * the time of its last turn, and no more once thread/delete deleted it. thread/list with ancestorThreadId, and the fake's
 * other answers, are left to the fake.
 */
const written = new Map();
const nowSeconds = () => Math.floor(Date.now() / 1000);

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  if (method === 'turn/start' && id) {
    const was = written.get(id);
    written.set(id, { name: was ? was.name : null, createdAt: was ? was.createdAt : nowSeconds(), updatedAt: nowSeconds() });
    return false;
  }
  if (method === 'thread/name/set' && written.has(id)) { written.get(id).name = String(params.name || ''); return false; }
  if (method === 'thread/delete') { written.delete(id); return false; }
  if (method === 'thread/list' && !(params && params.ancestorThreadId) && !(params && params.archived)) {
    const data = [...written].map(([tid, w]) => {
      const t = fake.threads.get(tid) || fake.thread(tid, '/w');
      return { ...t, name: w.name, turns: [], createdAt: w.createdAt, updatedAt: w.updatedAt };
    });
    fake.reply({ data, nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle };
