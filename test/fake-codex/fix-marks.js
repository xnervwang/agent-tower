// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zzd-codex-fix-marks.js, loaded through FAKE_CODEX_EXTRA.
 *
 *   thread/list for the folder /marks-project   the conversations FAKE_CODEX_MARKS names (the JSON of [{ id, path }]),
 *                                               idle, each with its rollout at `path` (null for none), last written
 *                                               at 1797000100 s
 */
function handle(method, params, fake) {
  if (method !== 'thread/list' || !params.cwd || params.ancestorThreadId) return false;
  const folder = [].concat(params.cwd).find((c) => /(^|[\\/])marks-project$/.test(String(c)));
  if (!folder) return false;
  const listed = JSON.parse(process.env.FAKE_CODEX_MARKS || '[]');
  fake.reply({ data: listed.map((t) => ({ ...fake.thread(t.id, folder), path: t.path == null ? null : t.path, name: `Marked ${t.id.slice(-2)}` })), nextCursor: null });
  return true;
}

module.exports = { handle };
