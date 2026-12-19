// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in for the opencode and the codex that Open a New opencode Session in Terminal and Open a New Codex Session in
 * Terminal start in a terminal (lib/agent-terminal-open.js), and for Codex's app-server behind the same channel:
 *
 *   app-server among its arguments   it is test/fake-codex-app-server.js, which a Codex conversation's page runs on
 *   --help                           it prints a help that lists --no-daemon, as codex 0.179's does
 *   anything else                    as the program in the terminal: it appends one JSON line { args, cwd, env } to the
 *                                    file TERMINAL_STAND_IN_LOG names, `env` holding the variables named in
 *                                    TERMINAL_STAND_IN_KEYS (separated by commas), waits TERMINAL_STAND_IN_HOLD_MS (0
 *                                    without it) and ends with exit code 0
 */
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);

if (args.includes('app-server')) {
  require(path.join(__dirname, '..', '..', '..', 'fake-codex-app-server.js'));
} else if (args.includes('--help')) {
  process.stdout.write('Usage: codex [OPTIONS] [PROMPT]\n\nOptions:\n      --no-daemon\n          Run without the shared background server, even if it is already running\n\n  -h, --help\n          Print help\n');
} else {
  const keys = String(process.env.TERMINAL_STAND_IN_KEYS || '').split(',').map((k) => k.trim()).filter(Boolean);
  const env = Object.fromEntries(keys.map((k) => [k, process.env[k] === undefined ? null : process.env[k]]));
  const log = process.env.TERMINAL_STAND_IN_LOG || '';
  if (log) fs.appendFileSync(log, `${JSON.stringify({ args, cwd: process.cwd(), env })}\n`);
  process.stdout.write(`terminal stand-in: ${args.join(' ') || '(no arguments)'}\n`);
  setTimeout(() => process.exit(0), Number(process.env.TERMINAL_STAND_IN_HOLD_MS) || 0);
}
