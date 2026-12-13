// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * thread/backgroundTerminals/list for the checks of src/engines/codex/pending.js: the commands named, one per line, in
 * the file FAKE_CODEX_TERMINALS names, as running in every thread's background terminals.
 */
const fs = require('fs');

function handle(method, params, fake) {
  if (method !== 'thread/backgroundTerminals/list') return false;
  let lines = [];
  try { lines = fs.readFileSync(process.env.FAKE_CODEX_TERMINALS || '', 'utf8').split('\n').filter(Boolean); } catch (_) { /* none */ }
  fake.reply({ data: lines.map((command, i) => ({ command, cwd: '/w', itemId: `bg${i}`, processId: String(i + 1), osPid: null, cpuPercent: null, rssKb: null })), nextCursor: null });
  return true;
}

module.exports = { handle };
