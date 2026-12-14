// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * initialize for the checks of how the Codex engine picks its program (src/engines/codex/index.js program()): the
 * userAgent is FAKE_CODEX_USER_AGENT, which the launcher the check made sets, so that the log says which build ran.
 */

function handle(method, params, fake) {
  if (method !== 'initialize' || !process.env.FAKE_CODEX_USER_AGENT) return false;
  fake.reply({ userAgent: process.env.FAKE_CODEX_USER_AGENT, codexHome: process.env.CODEX_HOME || '/nowhere', platformFamily: 'unix', platformOs: 'linux' });
  return true;
}

module.exports = { handle };
