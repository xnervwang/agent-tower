// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation started with no folder open, as Codex's own page starts one: its page opens as a new one's does,
 * and each message sent from it is refused with the words Codex's page says then, reaching neither Codex nor the
 * model. Codex would run a thread started with no folder in the app-server's own working folder, which is the extension
 * host's, so no thread is started for it: the conversation has an id of the shape of Codex's thread ids (UUID version
 * 7) made here, and the engine keeps it with the conversations sent no message (src/engines/unsent-ids.js), with no
 * folder. The tab VS Code restores after the extension host restarts (as it does when the window's first folder is
 * added) then opens it again as it was, still refusing, as Codex's page goes on refusing in the tab it opened without
 * a folder; a conversation started after that has the folder.
 *
 *   NO_FOLDER          the sentence Codex's page says
 *   threadId(now?)     a new id of that shape, its first 48 bits the time in milliseconds
 *   folderless(entry)  whether an entry of unsent-ids.js is one of these: its folder is ''
 *   refusal(at)        the turnEnd a send() resolves with: reason 'error', error { kind: 'unavailable', message:
 *                      NO_FOLDER, noFolder: true }
 */
const { randomBytes } = require('crypto');

const NO_FOLDER = 'Please open a folder or workspace to continue';

function threadId(now = Date.now()) {
  const b = randomBytes(16);
  let t = Math.max(0, Math.floor(Number(now) || 0));
  for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const folderless = (entry) => !!entry && typeof entry === 'object' && !String(entry.cwd || '');

const refusal = (at = Date.now()) => ({ type: 'turnEnd', turnId: '', reason: 'error', at, error: { kind: 'unavailable', message: NO_FOLDER, noFolder: true } });

module.exports = { NO_FOLDER, threadId, folderless, refusal };
