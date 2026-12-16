// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An app-server stopped as a message comes, for test/parts/96zp-relaystop-host-stop.js and
 * test/parts/96zr-relaysteer-steer-stop.js, loaded through FAKE_CODEX_EXTRA. Codex given SIGTERM goes on for a moment;
 * this stand-in goes on until its input closes, so that a request written to it before it was stopped always reaches it
 * and is in its log, and one written after never does, whatever order the two processes run in.
 *
 * A turn/start or turn/steer of a message that begins with "hold" gets no answer, as from a Codex stopped before it
 * answered.
 */
process.on('SIGTERM', () => {});

const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';

module.exports = {
  handle(method, params) {
    return (method === 'turn/start' || method === 'turn/steer') && /^hold\b/.test(textOf(params));
  },
};
