// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/vscode/chat/lib/cx-scope.js, loaded through FAKE_CODEX_EXTRA: thread/start
 * numbers its threads after the process's own id, so that the stand-ins of two windows, each started with the same
 * settings, never give two conversations one id, as two Codex app-servers do not.
 */
let n = 0;
const ASKING = Object.freeze({ approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });

function handle(method, params, fake) {
  if (method !== 'thread/start') return false;
  const own = (process.pid % 0x10000).toString(16).padStart(4, '0');
  const t = fake.thread(`01a2${own}-0000-7000-8000-${String(++n).padStart(12, '0')}`, params.cwd || '/w');
  fake.threads.set(t.id, t);
  fake.reply({ thread: t, model: params.model || 'gpt-test', modelProvider: 'test', reasoningEffort: 'medium', ...ASKING });
  return true;
}

module.exports = { handle };
