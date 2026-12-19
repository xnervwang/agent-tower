// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For the window step host-wake (test/vscode/chat/lib/host-wake.js), loaded through FAKE_CODEX_EXTRA: Codex's list of
 * the threads that have had a turn started, kept in the JSON file named by FAKE_CODEX_WAKE_FILE. Codex records a thread
 * once its first turn starts and lists it from then on, including to a new app-server started after the old one
 * stopped, as happens when Stop Background Conversations stops the conversation host; the fake by itself lists only
 * its demo thread. This file answers only thread/list without ancestorThreadId or archived; the fake handles the rest.
 */
const fs = require('fs');

const file = process.env.FAKE_CODEX_WAKE_FILE || '';
const nowSeconds = () => Math.floor(Date.now() / 1000);
const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (_) { return {}; } };
const write = (d) => { try { fs.writeFileSync(`${file}.tmp`, JSON.stringify(d)); fs.renameSync(`${file}.tmp`, file); } catch (_) { /* not kept */ } };

function handle(method, params, fake) {
  if (!file) return false;
  const id = String((params && params.threadId) || '');
  if (method === 'turn/start' && id) {
    const d = read();
    const t = fake.threads.get(id);
    d[id] = { cwd: (d[id] && d[id].cwd) || (t && t.cwd) || '/w', createdAt: (d[id] && d[id].createdAt) || nowSeconds(), updatedAt: nowSeconds(),
      preview: (d[id] && d[id].preview) || ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '' };
    write(d);
    return false;
  }
  if (method === 'thread/list' && !(params && params.ancestorThreadId) && !(params && params.archived)) {
    const data = Object.entries(read()).map(([tid, w]) => ({ ...(fake.threads.get(tid) || fake.thread(tid, w.cwd)), cwd: w.cwd, preview: w.preview, turns: [],
      createdAt: w.createdAt, updatedAt: w.updatedAt }));
    fake.reply({ data, nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle };
