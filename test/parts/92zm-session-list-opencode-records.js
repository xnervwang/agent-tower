// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode conversations in the session list while reading OpenCode's records takes longer than PAGE_MS
 * (chat/src/host/session-source.js READ_WAIT_MS). The list, OpenCode's source and its index of the records
 * (chat/src/opencode/session-index.js) are the real ones; only the private server that reads the records
 * (`opencode api session.list --standalone`) is a stand-in, which answers when the check lets it. While a turn runs
 * somewhere, OpenCode writes its database all the time, and once the index's hold has passed every reading reads the
 * whole list again. A window whose folders hold more than one page of conversations gets the rows read last at once
 * and the new ones once the reading is done, and the list never says that OpenCode did not list its conversations in
 * time. The rows are those a reading with nothing slow gives: the same fields, a subagent's session left out, and
 * only the window's folders; a new conversation, a rename and a deletion show once the reading is done.
 */
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600e3;
const MIN = 60e3;
const HERE = 600;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const { createSessionSource } = require(path.join(root, 'chat', 'src', 'host', 'session-source.js'));
  const { createSessionIndex, HOLD_MS } = require(path.join(root, 'chat', 'src', 'opencode', 'session-index.js'));
  const now0 = 700 * DAY;
  let clock = now0;
  const now = () => clock;
  const dir = tmp('opencode-records');
  const db = path.join(dir, 'opencode.db');
  fs.writeFileSync(db, 'db');
  fs.writeFileSync(`${db}-wal`, '');
  /* A turn that runs somewhere writes the database. */
  const write = () => fs.appendFileSync(`${db}-wal`, 'x');

  /* OpenCode's sessions: HERE in the window's folder /w, one subagent's session there, and one in another folder. */
  const sessions = [];
  const row = (id, title, cwd, extra = {}) => ({ id, title, location: { directory: cwd }, time: { created: now0 - 2 * DAY, busy: now0 - DAY, idle: now0 - DAY + 1000 }, ...extra });
  for (let i = 0; i < HERE; i++) sessions.push(row(`ses_${String(i).padStart(4, '0')}records`, `Conversation ${i}`, '/w'));
  sessions.push(row('ses_kidrecords', 'Subagent', '/w', { parentID: 'ses_0000records' }));
  sessions.push(row('ses_farrecords', 'Elsewhere', '/elsewhere'));

  /* The private server: 'answer' answers at once, 'held' waits for release(). */
  const server = { mode: 'answer', held: [], calls: 0 };
  const answer = () => JSON.stringify({ data: sessions, cursor: { next: null } });
  const execFile = (bin, args, opts, cb) => {
    server.calls++;
    if (server.mode === 'held') server.held.push(cb);
    else setImmediate(() => cb(null, answer(), ''));
  };
  const release = () => { for (const cb of server.held.splice(0)) cb(null, answer(), ''); };

  function sourceOf() {
    const index = createSessionIndex({
      found: async () => ({ path: '/opencode', version: { major: 2, minor: 4, patch: 1, text: '2.4.1' } }),
      paths: async () => ({ db, state: path.join(dir, 'state') }), store: async () => null, execFile, env: {}, now,
      readsFile: path.join(dir, 'reads.json'), rowsFile: path.join(dir, 'rows.json'), statsFile: path.join(dir, 'stats.json'),
    });
    const elsewhere = {
      scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), tabsStamp: async () => '',
      placesOf: () => [], kindOf: (r) => (r.parentId ? 'subagent' : 'user'), noteRuns: () => ({}),
    };
    return createSessionSource({
      index, elsewhere, manager: { has: () => false, snapshot: () => null, ids: () => [] }, platform: 'linux', now,
      ours: () => false, holder: () => null, open: async () => true, create: async () => '', canRename: () => true, rename: async () => {},
      remove: async () => {}, canFork: () => false, fork: async () => {},
      setInterval: () => 0, clearInterval: () => {},
      /* The wait for a slow reading, made short: the list gives a page 50 ms. */
      setTimeout: (fn) => setTimeout(fn, 1), clearTimeout: (t) => clearTimeout(t),
    });
  }

  function windowWith(source) {
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const said = [];
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), storageDir: '', say: (l) => said.push(l),
      shared: (name) => path.join(tmp('opencode-records-shared'), name), asksOf: () => 0, open: async () => 'sent',
      settings: () => ({ archiveAfterDays: 0, deleteArchived: false }) };
    const src = {
      protocol: 1, id: 'opencode', label: 'OpenCode', planDir: () => '',
      features: ['sessions'],
      listSessions: (a) => source.listSessions(a),
      onDidChangeSessions: source.onDidChangeSessions,
      sessionActions: { open: ['tab', 'sidebar'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      sessionForTab: () => null,
    };
    entries.push({ id: 'opencode', source: src });
    const sl = L.createSessionList(host, { now, pageMs: 50, since: now0 - 300 * DAY });
    return { sl, said };
  }
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  const problemsOf = (sl) => sl.model().problems.map((p) => p.text);
  const shown = (sl) => sl.rows().filter((r) => !r.hidden);
  const LINE = 'OpenCode did not list its conversations in time';
  /* The source's rows, or 'no answer' when it gives none within two seconds. */
  const listed = (source) => Promise.race([source.listSessions({ folders: ['/w'], limit: 2000 }).then((r) => r.sessions),
    new Promise((done) => { const t = setTimeout(() => done('no answer'), 2000); if (t.unref) t.unref(); })]);
  const byId = (rows) => (Array.isArray(rows) ? rows.slice().sort((a, b) => (a.sessionId < b.sessionId ? -1 : 1)) : rows);
  /* 'same' when `a` and `b` list the same rows field for field, else the first row that differs, or why. */
  const compare = (a, b) => {
    if (!Array.isArray(a) || !Array.isArray(b)) return `not rows: ${Array.isArray(a) ? '' : JSON.stringify(a)} ${Array.isArray(b) ? '' : JSON.stringify(b)}`.trim();
    if (a.length !== b.length) return `${a.length} rows, not ${b.length}`;
    const i = a.findIndex((r, k) => JSON.stringify(r) !== JSON.stringify(b[k]));
    return i < 0 ? 'same' : `${JSON.stringify(a[i])} is not ${JSON.stringify(b[i])}`;
  };

  const source = sourceOf();
  const { sl, said } = windowWith(source);
  try {
    await sl.refresh();
    eq([shown(sl).length, problemsOf(sl)], [HERE, []], 'the first reading lists the folder\'s conversations, more than one page of them');
    const first = byId(await listed(source));

    /* A turn runs somewhere for four minutes: every minute the database has changed, the hold has passed, and the
       reading of the records takes longer than PAGE_MS. */
    server.mode = 'held';
    const calls = server.calls;
    for (let i = 0; i < 4; i++) {
      write();
      clock += MIN;
      await sl.refresh({ relist: true });
      await settle();
    }
    eq(server.calls - calls, 1, 'the slow reading is the one in progress: it is not started again while it runs');
    eq([problemsOf(sl), said.filter((l) => /OpenCode did not answer within/.test(l)).length], [[], 0],
      'four minutes of readings that take longer than PAGE_MS: each gives the rows in time, and the list never says OpenCode did not list them');
    eq(problemsOf(sl).includes(LINE), false, 'no line above the rows');
    eq([shown(sl).length, compare(byId(await listed(source)), first)], [HERE, 'same'], 'while it runs, the rows are those read last, field for field');

    /* What the slow reading brings: a new conversation, a rename and a deletion. */
    sessions.unshift(row('ses_newrecords', 'Started meanwhile', '/w'));
    sessions.find((s) => s.id === 'ses_0001records').title = 'Renamed meanwhile';
    sessions.splice(sessions.findIndex((s) => s.id === 'ses_0002records'), 1);
    release();
    await settle();
    await sl.refresh();
    const titleOf = (id) => (shown(sl).find((r) => r.sessionId === id) || {}).title;
    eq([titleOf('ses_newrecords'), titleOf('ses_0001records'), titleOf('ses_0002records'), shown(sl).length],
      ['Started meanwhile', 'Renamed meanwhile', undefined, HERE], 'once the reading is done, the list has the new conversation, the new title, and not the deleted one');
    eq([titleOf('ses_kidrecords'), titleOf('ses_farrecords')], [undefined, undefined], 'a subagent\'s session and one in another folder are not listed');

    /* The same records read with nothing slow give the same rows. */
    server.mode = 'answer';
    clock += HOLD_MS + 1000;
    const plain = sourceOf();
    eq(compare(byId(await listed(source)), byId(await listed(plain))), 'same', 'the rows are those a reading with nothing slow gives, field for field');
    plain.dispose();
  } finally { sl.dispose(); source.dispose(); }
};
