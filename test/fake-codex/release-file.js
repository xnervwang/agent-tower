// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/fake-codex/conv.js with its held turns released from outside the process, for a window test whose app-server
 * runs in a conversation host it cannot send requests to (test/vscode/chat/lib/host-handover-queued.js). Loaded through
 * FAKE_CODEX_EXTRA in place of conv.js.
 *
 * FAKE_CODEX_RELEASE names a file. Each time its contents change from what they were when this process started, or
 * from what it last saw, the turns held in this process end as fake/release ends them; a turn held in another process
 * (the app-server of the next conversation host) is left to that process. conv.js answers every method.
 */
const fs = require('fs');
const conv = require('./conv');

const file = process.env.FAKE_CODEX_RELEASE || '';
const read = () => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; } };
/* The stand-in's helpers as the last request gave them: what a release sends its notifications with. */
let fake = null;
let seen = read();

if (file) {
  const timer = setInterval(() => {
    const now = read();
    if (now === seen) return;
    seen = now;
    if (fake) conv.handle('fake/release', {}, { ...fake, reply: () => {} });
  }, 100);
  if (typeof timer.unref === 'function') timer.unref();
}

function handle(method, params, f) {
  fake = f;
  return conv.handle(method, params, f);
}

module.exports = { handle };
