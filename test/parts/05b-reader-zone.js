// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The reader's time zone is kept once: a notification from the chat pages and one from the side bar's views start
 * with the same time. Runs in a process of its own, so that it sees the modules the chat pages and the views load and
 * none that another part loaded.
 */
const cp = require('child_process');
const path = require('path');

/* In the child: load the chat pages and the views, then give the reader's zone to each notice-time module either of
   them reached, and read the time a notification would start with from every one of those. */
const PROBE = `
const path = require('path');
const root = process.argv[1];
const fake = require(path.join(root, 'test', 'fake-vscode.js'));
fake.install(fake.create().vscode);
const reached = (file) => {
  const found = new Set(), seen = new Set();
  const walk = (m) => {
    if (!m || seen.has(m)) return;
    seen.add(m);
    if (m.exports && typeof m.exports.setReaderZone === 'function' && typeof m.exports.stampOf === 'function') found.add(m);
    for (const c of m.children) walk(c);
  };
  require(file);
  walk(require.cache[require.resolve(file)]);
  return [...found];
};
const page = reached(path.join(root, 'chat', 'index.js')), side = reached(path.join(root, 'src', 'views.js'));
const all = [...new Set([...page, ...side])];
const at = Date.UTC(2026, 0, 2, 7, 35);
const rows = all.map((setter) => {
  setter.exports.setReaderZone(() => 'Asia/Kolkata');
  const read = (list) => list.map((m) => m.exports.stampOf(at, { now: at }));
  const out = { page: read(page), side: read(side) };
  setter.exports.setReaderZone(null);
  return out;
});
console.log(JSON.stringify({ page: page.length, side: side.length, rows }));
`;

module.exports = async ({ eq, tmp, root }) => {
  const r = cp.spawnSync(process.execPath, ['-e', PROBE, root], { cwd: root, encoding: 'utf8', timeout: 120000,
    env: { ...process.env, HOME: tmp('reader-zone-home'), USERPROFILE: tmp('reader-zone-profile') } });
  let got = null;
  try { got = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch (_) { got = { error: String(r.stderr || r.error || '').split('\n').slice(0, 3).join(' ') }; }
  /* 07:35 UTC is 13:05 in Kolkata: whichever module is given the zone, every one the chat pages or the views reached says so. */
  const rows = got && Array.isArray(got.rows) ? got.rows : null;
  eq([!!rows && got.page > 0 && got.side > 0, rows || got],
    [true, (rows || []).map((row) => ({ page: row.page.map(() => '13:05'), side: row.side.map(() => '13:05') }))],
    'the reader\'s zone given in one place is the one a chat page\'s notification and a side bar notification start with');
};
