// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An app-server that goes on for a moment after it is told to stop, as Codex does, loaded through FAKE_CODEX_EXTRA. With
 * FAKE_LINGER_EXIT_MS it leaves that many milliseconds after its input closes, SIGTERM or not, still holding the writer
 * locks of its threads (channel-move.js): another app-server's thread/resume of one meanwhile is refused, and the
 * engine tries it again (src/engines/codex/index.js resume()). It stays under the time stop() gives an app-server
 * before SIGKILL (src/engines/codex/app-server.js KILL_AFTER_MS).
 */
const ms = Number(process.env.FAKE_LINGER_EXIT_MS) || 0;
if (ms > 0) {
  process.on('SIGTERM', () => {});
  const exit = process.exit.bind(process);
  process.exit = (code) => { setTimeout(() => exit(code), ms); };
}

module.exports = { handle: () => false };
