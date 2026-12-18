// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Building the session list's rows asks for each row's supervisors (src/session-list.js supervisorsLine), and each
 * answer comes from the window's supervisor table (src/supervisors/table.js snapshot). A pass over hundreds of rows
 * reads the table file and looks for its lock a few times at most, not once for each row: with no table file yet, as
 * in a window that never had a supervisor, and with one.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
  const ROWS = 600, at = Date.now() - 3600e3;
  let views = null;
  const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
    views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
    viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
  b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-table-reads')) }];
  const ev = new b.vscode.EventEmitter();
  const rows = Array.from({ length: ROWS }, (_, i) => ({ sessionId: `s${i}`, title: `Row ${i}`, cwd: '/w', running: false, activity: 'stopped',
    lastActiveAt: at - i * 1000, lastReplyAt: at - i * 1000 }));
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'supervise'], onDidChangeSessions: ev.event,
    listConversations: async () => [], onDidChangeConversations: ev.event, listSessions: async () => ({ sessions: rows, cursor: null }),
    sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
    runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }) });
  await until(() => views && views._parts.supervisors().service());
  const svc = views && views._parts.supervisors().service();
  const file = path.join(svc ? svc.dir : path.join(b.home, 'supervisors'), 'stewards.json');

  /* The list built again after a change of its rows, with every read of the table file, look for its lock and stat of
     it counted while snapshot() builds the rows. */
  const pass = async (title) => {
    rows[0] = { ...rows[0], title, lastActiveAt: Date.now() };
    ev.fire();
    await wait(600);
    const seen = { read: 0, lock: 0, stat: 0 };
    const real = { readFileSync: fs.readFileSync, existsSync: fs.existsSync, statSync: fs.statSync };
    const ours = (p) => String(p) === file;
    fs.readFileSync = function (p, ...a) { if (ours(p)) seen.read++; return real.readFileSync.call(this, p, ...a); };
    fs.existsSync = function (p) { if (String(p) === `${file}.lock`) seen.lock++; return real.existsSync.call(this, p); };
    fs.statSync = function (p, ...a) { if (ours(p)) seen.stat++; return real.statSync.call(this, p, ...a); };
    let snap = null;
    try { snap = b.api.sessionHistory.snapshot(); } finally { Object.assign(fs, real); }
    return { snap: snap || { rows: [] }, seen };
  };

  eq([!!svc, fs.existsSync(file)], [true, false], 'the window keeps the supervisors, and has no table file yet');
  const none = await pass('Row 0 renamed');
  eq([none.snap.rows.length, none.snap.rows[0] && none.snap.rows[0].title, none.seen.stat >= ROWS], [ROWS, 'Row 0 renamed', true],
    `with no table file, the list built its ${ROWS} rows again and asked for each row's supervisors (${none.seen.stat} looks at the file)`);
  eq(none.seen.read + none.seen.lock <= 4, true,
    `and tried to read the missing file ${none.seen.read} times and looked for its lock ${none.seen.lock} times, not once for each row`);

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 5, stewards: { 'codex:s1': { manages: ['codex:s2'], names: { 'codex:s2': 'Row 2' }, at: 1 } } }));
  const kept = await pass('Row 0 renamed again');
  const hover = (kept.snap.rows.find((r) => r.id === 's2') || {}).hover || '';
  eq([kept.snap.rows[0] && kept.snap.rows[0].title, /^Supervisors: s1 \(lead/m.test(hover)], ['Row 0 renamed again', true],
    "with a table file, the list built its rows again, and the row the table's supervisor manages names it as its lead in its hover");
  eq(kept.seen.read + kept.seen.lock <= 2, true,
    `and read the file ${kept.seen.read} times and looked for its lock ${kept.seen.lock} times for ${ROWS} rows, not once for each row`);
  b.close();
};
