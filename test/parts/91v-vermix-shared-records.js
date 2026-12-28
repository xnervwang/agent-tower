// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three files in the shared folder that windows of several builds write: a project's session list record
 * (src/session-store.js), the machine's Recently closed (src/closed-history.js) and the message counts of conversation
 * pairs (src/messages.js pairs.json). A later build that keeps one in a newer format and a window of this build take
 * turns for twenty rounds: whatever this build's window does, the later build's file is left byte for byte, never
 * deleted, and nothing of it is taken up; this window's own changes still show in it. The hourly pass of a session list
 * whose record is newer neither archives nor deletes. A file of this build's format, or of an earlier one, is written
 * as before. Ids, titles and times are made up.
 */
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'session-store.js'));
  const C = require(path.join(root, 'src', 'closed-history.js'));
  const M = require(path.join(root, 'src', 'messages.js'));
  const ROUNDS = 20;
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };
  const k = (id) => JSON.stringify(['codex', id]);
  const at0 = Date.parse('2026-12-01T10:00:00.000Z');

  /* ── The session list record of one project ── */
  {
    const dir = tmp('vermix-store');
    const key = 'a1b2c3d4e5f60718';
    const file = path.join(dir, `${key}.json`);
    /* The later build writes the record in its format each round, with a pin of its own the shape this build reads. */
    const later = (i) => {
      const body = JSON.stringify({ format: S.FORMAT + 1, label: 'later', groups: {}, s: { [k('kept')]: { p: [true, at0 + i] } }, imported: {}, sweepAt: 0, more: i }) + '\n';
      fs.writeFileSync(file, body);
      return body;
    };
    let changed = 0, gone = 0, shown = 0, taken = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      const body = later(i);
      const st = S.createStore({ dir, key, label: 'p', now: () => at0 + 1000 * i });
      st.pin([['codex', `mine-${i}`]], true);
      st.setGroup([['codex', `mine-${i}`]], null);
      st.flush();
      if (st.record('codex', `mine-${i}`).pinned) shown++;
      if (st.record('codex', 'kept').pinned) taken++;
      st.dispose();
      const now = read(file);
      if (now === null) gone++;
      else if (now !== body) changed++;
    }
    eq([changed, gone], [0, 0], `session list record: over ${ROUNDS} rounds of a later build writing it in a newer format and this build's window changing it, the file is left byte for byte and never deleted`);
    eq([shown, taken], [ROUNDS, 0], 'and this window shows its own changes, taking nothing up from the newer file');

    /* This build's format, and an earlier one, are written as before. */
    for (const [what, format] of [['this build\'s', S.FORMAT], ['an earlier', S.FORMAT - 1]]) {
      fs.writeFileSync(file, JSON.stringify({ format, label: '', groups: {}, s: {}, imported: {}, sweepAt: 0 }) + '\n');
      const st = S.createStore({ dir, key, label: 'p', now: () => at0 });
      st.pin([['codex', 'own']], true);
      st.flush();
      st.dispose();
      let d = null;
      try { d = JSON.parse(read(file)); } catch (_) { d = null; }
      eq([d && d.format, !!(d && d.s && d.s[k('own')])], [S.FORMAT, true], `a record in ${what} format is written in this build's, with the change`);
    }
  }

  /* ── The hourly pass of a session list whose record a later build keeps ── */
  {
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const L = require(path.join(root, 'src', 'session-list.js'));
    const now0 = 400 * DAY;
    let clock = now0;
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('vermix-sweep-ws')) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const shared = tmp('vermix-sweep-shared');
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), shared: (n) => path.join(shared, n),
      asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
    const calls = [];
    const ev = new fake.EventEmitter();
    const conv = (id, ago) => ({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 300 * DAY,
      lastActiveAt: now0 - ago, lastReplyAt: now0 - ago, lastUserAt: now0 - ago, viewedAt: now0 - ago });
    entries.push({ id: 'codex', source: { protocol: 1, id: 'codex', label: 'codex', features: ['sessions'], sessions: [conv('idle', 20 * DAY), conv('gone', 200 * DAY)], planDir: () => '',
      listSessions: async function listSessions() { return { sessions: this.sessions, cursor: null }; }, onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, own: [] },
      runSessionAction: async (a, ids) => { calls.push([a, ids]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
      sessionForTab: () => null } });
    const list = L.createSessionList(host, { now: () => clock, since: now0 - 300 * DAY });
    const st = list.store();
    st.flush();
    const body = JSON.stringify({ format: S.FORMAT + 1, label: 'later', groups: {}, s: { [k('gone')]: { a: [true, now0 - 100 * DAY, now0 - 100 * DAY] } }, imported: {}, sweepAt: 0 }) + '\n';
    fs.writeFileSync(st.file, body);
    await list.refresh({ relist: true });
    let ran = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      clock = now0 + i * 2 * 3600e3;
      const r = await list.sweep({ now: true });
      if (r.ran) ran++;
    }
    eq([ran, calls, read(st.file) === body], [0, [], true], `hourly pass: over ${ROUNDS} passes on a record a later build keeps in a newer format, none archives or deletes anything, and the record is left as it was`);
    list.dispose();
  }

  /* ── Recently closed ── */
  {
    const dir = tmp('vermix-closed');
    const file = path.join(dir, C.FILE);
    const later = (i) => {
      const body = JSON.stringify({ format: C.FORMAT + 1, closed: [{ k: k('kept'), at: at0 + i, where: 'tab', p: 'x' }], more: i }) + '\n';
      fs.writeFileSync(file, body);
      return body;
    };
    let changed = 0, gone = 0, shown = 0, taken = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      const body = later(i);
      const h = C.createClosedHistory({ dir, now: () => at0 + 1000 * i });
      h.add([{ k: k(`mine-${i}`), at: at0 + 1000 * i, where: 'tab', p: 'p' }]);
      h.flush();
      const ks = h.list().map((e) => e.k);
      if (ks.includes(k(`mine-${i}`))) shown++;
      if (ks.includes(k('kept'))) taken++;
      h.dispose();
      const now = read(file);
      if (now === null) gone++;
      else if (now !== body) changed++;
    }
    eq([changed, gone], [0, 0], `Recently closed: over ${ROUNDS} rounds of a later build writing it in a newer format and this build's window closing conversations, the file is left byte for byte and never deleted`);
    eq([shown, taken], [ROUNDS, 0], 'and this window lists its own closings, taking nothing up from the newer file');

    fs.writeFileSync(file, JSON.stringify({ format: C.FORMAT, closed: [] }) + '\n');
    const h = C.createClosedHistory({ dir, now: () => at0 });
    h.add([{ k: k('own'), at: at0, where: '', p: '' }]);
    h.flush();
    h.dispose();
    let d = null;
    try { d = JSON.parse(read(file)); } catch (_) { d = null; }
    eq([d && d.format, d && Array.isArray(d.closed) && d.closed.map((e) => e.k)], [C.FORMAT, [k('own')]], 'a file of this build\'s format is written with the closing');
  }

  /* ── The message counts of conversation pairs ── */
  {
    const home = tmp('vermix-pairs');
    const file = path.join(home, M.DIR, M.PAIRS);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const later = (i) => {
      const body = JSON.stringify({ format: M.PAIRS_FORMAT + 1, max: 1, pairs: [{ a: 'a', b: 'b', sent: [at0 + i], notice: { at: at0 + i, n: 1, until: at0 + 600e3, from: 'a', titles: {} } }], more: i });
      fs.writeFileSync(file, body);
      return body;
    };
    let changed = 0, gone = 0, counted = 0, taken = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      const body = later(i);
      const at = at0 + 1000 * i;
      const r = await M.countMessage(home, 'a', 'b', at, { a: 'A', b: 'B' });
      if (r.counted) counted++;
      await M.giveBack(home, 'a', 'b', at);
      await M.writeMax(home, 30 + i);
      if (M.limitNotices(home).length) taken++;
      const now = read(file);
      if (now === null) gone++;
      else if (now !== body) changed++;
    }
    eq([changed, gone], [0, 0], `pairs.json: over ${ROUNDS} rounds of a later build writing it in a newer format and this build counting, giving back and setting the limit, the file is left byte for byte and never deleted`);
    eq([counted, taken], [ROUNDS, 0], 'and each message goes through uncounted, taking neither the limit nor a refusal record up from the newer file');

    fs.writeFileSync(file, JSON.stringify({ format: M.PAIRS_FORMAT, max: 30, pairs: [] }));
    await M.countMessage(home, 'a', 'b', at0, {});
    let d = null;
    try { d = JSON.parse(read(file)); } catch (_) { d = null; }
    eq([d && d.format, d && d.pairs.length], [M.PAIRS_FORMAT, 1], 'a file of this build\'s format is written with the count');
  }
};
