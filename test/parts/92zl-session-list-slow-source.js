// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A source whose list does not come back in time (src/session-list.js listOne). One reading that misses its time does
 * not put "did not list its conversations in time" above the rows: the list goes on with the rows it had, and says so
 * only once MISSES_SHOWN readings in a row have missed and the rows it shows were read STALE_SHOWN_MS ago or longer.
 * Meanwhile nothing of that source is archived on its own, as its list is not complete. A source that has not answered
 * a reading yet is not asked again until RELIST_MS after it was asked, and its answer, when it comes after its time, is
 * taken when it comes, without asking the source again. A list read in pages whose later page misses its time
 * keeps the rows the earlier reading had beyond the pages that came. Each reading that misses is logged with how many
 * missed in a row and how old the rows are, without a title. The clock is the list's own (`now`); a reading that is
 * not answered is one whose promise never settles, so nothing here waits on a timer but the 5 ms the list gives a page.
 */
const path = require('path');

const DAY = 24 * 3600e3;
const MIN = 60e3;
const A = '7a1e2f3a-0000-4000-8000-0000000000a1';
const B = '7a1e2f3a-0000-4000-8000-0000000000a2';
const C = '7a1e2f3a-0000-4000-8000-0000000000a3';

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 700 * DAY;
  let clock = now0;
  const now = () => clock;
  const conv = (id, title, days = 1) => ({ sessionId: id, title, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 60 * DAY, lastActiveAt: now0 - days * DAY, lastReplyAt: now0 - days * DAY, viewedAt: now0 - days * DAY });

  /* A window on /w with one stand-in source whose answers the checks set: 'answer' gives `rows` (in pages when `pages`
     is set), 'hang' never answers, 'late' answers only when `release()` is called, 'second' hangs on its second page. */
  function windowWith() {
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const said = [];
    const knobs = { archiveAfterDays: 0 };
    const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), storageDir: '', say: (l) => said.push(l),
      shared: (name) => path.join(tmp('slow-source-shared'), name), asksOf: () => 0, open: async () => 'sent', settings: () => ({ archiveAfterDays: knobs.archiveAfterDays, deleteArchived: false }) };
    const state = { mode: 'answer', rows: [], pages: 0, calls: 0, release: null };
    const ev = new fake.EventEmitter();
    const src = {
      protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions'], planDir: () => '',
      listSessions: ({ cursor } = {}) => {
        state.calls++;
        const all = state.rows.map((c) => Object.assign({}, c));
        if (state.mode === 'hang') return new Promise(() => {});
        if (state.mode === 'late') return new Promise((resolve) => { state.release = (rows) => resolve({ sessions: rows.map((c) => Object.assign({}, c)), cursor: null }); });
        if (state.pages && !cursor) return Promise.resolve({ sessions: all.slice(0, state.pages), cursor: 'second' });
        if (state.pages && cursor) return state.mode === 'second' ? new Promise(() => {}) : Promise.resolve({ sessions: all.slice(state.pages), cursor: null });
        return Promise.resolve({ sessions: all, cursor: null });
      },
      onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab', 'sidebar'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      sessionForTab: () => null,
    };
    entries.push({ id: 'claude-code', source: src });
    const sl = L.createSessionList(host, { now, pageMs: 5, since: now0 - 300 * DAY });
    return { sl, state, said, knobs, ev, vscode };
  }
  const problemsOf = (sl) => sl.model().problems.map((p) => p.text);
  const idsOf = (sl) => sl.rows().filter((r) => !r.hidden).map((r) => r.sessionId).sort();
  const LINE = 'Claude Code did not list its conversations in time';

  eq([L.MISSES_SHOWN, L.STALE_SHOWN_MS], [3, 3 * MIN], 'the line waits for 3 readings in a row that miss their time, with rows read 3 minutes ago or longer');

  {
    const { sl, state, said, knobs } = windowWith();
    try {
      state.rows = [conv(A, 'Alpha'), conv(B, 'Beta', 30)];
      await sl.refresh();
      eq([idsOf(sl), problemsOf(sl)], [[A, B], []], 'the first reading lists both rows');
      state.mode = 'hang';
      clock += 1000;
      await sl.refresh({ relist: true });
      eq([idsOf(sl), problemsOf(sl)], [[A, B], []], 'one reading that misses its time keeps the rows and says nothing above them');
      eq(said.filter((l) => /did not answer within 5 ms/.test(l)).length, 1, 'that miss is logged');
      eq(said.some((l) => /Alpha|Beta/.test(l)), false, 'the log names no title');
      knobs.archiveAfterDays = 14;
      const swept = await sl.sweep({ now: true });
      eq([swept.ran, swept.archived], [true, 0], 'while its list is not complete, a pass of the archiving rule archives nothing of that source, though Beta is 30 days old');
      const asked = state.calls;
      clock += 30e3;
      await sl.refresh({ relist: true });
      eq([state.calls - asked, problemsOf(sl)], [0, []], 'half a minute later the source, which has not answered yet, is not asked again');
      clock += 30e3;
      await sl.refresh({ relist: true });
      clock += MIN;
      await sl.refresh({ relist: true });
      eq([state.calls - asked, problemsOf(sl)], [2, []], 'it is asked again a minute after each ask; three misses in a row with rows read two minutes ago still say nothing');
      clock += MIN;
      await sl.refresh({ relist: true });
      eq([idsOf(sl), problemsOf(sl)], [[A, B], [LINE]], 'once the rows it shows were read three minutes ago and it has missed four times in a row, the line shows, above the same rows');
      eq(said.some((l) => /4 in a row/.test(l) && /read 3 minutes ago/.test(l)), true, 'the log says how many missed in a row and how old the rows are');
      state.mode = 'answer';
      state.rows = [conv(A, 'Alpha'), conv(B, 'Beta', 30), conv(C, 'Gamma')];
      clock += MIN;
      await sl.refresh();
      eq([idsOf(sl), problemsOf(sl)], [[A, B, C], []], 'a reading in time takes the line away and lists what it read');
      const after = await sl.sweep({ now: true });
      eq(after.archived, 1, 'and its list is complete again: Beta, 30 days old, is archived on its own');
      state.mode = 'hang';
      clock += MIN + 1000;
      await sl.refresh();
      clock += 3 * MIN;
      await sl.refresh();
      eq([state.calls - asked, problemsOf(sl)], [6, []], 'the count starts again after a reading in time: two misses, however old the rows, say nothing');
    } finally { sl.dispose(); }
  }

  {
    const { sl, state } = windowWith();
    try {
      state.rows = [conv(A, 'Alpha')];
      await sl.refresh();
      state.mode = 'late';
      clock += MIN + 1000;
      await sl.refresh();
      eq(idsOf(sl), [A], 'a reading whose answer is late keeps the rows it had');
      const calls = state.calls;
      state.release([conv(A, 'Alpha'), conv(B, 'Beta')]);
      for (let i = 0; i < 5; i++) await Promise.resolve();
      state.mode = 'hang';
      await sl.refresh();
      eq([idsOf(sl), state.calls - calls], [[A, B], 0], 'the late answer is taken when it comes, without asking the source again');
      eq(problemsOf(sl), [], 'nothing is said above the rows');
    } finally { sl.dispose(); }
  }

  {
    const { sl, state, ev } = windowWith();
    try {
      state.rows = [conv(A, 'Alpha')];
      await sl.refresh();
      state.mode = 'late';
      clock += MIN + 1000;
      await sl.refresh();
      const calls = state.calls;
      ev.fire();
      state.release([conv(A, 'Alpha'), conv(B, 'Beta')]);
      for (let i = 0; i < 5; i++) await Promise.resolve();
      state.mode = 'answer';
      state.rows = [conv(A, 'Alpha'), conv(B, 'Beta'), conv(C, 'Gamma')];
      await sl.refresh();
      eq([idsOf(sl), state.calls - calls], [[A, B], 0], 'a change the source reported while its answer was late does not hold the late answer back');
      await sl.refresh();
      eq([idsOf(sl), state.calls - calls], [[A, B, C], 1], 'and the change is read next, by asking the source again');
    } finally { sl.dispose(); }
  }

  {
    const { sl, state, vscode } = windowWith();
    try {
      state.rows = [conv(A, 'Alpha')];
      await sl.refresh();
      state.mode = 'late';
      clock += MIN + 1000;
      await sl.refresh();
      const calls = state.calls;
      const old = state.release;
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/v') }];
      state.mode = 'answer';
      state.rows = [conv(C, 'Gamma')];
      sl.folderChanged();
      await sl.refresh();
      eq([idsOf(sl), state.calls - calls], [[C], 1], 'once the window has other folders, a source still to answer for the earlier ones is asked for the new ones at once');
      old([conv(A, 'Alpha'), conv(B, 'Beta')]);
      for (let i = 0; i < 5; i++) await Promise.resolve();
      await sl.refresh();
      eq(idsOf(sl), [C], 'and its late answer for the earlier folders is not taken');
    } finally { sl.dispose(); }
  }

  {
    const { sl, state } = windowWith();
    try {
      state.rows = [conv(A, 'Alpha'), conv(B, 'Beta'), conv(C, 'Gamma')];
      state.pages = 2;
      await sl.refresh();
      eq(idsOf(sl), [A, B, C], 'a list read in two pages has the rows of both');
      state.mode = 'second';
      clock += MIN + 1000;
      await sl.refresh();
      eq([idsOf(sl), problemsOf(sl)], [[A, B, C], []], 'when its second page misses its time, the rows of the first page and the earlier rows beyond it all stay, with nothing said');
    } finally { sl.dispose(); }
  }
};
