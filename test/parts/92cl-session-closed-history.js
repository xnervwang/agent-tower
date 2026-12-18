// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Recently closed across windows and reloads (src/closed-history.js, src/session-list.js): a closing goes into the
 * machine's history in the shared folder, a window opened again after a reload still lists it, and a window of another
 * project lists it too if that conversation is in its list, unless a VS Code window shows it. Reopen Closed
 * Conversation takes this project's closing first. What a window kept in its workspace state before the history moves
 * there once. The extensions Agent Tower replaces kept their closings in the workspace; those are brought over once
 * from VS Code's workspace state database (src/earlier-closed.js), even where the list imported the project before; a
 * database that cannot be read is tried again at the next start. Two windows here are two lists of the same process on
 * two folders, each with its own stand-in source listing the same conversations, as two worktrees of one repository do.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DAY = 24 * 3600e3;
const MIN = 60e3;
const X = '6d1e2f3a-0000-4000-8000-0000000000c1';
const Y = '6d1e2f3a-0000-4000-8000-0000000000c2';
const Z = '6d1e2f3a-0000-4000-8000-0000000000c3';
const W = '6d1e2f3a-0000-4000-8000-0000000000c4';

const CREATE = 'create table if not exists ItemTable (key text unique on conflict replace, value blob)';
const PYTHON = 'import json,sqlite3,sys\n'
  + 'c=sqlite3.connect(sys.argv[1])\n'
  + `c.execute("${CREATE}")\n`
  + 'for k,v in json.loads(sys.argv[2]):\n'
  + '    c.execute("insert into ItemTable values (?,?)", (k, v))\n'
  + 'c.commit()\n';
const quote = (v) => `'${String(v).replace(/'/g, "''")}'`;
/* Writes a stand-in VS Code state database with `rows`, [[key, value text]], and returns whether it could. */
function writeState(file, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const py of process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']) {
    try { execFileSync(py, ['-I', '-c', PYTHON, file, JSON.stringify(rows)], { stdio: 'ignore', timeout: 20000 }); return true; } catch (_) { /* another way */ }
  }
  const sql = [CREATE, ...rows.map(([k, v]) => `insert into ItemTable values (${quote(k)}, ${quote(v)})`)].join(';\n');
  try { execFileSync('sqlite3', [file], { input: `${sql};\n`, stdio: ['pipe', 'ignore', 'ignore'], timeout: 20000 }); return true; } catch (_) { return false; }
}
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const H = require(path.join(root, 'src', 'closed-history.js'));
  const E = require(path.join(root, 'src', 'earlier-closed.js'));
  const { projectOf } = require(path.join(root, 'src', 'session-store.js'));
  const now0 = 600 * DAY;
  let clock = now0;
  const now = () => clock;
  const conv = (id, title) => ({ sessionId: id, title, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 30 * DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY });
  const LISTED = [conv(X, 'Shared'), conv(Y, 'Other'), conv(Z, 'Third')];

  /* A window on `folder` with a stand-in for Claude Code; every window shares the folder `shared`. */
  function windowOn(folder, shared, { trusted = true, memento = fake.memento(), storageDir = '', list = LISTED } = {}) {
    const { vscode, control } = fake.create({ trusted });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
    const entries = [];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const said = [];
    const host = { vscode, registry, trusted: () => control.state.trusted, memento, globalMemento: fake.memento(), storageDir, say: (l) => said.push(l),
      shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
    const ev = new fake.EventEmitter();
    const src = {
      protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions'], calls: [], planDirPath: '',
      planDir: () => src.planDirPath,
      listSessions: async () => ({ sessions: list.map((c) => Object.assign({}, c)), cursor: null }),
      onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab', 'sidebar'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (action, ids, args) => { src.calls.push([action, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
      sessionForTab: (tab) => (tab && tab.input && tab.input.source === 'claude-code' ? tab.input.sid : null),
    };
    entries.push({ id: 'claude-code', source: src });
    const sl = L.createSessionList(host, { now, since: now0 - 300 * DAY });
    const tabs = (ids) => { control.setTabs(ids.length ? ids.map((id) => ({ label: id, input: { source: 'claude-code', sid: id } })) : [{ label: 'x', input: {} }], 0); control.fireTabs(); };
    return { sl, control, host, src, memento, said, tabs, project: projectOf([folder], null) };
  }
  const section = (w, key) => (w.sl.model().sections.find((s) => s.key === key) || { rows: [] }).rows;
  const closedTitles = (w) => section(w, 'closed').map((r) => r.title);
  const stripe = (w, title) => (section(w, 'ungrouped').find((r) => r.title === title) || {}).stripe;
  const fileOf = (shared) => path.join(shared, 'session-list', H.FILE);
  const readHistory = (shared) => { try { return JSON.parse(fs.readFileSync(fileOf(shared), 'utf8')); } catch (_) { return null; } };
  const key = (id, s = 'claude-code') => JSON.stringify([s, id]);

  /* ── A closing across reloads and windows ── */
  {
    clock = now0;
    const shared = tmp('closed-shared');
    const folderA = tmp('closed-ws-a'), folderB = tmp('closed-ws-b');
    const a = windowOn(folderA, shared);
    const b = windowOn(folderB, shared);
    a.tabs([X]);
    await a.sl.refresh();
    await b.sl.refresh();
    eq([closedTitles(a), stripe(a, 'Shared'), closedTitles(b)], [[], 'here', []], 'a conversation open in a tab of one window is not in any window\'s Recently closed');
    clock = now0 + MIN;
    a.tabs([]);
    await a.sl.refresh();
    const kept = readHistory(shared);
    eq([kept && kept.format, kept && kept.closed], [1, [{ k: key(X), at: now0 + MIN, where: 'tab', p: a.project.key }]],
      'closing its tab writes it to the machine\'s history in the shared folder, with the time it closed, where it was shown and the window\'s project');
    eq([closedTitles(a), stripe(a, 'Shared'), a.memento.get(L.CLOSED_KEY)], [['Shared'], 'closed', undefined],
      'that window lists it in Recently closed with the grey stripe on its row, and keeps nothing of it in its workspace state');
    await b.sl.refresh();
    eq([closedTitles(b), stripe(b, 'Shared'), section(b, 'closed')[0] && section(b, 'closed')[0].time], [['Shared'], 'closed', 'closed now'],
      'a window of another project that has the conversation in its list shows it in Recently closed too, with the time the other window closed it');

    /* The window is reloaded: a new list, and a new workspace state as well, which the history does not need. */
    a.sl.dispose();
    clock = now0 + 6 * MIN;
    const a2 = windowOn(folderA, shared);
    await a2.sl.refresh();
    eq([closedTitles(a2), section(a2, 'closed')[0] && section(a2, 'closed')[0].time, stripe(a2, 'Shared')], [['Shared'], 'closed 5m', 'closed'],
      'after a reload the window still lists it in Recently closed, with the time it was closed');

    /* Another VS Code window shows it, so it does not count as closed. */
    a2.src.planDirPath = b.src.planDirPath = tmp('closed-plans');
    const wdir = path.join(a2.src.planDirPath, 'windows');
    fs.mkdirSync(wdir, { recursive: true });
    fs.writeFileSync(path.join(wdir, `${process.ppid}.json`), JSON.stringify({ at: clock, pid: process.ppid, name: 'proj-c', sessions: [X] }));
    await b.sl.refresh({ relist: true });
    eq([closedTitles(b), stripe(b, 'Shared')], [[], 'elsewhere'], 'while another VS Code window shows it, it is not in Recently closed and has the stripe of one open elsewhere');
    fs.unlinkSync(path.join(wdir, `${process.ppid}.json`));
    await b.sl.refresh({ relist: true });
    eq(closedTitles(b), ['Shared'], 'and once that window lets it go it is back, at its closing time');

    /* Reopen Closed Conversation: the project's own closing first. */
    b.tabs([Y]);
    await b.sl.refresh();
    clock = now0 + 7 * MIN;
    b.tabs([]);
    await b.sl.refresh();
    await a2.sl.refresh();
    eq([closedTitles(a2), closedTitles(b)], [['Other', 'Shared'], ['Other', 'Shared']], 'both windows list both closings, the latest first');
    await a2.sl.reopenLast();
    await b.sl.reopenLast();
    eq([a2.src.calls.pop(), b.src.calls.pop()], [['open', [X], { where: 'tab' }], ['open', [Y], { where: 'tab' }]],
      'Reopen Closed Conversation opens the conversation this project closed last, even though another window closed one later');
    const c = windowOn(tmp('closed-ws-c'), shared);
    await c.sl.refresh();
    await c.sl.reopenLast();
    eq(c.src.calls.pop(), ['open', [Y], { where: 'tab' }], 'in a window that closed none of them, the one closed last anywhere');
    for (const w of [a2, b, c]) w.sl.dispose();
  }

  /* ── A window lists the newest 50 closings of the machine's history ── */
  {
    clock = now0;
    const shared = tmp('closed-many');
    const many = Array.from({ length: 60 }, (_, i) => conv(`6d1e2f3a-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`, `C${i}`));
    const h = H.createClosedHistory({ dir: path.join(shared, 'session-list'), now });
    h.add(many.map((x, i) => ({ k: key(x.sessionId), at: now0 - (60 - i) * MIN, where: 'tab', p: 'other' })));
    h.add([{ k: key('ses_elsewhere', 'codex'), at: now0, where: 'tab', p: 'other' }]);
    eq(h.flush(), true, 'a history is written');
    const w = windowOn(tmp('closed-many-ws'), shared, { list: many });
    w.host.settings = () => ({ recentlyClosed: 50 });
    await w.sl.refresh();
    const grey = section(w, 'ungrouped').filter((r) => r.stripe === 'closed').map((r) => r.title);
    eq([closedTitles(w).length, closedTitles(w)[0], closedTitles(w)[49], grey.length, grey.includes('C9'), grey.includes('C10')], [50, 'C59', 'C10', 50, false, true],
      'of the conversations it lists, the 50 closed most recently are in Recently closed and shown grey in their sections');
    w.sl.dispose();
  }

  /* ── What a window kept before, and Restricted Mode ── */
  {
    clock = now0;
    const shared = tmp('closed-kept');
    const memento = fake.memento();
    await memento.update(L.CLOSED_KEY, [{ k: key(Z), s: 'claude-code', id: Z, title: 'Third', where: 'sidebar', at: now0 - 3 * MIN }, { k: 'not a key' }]);
    const w = windowOn(tmp('closed-kept-ws'), shared, { trusted: false, memento });
    await w.sl.refresh();
    eq([readHistory(shared), memento.get(L.CLOSED_KEY).length], [null, 2], 'in Restricted Mode nothing goes to the shared folder and the window keeps what it had');
    w.tabs([Y]);
    await w.sl.refresh();
    clock = now0 + MIN;
    w.tabs([]);
    await w.sl.refresh();
    eq([readHistory(shared), closedTitles(w)], [null, ['Other']], 'a tab closed in Restricted Mode is listed from memory');
    w.control.state.trusted = true;
    await w.sl.refresh();
    const got = readHistory(shared);
    eq([got && got.closed.map((x) => [x.k, x.where, x.p === w.project.key]), memento.get(L.CLOSED_KEY), closedTitles(w)],
      [[[key(Y), 'tab', true], [key(Z), 'sidebar', true]], undefined, ['Other', 'Third']],
      'once the workspace is trusted, the closing made in the meantime and the closings the window kept earlier go to the machine\'s history, and its workspace state is emptied');
    w.sl.dispose();
  }

  /* ── The closings the replaced extensions kept ── */
  {
    clock = now0;
    const shared = tmp('closed-earlier');
    const storage = tmp('closed-earlier-storage');
    const storageDir = path.join(storage, 'b2c1f0aa', 'xnervwang.agent-tower');
    fs.mkdirSync(storageDir, { recursive: true });
    const db = path.join(storage, 'b2c1f0aa', 'state.vscdb');
    const plus = { 'agentPlus.sessions.closed': [{ k: key(X), s: 'claude-code', id: X, title: 'Shared', where: 'sidebar', at: now0 - 2 * DAY },
      { k: key('ses_aaaaaaaaaaaaaaaaaaaaaaaaaa', 'opencode'), s: 'opencode', id: 'ses_aaaaaaaaaaaaaaaaaaaaaaaaaa', where: 'tab', at: now0 - 3 * DAY }],
    'agentPlus.sessions.lastNew': { where: 'tab' } };
    const ccp = { 'cce.recentClosed': [{ id: Y, at: now0 - DAY }, { id: 'not an id', at: 0 }] };
    const cdx = { 'codexPlus.recentlyClosed': [{ thread: W, title: 'Codex one', at: now0 - 4 * DAY }] };
    if (!writeState(db, [['xnervwang.agent-plus', JSON.stringify(plus)], ['xnervwang.claude-code-plus', JSON.stringify(ccp)], ['xnervwang.codex-plus', JSON.stringify(cdx)],
      ['anthropic.claude-code', JSON.stringify({ hiddenSessionIds: [Z] })]])) {
      note('neither python3 nor sqlite3 could write a stand-in VS Code state database here, so bringing over the earlier extensions\' closings is not checked');
    } else {
      const got = await E.read(storageDir);
      if (!got) note('no way of reading a VS Code state database here (node:sqlite, sqlite3 or python3), so bringing over the earlier extensions\' closings is not checked');
      else {
        eq([got.db, got.entries.map((x) => [x.k, x.at, x.where])],
          [db, [[key(Y), now0 - DAY, ''], [key(X), now0 - 2 * DAY, 'sidebar'], [JSON.stringify([require(path.join(root, 'src', 'source-ids.js')).opencodeId(), 'ses_aaaaaaaaaaaaaaaaaaaaaaaaaa']), now0 - 3 * DAY, 'tab'],
            [key(W, 'codex'), now0 - 4 * DAY, 'tab']]],
          'the workspace state database beside the storage folder gives Agent Plus\'s, Claude Code Plus\'s and Codex Plus\'s closings, newest first, with OpenCode\'s under the source id in use now');
        const before = sha(db);
        /* A machine that switched over earlier: the project was imported, and Agent Tower has recorded a closing since. */
        const { createStore } = require(path.join(root, 'src', 'session-store.js'));
        const folder = tmp('closed-earlier-ws');
        const project = projectOf([folder], null);
        const st = createStore({ dir: path.join(shared, 'session-list'), key: project.key, now });
        st.markImported(L.importMark('claude-code'));
        st.markImported(L.viewMark('claude-code'));
        st.dispose();
        const h = H.createClosedHistory({ dir: path.join(shared, 'session-list'), now });
        h.add([{ k: key(X), at: now0 - MIN, where: 'tab', p: 'elsewhere' }]);
        h.flush();
        const w = windowOn(folder, shared, { storageDir });
        await w.sl.refresh();
        let carried = 0;
        for (let i = 0; i < 100 && !(carried = w.memento.get(L.CARRIED_KEY)); i++) await wait(50);
        await w.sl.refresh();
        const hist = readHistory(shared).closed;
        eq([carried === now0, closedTitles(w), hist.find((x) => x.k === key(X)), hist.find((x) => x.k === key(Y))],
          [true, ['Shared', 'Other'], { k: key(X), at: now0 - MIN, where: 'tab', p: 'elsewhere' }, { k: key(Y), at: now0 - DAY, where: '', p: project.key }],
          'they come over once into the machine\'s history, also where the project was imported before; a later closing in Agent Tower keeps its place');
        eq([w.said.some((l) => /carried 4 closings the earlier extensions kept/.test(l)), sha(db) === before], [true, true], 'the output channel says how many, and the database is only read');
        w.sl.dispose();
        writeState(db, [['xnervwang.claude-code-plus', JSON.stringify({ 'cce.recentClosed': [{ id: Z, at: now0 - DAY / 2 }] })]]);
        const w2 = windowOn(folder, shared, { storageDir, memento: w.memento });
        await w2.sl.refresh();
        await wait(300);
        await w2.sl.refresh();
        eq(closedTitles(w2), ['Shared', 'Other'], 'a window opened again does not bring them over a second time');
        w2.sl.dispose();
      }
      /* A database that exists but cannot be read. */
      const bad = path.join(tmp('closed-earlier-bad'), 'f00d', 'xnervwang.agent-tower');
      fs.mkdirSync(bad, { recursive: true });
      fs.writeFileSync(path.join(path.dirname(bad), 'state.vscdb'), 'not a database');
      const w3 = windowOn(tmp('closed-earlier-bad-ws'), tmp('closed-earlier-bad-shared'), { storageDir: bad });
      await w3.sl.refresh();
      for (let i = 0; i < 100 && !w3.said.some((l) => /could not be read/.test(l)); i++) await wait(50);
      eq([w3.said.some((l) => /the closings the earlier extensions kept in this workspace could not be read/.test(l)), w3.memento.get(L.CARRIED_KEY)], [true, undefined],
        'a database that cannot be read is reported in the output channel and tried again at the next start');
      w3.sl.dispose();
    }
    const none = windowOn(tmp('closed-earlier-none-ws'), tmp('closed-earlier-none-shared'), { storageDir: path.join(tmp('closed-earlier-none'), 'aa', 'xnervwang.agent-tower') });
    await none.sl.refresh();
    for (let i = 0; i < 100 && !none.memento.get(L.CARRIED_KEY); i++) await wait(50);
    eq([!!none.memento.get(L.CARRIED_KEY), readHistory(path.dirname(path.dirname(none.host.shared('session-list'))))], [true, null],
      'with no database beside the storage folder, as in a remote window, nothing is brought over and the database is not looked for again');
    none.sl.dispose();
  }
};
