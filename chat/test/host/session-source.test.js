// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/session-source.js, this extension's part of Agent Tower's session list.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionSource, startOfDay, SCAN_MS, SLOW_SCAN_MS, RESCAN_MS } = require('../../src/host/session-source');

const rec = (id, extra = {}) => ({ id, title: `Title ${id}`, cwd: '/w/p', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0,
  archivedAt: 0, busy: false, cost: 0.25, tokens: { input: 1200, output: 30, reasoning: 0, cacheRead: 5000, cacheWrite: 0 }, model: 'amazon-bedrock/x.grok', outcome: 'succeeded', ...extra });

function setup({ scratchOf = null, modelsState = null, statsError = null, records = [], here = {}, far = [], places = {}, known = {}, holders = {}, active = [], activeRef = null, canRename = true, canFork = true, listError = null, canDownload = true, configured = false, git = null, noted, clock = null, steward, onPoll, db = null, locked = null, tabsRef = null, platform = 'linux', chatTabs = null, hosted, withIds = false, firstRead = null, isOpenCode } = {}) {
  const calls = [];
  const timers = [];
  let readings = 0;
  const index = {
    list: async ({ folders }) => {
      calls.push(['list', folders]);
      if (firstRead && !firstRead.done) { await firstRead.gate; firstRead.done = true; }
      if (listError && listError.current) throw listError.current;
      return records.filter((r) => folders.some((f) => r.cwd === f || r.cwd.startsWith(`${f}/`)));
    },
    ...(firstRead ? { readStamp: () => (firstRead.done ? 's1' : '') } : {}),
    all: async () => records,
    stamp: async () => (db ? db.stamp : 's1'),
    ...(db ? { holding: async () => db.holding, othersReading: async () => db.theirs || '' } : {}),
    invalidate: () => calls.push(['invalidate']),
  };
  const elsewhere = {
    scan: async () => { readings++; return { at: readings, procs: [], tabs: new Map(), active: new Set(activeRef ? activeRef.ids : active) }; },
    placesOf: (r) => places[r.id] || [],
    kindOf: (r) => (r.parentId ? 'subagent' : known[r.id] ? 'background' : 'user'),
    noteRuns: () => known,
    ...(tabsRef ? { tabsStamp: async () => tabsRef.stamp } : {}),
  };
  const manager = { has: (id) => id in here, snapshot: (id) => here[id] || null, ...(withIds ? { ids: () => Object.keys(here) } : {}) };
  const source = createSessionSource({
    index, elsewhere, manager, git, noted, steward, onPoll, platform, ours: () => false, holder: (id) => { calls.push(['holder', id]); return holders[id] || null; }, otherWindows: async () => far,
    ...(locked ? { locked: () => locked.current } : {}),
    ...(hosted ? { hosted } : {}),
    ...(isOpenCode ? { isOpenCode } : {}),
    /* chatTabs: { ids, stuck }, the conversations with a chat tab here and those whose tab VS Code does not close. */
    ...(chatTabs ? { tabbed: (id) => chatTabs.ids.has(id),
      closeTabs: async (id) => { calls.push(['closeTabs', id]); if (chatTabs.stuck && chatTabs.stuck.has(id)) return false; chatTabs.ids.delete(id); return true; } } : {}),
    open: async (id, where) => { calls.push(['open', id, where]); return true; },
    create: async (where, how) => { calls.push(['create', where]); calls.creates = [...(calls.creates || []), how]; return 'ses_new'; },
    canRename: () => canRename, rename: async (id, t) => calls.push(['rename', id, t]),
    remove: async (id, o) => calls.push(o ? ['remove', id, o] : ['remove', id]),
    ...(scratchOf ? { scratchOf } : {}),
    canFork: () => canFork, fork: async (id) => calls.push(['fork', id]),
    markViewed: async (id, idle) => calls.push(['view', id, idle]),
    stats: async (from, to, tz) => { calls.push(['stats', tz]); if (statsError) throw statsError; return { cost: 3.5 }; },
    ...(modelsState ? { models: () => modelsState } : {}),
    providerName: (p) => (p === 'amazon-bedrock' ? 'Amazon Bedrock' : p),
    timeZone: () => 'America/Los_Angeles',
    canDownload: () => canDownload,
    configuredOpenCode: () => configured,
    commands: { download: 'x.downloadOpenCode', logs: 'x.showLogs', install: 'x.installAgent' },
    now: () => (clock ? clock.at : Date.UTC(2026, 10, 26, 8, 30)),
    setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearInterval: () => {},
  });
  return { source, calls, timers, scans: () => readings };
}

test('source.features lists the members the source has', () => {
  const { source } = setup();
  assert.deepEqual(source.features, ['sessions', 'sessionImport', 'sessionSeen', 'sessionsNotice', 'accountInfo']);
});

test('rows: the folder\'s sessions with their times, kind, viewed time and the fork action; the core\'s folders are passed on', async () => {
  const records = [rec('ses_a', { viewedAt: 300 }), rec('ses_sub', { cwd: '/w/p/sub' }), rec('ses_kid', { parentId: 'ses_a' }), rec('ses_run'),
    rec('ses_new', { lastReplyAt: 0, lastActiveAt: 100 }), rec('ses_fork', { lastReplyAt: 0, lastActiveAt: 100, forkOf: 'ses_a' }), rec('ses_far', { cwd: '/w/other' })];
  const { source, calls } = setup({ records, known: { ses_run: 1 } });
  const { sessions, cursor } = await source.listSessions({ folders: ['/w/p'], cursor: null, limit: 500 });
  assert.equal(cursor, null);
  assert.deepEqual(calls[0], ['list', ['/w/p']]);
  const by = Object.fromEntries(sessions.map((s) => [s.sessionId, s]));
  assert.deepEqual(Object.keys(by).sort(), ['ses_a', 'ses_fork', 'ses_kid', 'ses_new', 'ses_run', 'ses_sub']);
  assert.deepEqual(by.ses_a, { sessionId: 'ses_a', title: 'Title ses_a', cwd: '/w/p', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, kind: 'user',
    viewedAt: 300, activity: 'stopped', running: false, actions: ['fork'] });
  assert.equal(by.ses_kid.kind, 'subagent');
  assert.equal(by.ses_kid.parentId, 'ses_a');
  assert.equal(by.ses_kid.actions, undefined, 'a subagent\'s session is not forked on its own');
  assert.equal(by.ses_run.kind, 'background');
  assert.equal(by.ses_new.kind, 'empty', 'never ran a turn');
  assert.equal(by.ses_fork.kind, 'user', 'a fork has the messages it was copied with, though it never ran a turn');
});

test('rows: the linked worktrees of the folders\' repositories are listed too, with their names, and every row has its folder\'s branch', async () => {
  const records = [rec('ses_main'), rec('ses_sub', { cwd: '/w/p/src' }), rec('ses_wt', { cwd: '/data/opencode/worktree/abc123/wt1' }),
    rec('ses_inner', { cwd: '/w/p/.claude/worktrees/fix/pkg' }), rec('ses_far', { cwd: '/w/other' })];
  const branches = { '/w/p': 'main', '/w/p/src': 'main', '/data/opencode/worktree/abc123/wt1': '', '/w/p/.claude/worktrees/fix/pkg': 'fix-it' };
  const git = {
    worktreesOf: async (dir) => (dir === '/w/p' ? [{ name: 'wt1', dir: '/data/opencode/worktree/abc123/wt1' }, { name: 'fix', dir: '/w/p/.claude/worktrees/fix' }] : []),
    branchOf: async (dir) => branches[dir] || '',
  };
  const { source, calls } = setup({ records, git });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.deepEqual(calls[0], ['list', ['/w/p', '/data/opencode/worktree/abc123/wt1']], 'a worktree below the folder is listed with it already');
  assert.deepEqual(Object.keys(by).sort(), ['ses_inner', 'ses_main', 'ses_sub', 'ses_wt']);
  assert.equal(by.ses_main.branch, 'main');
  assert.equal(by.ses_main.worktree, undefined, 'the folder itself is no worktree');
  assert.equal(by.ses_sub.branch, 'main');
  assert.equal(by.ses_wt.worktree, 'wt1');
  assert.equal(by.ses_wt.branch, undefined, 'a detached HEAD names no branch');
  assert.equal(by.ses_inner.worktree, 'fix');
  assert.equal(by.ses_inner.branch, 'fix-it');
  assert.deepEqual((await source.importSessions({ folders: ['/w/p'] })).archived, []);
  assert.deepEqual(calls.filter((c) => c[0] === 'list').pop(), ['list', ['/w/p', '/data/opencode/worktree/abc123/wt1']], 'the import reads the same folders');
});

test('rows: a window opened on a worktree does not mark it, and a worktree two folders share is listed once', async () => {
  const records = [rec('ses_a', { cwd: '/w/p-wt' }), rec('ses_b', { cwd: '/w/q' })];
  const trees = [{ name: 'p-wt', dir: '/w/p-wt' }, { name: 'q', dir: '/w/q' }, { name: 'r', dir: '/w/r' }];
  const git = { worktreesOf: async () => trees, branchOf: async () => '' };
  const { source, calls } = setup({ records, git });
  const rows = (await source.listSessions({ folders: ['/w/p-wt', '/w/q'] })).sessions;
  assert.deepEqual(calls[0], ['list', ['/w/p-wt', '/w/q', '/w/r']]);
  assert.ok(rows.every((r) => !r.worktree), 'both are the window\'s own folders');
});

test('rows: lastUserAt is when this window or another one saw the message sent, or else when OpenCode last began a turn', async () => {
  const records = [rec('ses_here', { lastTurnAt: 250 }), rec('ses_away', { lastTurnAt: 250 }), rec('ses_closed', { lastTurnAt: 250 }), rec('ses_never')];
  const here = { ses_here: { activity: 'stopped', lastUserAt: 240, lastReplyAt: 300 } };
  const far = [{ sessionId: 'ses_away', activity: 'stopped', lastUserAt: 230 }];
  const { source } = setup({ records, here, far });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.equal(by.ses_here.lastUserAt, 240, 'not the turn OpenCode began by itself after');
  assert.equal(by.ses_away.lastUserAt, 230);
  assert.equal(by.ses_closed.lastUserAt, 250);
  assert.equal(by.ses_never.lastUserAt, undefined);
});

test('rows: processes counts this window, another VS Code window holding it and each place elsewhere, from two on', async () => {
  const term = { kind: 'terminal', label: 'terminal pts/3 in ~/p', detail: ['process 20'], running: false };
  const run = { kind: 'exec', label: 'opencode run in ~/p', detail: ['process 30'], running: true };
  const records = [rec('ses_alone'), rec('ses_two'), rec('ses_three'), rec('ses_held'), rec('ses_out')];
  const here = { ses_alone: { activity: 'stopped' }, ses_two: { activity: 'stopped' }, ses_three: { activity: 'stopped' } };
  const places = { ses_two: [term], ses_three: [term, run], ses_out: [term] };
  const { source } = setup({ records, here, places, holders: { ses_held: { name: 'other window' } } });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.equal(by.ses_alone.processes, undefined);
  assert.equal(by.ses_two.processes, 2);
  assert.equal(by.ses_three.processes, 3);
  assert.equal(by.ses_held.processes, undefined, 'held by one other window and open nowhere else');
  assert.equal(by.ses_out.processes, undefined, 'one terminal alone');
});

test('rows ask who holds a conversation\'s lock only for the ones that have a lock file', async () => {
  const records = [rec('ses_free'), rec('ses_held'), rec('ses_two')];
  const here = { ses_two: { activity: 'stopped' } };
  const locked = { current: new Set(['ses_held', 'ses_two']) };
  const { source, calls } = setup({ records, here, locked, holders: { ses_held: { name: 'w' }, ses_two: { name: 'w' } } });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.deepEqual(calls.filter((c) => c[0] === 'holder').map((c) => c[1]).sort(), ['ses_held', 'ses_two']);
  assert.equal(by.ses_two.processes, 2, 'open here and held by another window');
  locked.current = null;
  await source.listSessions({ folders: ['/w/p'] });
  assert.equal(calls.filter((c) => c[0] === 'holder').length, 5, 'when the lock folder cannot be listed, holder() is called for every row');
});

test('rows: one open here has the title this window knows, and the records read are handed to the extension', async () => {
  const records = [rec('ses_open', { title: 'Old title' }), rec('ses_closed')];
  const here = { ses_open: { activity: 'stopped', title: 'Renamed here' } };
  const noted = [];
  const { source } = setup({ records, here, noted: (r) => noted.push(r.map((x) => x.id)) });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.equal(by.ses_open.title, 'Renamed here');
  assert.equal(by.ses_closed.title, 'Title ses_closed');
  assert.deepEqual(noted, [['ses_open', 'ses_closed']]);
});

test('rows page by the core\'s limit, the later pages from the same reading', async () => {
  const records = Array.from({ length: 5 }, (_, i) => rec(`ses_${i}`));
  const { source, calls } = setup({ records });
  const p1 = await source.listSessions({ folders: ['/w/p'], cursor: null, limit: 2 });
  const p2 = await source.listSessions({ folders: ['/w/p'], cursor: p1.cursor, limit: 2 });
  const p3 = await source.listSessions({ folders: ['/w/p'], cursor: p2.cursor, limit: 2 });
  assert.deepEqual([p1, p2, p3].map((p) => p.sessions.length), [2, 2, 1]);
  assert.equal(p3.cursor, null);
  assert.equal(calls.filter((c) => c[0] === 'list').length, 1, 'one reading for the three pages');
  assert.equal(new Set([...p1.sessions, ...p2.sessions, ...p3.sessions].map((s) => s.sessionId)).size, 5);
});

test('dots: a turn, a prompt and background work here; a turn in another window; a turn elsewhere; the places outside VS Code', async () => {
  const records = [rec('ses_w'), rec('ses_q'), rec('ses_bg'), rec('ses_far'), rec('ses_tui'), rec('ses_idle')];
  const { source } = setup({
    records,
    here: {
      ses_w: { activity: 'working', title: 'Live title', lastUserAt: 900, lastReplyAt: 300 },
      ses_q: { activity: 'waiting', waitingFor: { kind: 'permission', tool: 'bash' }, title: 'New conversation' },
      ses_bg: { activity: 'background', background: [{ kind: 'command', title: 'npm test', pid: 42 }, { kind: 'subagent', title: 'Look' }] },
    },
    far: [{ sessionId: 'ses_far', activity: 'waiting', waitingFor: { kind: 'question' } }],
    places: { ses_tui: [{ kind: 'terminal', label: 'terminal pts/3 in ~/p', detail: ['x'], running: true }], ses_idle: [{ kind: 'terminal', label: 't', detail: [], running: false }] },
  });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.equal(by.ses_w.activity, 'working');
  assert.equal(by.ses_w.title, 'Live title', 'this window\'s title is newer');
  assert.equal(by.ses_w.lastActiveAt, 900, 'and so is its last message');
  assert.equal(by.ses_q.title, 'Title ses_q', 'a placeholder title gives way to OpenCode\'s');
  assert.deepEqual([by.ses_q.activity, by.ses_q.waitingFor], ['waiting', { kind: 'permission', tool: 'bash' }]);
  assert.equal(by.ses_bg.activity, 'background');
  assert.deepEqual(by.ses_bg.hover, ['Command still running: npm test (process 42)', 'Subagent still running: Look']);
  assert.deepEqual([by.ses_far.activity, by.ses_far.waitingFor], ['waiting', { kind: 'question' }]);
  assert.deepEqual([by.ses_tui.activity, by.ses_tui.running, by.ses_tui.elsewhere[0].kind], ['working', true, 'terminal']);
  assert.deepEqual([by.ses_idle.activity, by.ses_idle.running, by.ses_idle.elsewhere.length], ['stopped', false, 1], 'open there, not running');
});

test('dots: a conversation no window shows takes its state from the conversation host; a window\'s state comes first', async () => {
  const records = [rec('ses_run'), rec('ses_ask'), rec('ses_bg'), rec('ses_done'), rec('ses_here'), rec('ses_far'), rec('ses_none')];
  const { source } = setup({
    records,
    here: { ses_here: { activity: 'stopped' } },
    far: [{ sessionId: 'ses_far', activity: 'stopped' }],
    hosted: async () => [{ id: 'ses_run', state: 'working' }, { id: 'ses_ask', state: 'waiting', waitingFor: { kind: 'permission', tool: 'bash' } },
      { id: 'ses_bg', state: 'background' }, { id: 'ses_done', state: 'stopped' }, { id: 'ses_here', state: 'working' }, { id: 'ses_far', state: 'working' }],
  });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.deepEqual([by.ses_run.activity, by.ses_run.running], ['working', true]);
  assert.deepEqual([by.ses_ask.activity, by.ses_ask.waitingFor], ['waiting', { kind: 'permission', tool: 'bash' }]);
  assert.equal(by.ses_bg.activity, 'background');
  assert.deepEqual([by.ses_done.activity, by.ses_done.running], ['stopped', false]);
  assert.equal(by.ses_here.activity, 'stopped', 'this window has it open and knows better');
  assert.equal(by.ses_far.activity, 'stopped', 'so does the window that reports it');
  assert.equal(by.ses_none.activity, 'stopped');
});

test('a conversation this window had open is listed from what it knew until OpenCode\'s records have it, with the host\'s state', async () => {
  const records = [rec('ses_old')];
  const here = { ses_new: { sessionId: 'ses_new', title: 'Sleep test', named: true, cwd: '/w/p/sub', activity: 'working', lastUserAt: 900, lastReplyAt: 0, lastActiveAt: 900 },
    ses_far: { sessionId: 'ses_far', title: 'Elsewhere', named: true, cwd: '/w/other', activity: 'working', lastUserAt: 800, lastActiveAt: 800 } };
  let host = [];
  const clock = { at: 10000 };
  const { source } = setup({ records, here, withIds: true, hosted: async () => host, clock });
  const ids = async () => (await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId).sort();
  const first = (await source.listSessions({ folders: ['/w/p'] })).sessions;
  assert.deepEqual(first.map((x) => x.sessionId).sort(), ['ses_far', 'ses_new', 'ses_old'], 'open here and not in the records yet, it is listed, and so is one of another project');
  assert.deepEqual(first.map((x) => [x.sessionId, x.project || '']).sort(), [['ses_far', 'other'], ['ses_new', ''], ['ses_old', '']],
    'ses_far carries its project name');
  delete here.ses_new;
  delete here.ses_far;
  source.touched('ses_new');
  host = [{ id: 'ses_new', state: 'working' }];
  let by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => [x.sessionId, x]));
  assert.deepEqual([by.ses_new.title, by.ses_new.activity, by.ses_new.running, by.ses_new.kind], ['Sleep test', 'working', true, 'user'],
    'its tab closed: the row keeps the title it had and the host\'s state');
  assert.equal(by.ses_far, undefined, 'one outside the folders is not listed once its tab is closed');
  host = [{ id: 'ses_new', state: 'stopped', lastReplyAt: 1500 }];
  by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => [x.sessionId, x]));
  assert.deepEqual([by.ses_new.activity, by.ses_new.lastReplyAt], ['stopped', 1500], 'its turn over, the host\'s reply time comes before the records have it');
  records.push(rec('ses_new', { cwd: '/w/p/sub', title: 'From OpenCode', lastReplyAt: 1400 }));
  by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => [x.sessionId, x]));
  assert.deepEqual([by.ses_new.title, by.ses_new.lastReplyAt], ['From OpenCode', 1500], 'once the records have it, they give its row, with the newer reply time');
  records.pop();
  assert.deepEqual(await ids(), ['ses_old'], 'and the window\'s copy is gone: a record that goes is not brought back');
});

test('a conversation open here in the window\'s folder named through a symbolic link is not listed as another project\'s', async (t) => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-source-linked-')));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(base, 'real', 'proj'), { recursive: true });
  fs.symlinkSync(path.join(base, 'real'), path.join(base, 'link'), 'dir');
  const here = { ses_new: { sessionId: 'ses_new', title: 'Sleep test', named: true, cwd: path.join(base, 'link', 'proj'), activity: 'working', lastUserAt: 900, lastActiveAt: 900 } };
  const { source } = setup({ here, withIds: true });
  const rows = (await source.listSessions({ folders: [path.join(base, 'real', 'proj')] })).sessions;
  assert.deepEqual(rows.map((x) => [x.sessionId, x.project || '']), [['ses_new', '']], 'Agent Tower passes the real path; the conversation is this project\'s');
});

test('the first reading of the records does not hold back the conversations this window knows; the list reads again once it is done', async () => {
  let open;
  const firstRead = { gate: new Promise((r) => { open = r; }), done: false };
  const here = { ses_mine: { sessionId: 'ses_mine', title: 'Mine', named: true, cwd: '/w/p', activity: 'working', lastUserAt: 5, lastActiveAt: 5 } };
  const { source } = setup({ records: [rec('ses_other')], here, withIds: true, firstRead });
  let told = 0;
  source.onDidChangeSessions(() => told++);
  const t0 = Date.now();
  const early = (await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId);
  assert.deepEqual(early, ['ses_mine'], 'its own conversation, without the records');
  assert.ok(Date.now() - t0 < 5000);
  const before = told;
  open();
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(told > before, 'the end of the reading is told');
  assert.deepEqual((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId).sort(), ['ses_mine', 'ses_other']);
});

test('with nothing of its own to show, the first reading is waited for', async () => {
  let open;
  const firstRead = { gate: new Promise((r) => { open = r; }), done: false };
  const { source } = setup({ records: [rec('ses_other')], here: {}, withIds: true, firstRead });
  setTimeout(() => open(), 1800);
  assert.deepEqual((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId), ['ses_other']);
});

test('a Claude Code or Codex conversation open here is not listed as OpenCode\'s, open or closed', async () => {
  const here = { ses_oc: { sessionId: 'ses_oc', title: 'Mine', named: true, cwd: '/w/p', activity: 'working', lastUserAt: 5, lastActiveAt: 5 },
    '01a20000-0000-7000-8000-00000000c0d1': { sessionId: '01a20000-0000-7000-8000-00000000c0d1', title: 'Codex one', named: true, cwd: '/w/p', activity: 'working', lastUserAt: 5, lastActiveAt: 5 } };
  const { source } = setup({ records: [], here, withIds: true, isOpenCode: (id) => id.startsWith('ses_') });
  assert.deepEqual((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId), ['ses_oc']);
  source.touched('01a20000-0000-7000-8000-00000000c0d1');
  delete here['01a20000-0000-7000-8000-00000000c0d1'];
  assert.deepEqual((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId), ['ses_oc']);
});

test('a conversation this window saw a message in is not taken for an empty one when records read before it say so', async () => {
  const stale = rec('ses_n', { lastReplyAt: 0, lastActiveAt: 100, busy: false });
  const here = { ses_n: { sessionId: 'ses_n', title: 'New', named: false, cwd: '/w/p', activity: 'working', lastUserAt: 900, lastActiveAt: 900 } };
  let host = [];
  const { source } = setup({ records: [stale, rec('ses_e', { lastReplyAt: 0, lastActiveAt: 100 })], here, withIds: true, hosted: async () => host });
  await source.listSessions({ folders: ['/w/p'] });
  delete here.ses_n;
  const kinds = async () => Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => [x.sessionId, x.kind]));
  assert.deepEqual(await kinds(), { ses_n: 'user', ses_e: 'empty' }, 'its tab closed and the records stale, it is still a conversation with a message');
  host = [{ id: 'ses_e', state: 'working' }];
  assert.equal((await kinds()).ses_e, 'user', 'and one the host runs a turn in is not empty either');
});

test('a closed conversation not in the records is listed for a quarter of an hour at most', async () => {
  const here = { ses_c: { sessionId: 'ses_c', title: 'Short', named: true, cwd: '/w/p', activity: 'stopped', lastUserAt: 5, lastReplyAt: 6, lastActiveAt: 6 } };
  const clock = { at: 1000 };
  const { source } = setup({ records: [], here, withIds: true, clock });
  source.touched('ses_c');
  delete here.ses_c;
  clock.at += 14 * 60e3;
  assert.deepEqual((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId), ['ses_c']);
  clock.at += 2 * 60e3;
  assert.deepEqual((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => x.sessionId), []);
});

test('a host reading that fails or answers nothing leaves the rows as they are', async () => {
  for (const hosted of [async () => { throw new Error('no host'); }, async () => null, async () => [null, { id: 3 }, { id: 'ses_a', state: 'odd' }]]) {
    const { source } = setup({ records: [rec('ses_a')], hosted });
    const [row] = (await source.listSessions({ folders: ['/w/p'] })).sessions;
    assert.deepEqual([row.activity, row.running], ['stopped', false]);
  }
});

test('the scan and the database are watched once the list reads rows, and a change in what runs elsewhere is announced', async () => {
  const activeRef = { ids: [] };
  const { source, timers } = setup({ records: [rec('ses_a')], activeRef });
  assert.equal(timers.length, 0, 'nothing runs before the list asks');
  let fired = 0;
  source.onDidChangeSessions(() => fired++);
  await source.listSessions({ folders: ['/w/p'] });
  assert.deepEqual(timers.map((t) => t.ms), [SCAN_MS, 3000]);
  const before = fired;
  await timers[0].fn();
  await new Promise((r) => setImmediate(r));
  assert.equal(fired, before, 'the same reading again fires no change');
  activeRef.ids = ['ses_a'];
  await timers[0].fn();
  await new Promise((r) => setImmediate(r));
  assert.equal(fired, before + 1, 'a turn that began elsewhere is announced');
});

test('what runs elsewhere is read every 30 seconds (a minute on macOS and Windows), again when the terminal interface\'s tabs change, and again after the database changes, but not within 10 seconds of the last reading', async () => {
  assert.deepEqual([SCAN_MS, SLOW_SCAN_MS, RESCAN_MS], [30000, 60000, 10000]);
  for (const platform of ['darwin', 'win32']) {
    const { source, timers } = setup({ records: [rec('ses_a')], platform });
    await source.listSessions({ folders: ['/w/p'] });
    assert.equal(timers[0].ms, SLOW_SCAN_MS, platform);
  }
  const clock = { at: Date.UTC(2026, 10, 26, 8, 30) };
  const db = { stamp: 's1', holding: 0 };
  const tabsRef = { stamp: 't1' };
  const { source, timers, scans } = setup({ records: [rec('ses_a')], clock, db, tabsRef });
  const poll = async () => { clock.at += 3000; await timers[1].fn(); await new Promise((r) => setImmediate(r)); };
  await source.listSessions({ folders: ['/w/p'] });
  assert.equal(scans(), 1);
  await poll();
  await poll();
  assert.equal(scans(), 1, 'nothing changed');
  tabsRef.stamp = 't2';
  await poll();
  assert.equal(scans(), 2, 'a terminal interface wrote its tabs');
  db.stamp = 's2';
  await poll();
  assert.equal(scans(), 2, 'a write to the database within 10 seconds of the last reading waits');
  await poll();
  await poll();
  assert.equal(scans(), 2);
  await poll();
  assert.equal(scans(), 3, 'and is read once they have passed');
  await poll();
  assert.equal(scans(), 3, 'once');
});

test('a row open here takes the time its page was last shown in front of a focused window as when it was viewed, when that is later than OpenCode\'s', async () => {
  const records = [rec('ses_a', { viewedAt: 300 }), rec('ses_b', { viewedAt: 300 }), rec('ses_c', { viewedAt: 300 })];
  const here = { ses_a: { sessionId: 'ses_a', title: 'A', activity: 'stopped', lastReplyAt: 300, viewedAt: 900 },
    ses_b: { sessionId: 'ses_b', title: 'B', activity: 'stopped', lastReplyAt: 300, viewedAt: 200 },
    ses_c: { sessionId: 'ses_c', title: 'C', activity: 'stopped', lastReplyAt: 300 } };
  const { source } = setup({ records, here });
  const { sessions } = await source.listSessions({ folders: ['/w/p'] });
  assert.deepEqual(['ses_a', 'ses_b', 'ses_c'].map((id) => sessions.find((s) => s.sessionId === id).viewedAt), [900, 300, 300]);
});

test('processesChanged(), as a page sees the run that wrote its conversation end, reads what runs elsewhere again at once, also within 10 seconds of the last reading', async () => {
  const clock = { at: Date.UTC(2026, 10, 26, 8, 30) };
  const activeRef = { ids: ['ses_a'] };
  const { source, scans } = setup({ records: [rec('ses_a')], clock, activeRef });
  source.processesChanged();
  await new Promise((r) => setImmediate(r));
  assert.equal(scans(), 0, 'nothing is read while the list reads no rows');
  await source.listSessions({ folders: ['/w/p'] });
  assert.equal(scans(), 1);
  let fired = 0;
  source.onDidChangeSessions(() => fired++);
  clock.at += 1000;
  activeRef.ids = [];
  source.processesChanged();
  await new Promise((r) => setImmediate(r));
  assert.equal(scans(), 2, 'read again a second after the last reading');
  assert.equal(fired, 1, 'and the rows are built again, the run gone');
});

test('rows another window read later are announced at the next poll, even at the same stamp or while a change made elsewhere is held back', async () => {
  const clock = { at: Date.UTC(2026, 10, 26, 8, 30) };
  const db = { stamp: 's1', holding: 0 };
  const { source, timers } = setup({ records: [rec('ses_a')], clock, db });
  const poll = async () => { clock.at += 3000; await timers[1].fn(); await new Promise((r) => setImmediate(r)); };
  await source.listSessions({ folders: ['/w/p'] });
  await poll();
  let told = 0;
  source.onDidChangeSessions(() => { told++; });
  await poll();
  assert.equal(told, 0, 'nothing changed');
  db.theirs = 'r1';
  await poll();
  assert.equal(told, 1, 'another window read the database after this one, and found it different');
  await poll();
  assert.equal(told, 1, 'not again for the same reading');
  db.theirs = '';
  db.stamp = 's2';
  db.holding = 20000;
  await poll();
  assert.equal(told, 1, 'a write made elsewhere waits');
  db.theirs = 'r2';
  await poll();
  assert.equal(told, 2, 'unless another window has read it already');
  await poll();
  assert.equal(told, 2);
});

test('rows: a supervisor\'s row has steward true, and each poll of the database calls onPoll', async () => {
  const supervisors = new Set(['ses_a']);
  let polled = 0;
  const { source, timers } = setup({ records: [rec('ses_a'), rec('ses_b')], steward: (id) => supervisors.has(id), onPoll: () => { polled++; } });
  let { sessions } = await source.listSessions({ folders: ['/w/p'] });
  assert.equal(sessions.find((s) => s.sessionId === 'ses_a').steward, true);
  assert.ok(!('steward' in sessions.find((s) => s.sessionId === 'ses_b')));
  const poll = timers.find((t) => t.ms === 3000);
  await poll.fn();
  assert.equal(polled, 1);
  supervisors.clear();
  ({ sessions } = await source.listSessions({ folders: ['/w/p'] }));
  assert.ok(sessions.every((s) => !('steward' in s)), 'off the table, no supervisor');
  const failing = setup({ records: [rec('ses_a')], steward: () => { throw new Error('unreadable'); }, onPoll: () => { throw new Error('broken'); } });
  ({ sessions } = await failing.source.listSessions({ folders: ['/w/p'] }));
  assert.ok(!('steward' in sessions[0]));
  await failing.timers.find((t) => t.ms === 3000).fn();
});

test('actions: what the source can do, and each one carried out or refused with a reason', async () => {
  const records = [rec('ses_a'), rec('ses_open'), rec('ses_far'), rec('ses_tui'), rec('ses_kid', { parentId: 'ses_a' })];
  const { source, calls } = setup({ records, here: { ses_open: { activity: 'stopped' } }, holders: { ses_far: { pid: 9 } },
    places: { ses_tui: [{ kind: 'terminal', label: 'terminal pts/3 in ~/p', detail: [], running: false }] } });
  assert.deepEqual(source.sessionActions, { open: ['tab', 'sidebar'], openAsSet: true, create: ['tab', 'sidebar'], rename: true, delete: true, close: false, stop: true, own: [{ id: 'fork', title: 'Fork Conversation' }] });
  assert.deepEqual((await source.runSessionAction('create', [], { where: 'tab' })).results, [{ sessionId: 'ses_new', outcome: 'done' }]);
  assert.deepEqual((await source.runSessionAction('open', ['ses_a'], { where: 'tab' })).results, [{ sessionId: 'ses_a', outcome: 'done' }]);
  const tui = (await source.runSessionAction('open', ['ses_tui'], { where: 'tab' })).results[0];
  assert.equal(tui.outcome, 'refused');
  assert.match(tui.reason, /terminal pts\/3/);
  assert.equal((await source.runSessionAction('rename', ['ses_a'], { title: '  ' })).results[0].outcome, 'refused');
  assert.deepEqual((await source.runSessionAction('rename', ['ses_a'], { title: 'New name' })).results, [{ sessionId: 'ses_a', outcome: 'done' }]);
  const del = (await source.runSessionAction('delete', ['ses_open', 'ses_far', 'ses_tui', 'ses_a'], {})).results;
  assert.deepEqual(del.map((r) => r.outcome), ['refused', 'refused', 'refused', 'done']);
  assert.match(del[0].reason, /open in this window/);
  assert.match(del[1].reason, /another VS Code window/);
  assert.match(del[2].reason, /elsewhere/);
  assert.deepEqual(calls.filter((c) => c[0] === 'remove'), [['remove', 'ses_a']]);
  assert.deepEqual((await source.runSessionAction('fork', ['ses_a'], {})).results, [{ sessionId: 'ses_a', outcome: 'done' }]);
  assert.equal((await source.runSessionAction('pin', ['ses_a'], {})).results[0].outcome, 'refused', 'an action the source does not have');
  assert.equal((await source.describeDeletion(['ses_a', 'ses_kid']))[0].what, "The conversation and the sessions of its 1 subagent, from OpenCode's database");
  const old = setup({ records, canRename: false, canFork: false }).source;
  assert.deepEqual(old.sessionActions, { open: ['tab', 'sidebar'], openAsSet: true, create: ['tab', 'sidebar'], rename: false, delete: true, close: false, stop: true, own: [] });
  assert.match((await old.runSessionAction('rename', ['ses_a'], { title: 'x' })).results[0].reason, /OpenCode 2/);
  assert.deepEqual((await source.runSessionAction('close', ['ses_open'], {})).results,
    [{ sessionId: 'ses_open', outcome: 'refused', reason: 'Not closed: this window cannot close conversation tabs.' }], 'no close without the tabs to close');
});

test('close: closes the chat tabs of a conversation shown here', async () => {
  const records = [rec('ses_shown'), rec('ses_busy', { busy: true }), rec('ses_hidden'), rec('ses_stuck')];
  const chatTabs = { ids: new Set(['ses_shown', 'ses_busy', 'ses_stuck']), stuck: new Set(['ses_stuck']) };
  const { source, calls } = setup({ records, here: { ses_shown: { activity: 'stopped' }, ses_busy: { activity: 'working' } }, active: ['ses_busy'], chatTabs });
  assert.equal(source.sessionActions.close, true);
  const seen = [];
  source.onDidChangeSessions(() => seen.push(1));
  assert.deepEqual((await source.runSessionAction('close', ['ses_shown', 'ses_hidden'], {})).results, [
    { sessionId: 'ses_shown', outcome: 'done' },
    { sessionId: 'ses_hidden', outcome: 'refused', reason: 'Not closed: it is not shown in this window.' },
  ]);
  assert.deepEqual(calls.filter((c) => c[0] === 'closeTabs'), [['closeTabs', 'ses_shown']], 'a conversation without a tab here is left alone');
  assert.ok(!chatTabs.ids.has('ses_shown'));
  assert.ok(seen.length > 0, 'the list is read again');
  assert.equal(calls.filter((c) => c[0] === 'remove').length, 0, 'nothing is deleted');
  assert.ok((await source.listSessions({ folders: ['/w/p'] })).sessions.some((s) => s.sessionId === 'ses_shown'), 'it can be opened again from the list');
  assert.deepEqual((await source.runSessionAction('close', ['ses_busy'], {})).results, [{ sessionId: 'ses_busy', outcome: 'done' }],
    'a busy one is closed too: Agent Tower sends close for it only once the caller has confirmed');
  const stuck = (await source.runSessionAction('close', ['ses_stuck'], {})).results[0];
  assert.equal(stuck.outcome, 'failed');
  assert.match(stuck.reason, /did not close/);
});

/* OpenCode 2.4.1's session.update changes the title of an archived session and leaves time.archived as it was. */
test('an archived conversation is renamed like any other', async () => {
  const { source, calls } = setup({ records: [rec('ses_old', { archivedAt: 555 })] });
  assert.deepEqual((await source.runSessionAction('rename', ['ses_old'], { title: 'Renamed while archived' })).results, [{ sessionId: 'ses_old', outcome: 'done' }]);
  assert.deepEqual(calls.filter((c) => c[0] === 'rename'), [['rename', 'ses_old', 'Renamed while archived']]);
});

test('a turn running elsewhere stops a delete with a reason, and nothing is removed', async () => {
  const { source, calls } = setup({ records: [rec('ses_r', { busy: true })], active: ['ses_r'] });
  const r = (await source.runSessionAction('delete', ['ses_r'], {})).results[0];
  assert.equal(r.outcome, 'refused');
  assert.match(r.reason, /it is running a turn/);
  assert.equal(calls.filter((c) => c[0] === 'remove').length, 0);
});

test('import: the sessions OpenCode archived, with their archive times', async () => {
  const { source } = setup({ records: [rec('ses_a', { archivedAt: 555 }), rec('ses_b')] });
  assert.deepEqual(await source.importSessions({ folders: ['/w/p'] }), { archived: [{ sessionId: 'ses_a', at: 555 }], groups: [], pinned: [], colors: {} });
});

test('seen is written to OpenCode for a reply it has not recorded as seen; unread is not', async () => {
  const { source, calls } = setup({ records: [rec('ses_a', { lastReplyAt: 300, viewedAt: 0 }), rec('ses_b', { lastReplyAt: 300, viewedAt: 300 })] });
  await source.noteSeen(['ses_a', 'ses_b'], true);
  assert.deepEqual(calls.filter((c) => c[0] === 'view'), [['view', 'ses_a', 300]]);
  await source.noteSeen(['ses_a'], false);
  assert.equal(calls.filter((c) => c[0] === 'view').length, 1);
});

test('Account & usage, given at once from the last reading: the provider and model of the conversation in front, today\'s cost of every conversation, and this one\'s cost and tokens', async () => {
  const { source, calls } = setup({ records: [rec('ses_a')] });
  let told = 0;
  source.onDidChangeAccountInfo(() => { told++; });
  const first = source.accountInfo({ sessionId: 'ses_a' });
  assert.ok(!first || typeof first.then !== 'function', 'not a promise: Agent Tower does not wait for it');
  assert.deepEqual(first.rows.map((r) => [r.label, r.value]), [['Usage', 'Reading']], 'nothing read yet: the row says Reading');
  for (let i = 0; i < 50 && !told; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(told, 1, 'the core is told once the reading finishes');
  const info = source.accountInfo({ sessionId: 'ses_a' });
  assert.deepEqual(info.rows.map((r) => [r.label, r.value]), [['Provider', 'Amazon Bedrock'], ['Model', 'x.grok'], ['Today, all conversations', '$3.50']]);
  assert.deepEqual(info.conversation.rows.map((r) => [r.label, r.value]), [['Cost', '$0.25'], ['Tokens', '1.2K in · 30 out']]);
  assert.deepEqual(calls.filter((c) => c[0] === 'stats'), [['stats', 'America/Los_Angeles']]);
  source.accountInfo({ sessionId: 'ses_a' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls.filter((c) => c[0] === 'stats').length, 1, 'read again only after a minute');
  assert.equal(told, 1, 'and nothing new to tell');
  const none = source.accountInfo({ sessionId: '' });
  assert.deepEqual(none.rows.map((r) => r.label), ['Today, all conversations']);
});

test("Account & usage gives the conversation in front this window's title", async () => {
  const here = { ses_a: { title: 'Retry once, then reply', model: 'amazon-bedrock/x.grok' } };
  const { source } = setup({ records: [rec('ses_a', { title: '' })], here });
  let told = 0;
  source.onDidChangeAccountInfo(() => { told++; });
  source.accountInfo({ sessionId: 'ses_a' });
  for (let i = 0; i < 50 && !told; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(source.accountInfo({ sessionId: 'ses_a' }).conversation.title, 'Retry once, then reply');
  here.ses_a.title = 'New conversation';
  assert.equal(source.accountInfo({ sessionId: 'ses_a' }).conversation.title, 'New conversation', 'with no title anywhere, the placeholder');
});

test('Account & usage gives the provider and model of a conversation in front that has no record yet, from this window\'s snapshot', async () => {
  const here = { ses_new: { title: 'New conversation', model: 'amazon-bedrock/x.grok' } };
  const { source } = setup({ records: [rec('ses_a')], here });
  let told = 0;
  source.onDidChangeAccountInfo(() => { told++; });
  source.accountInfo({ sessionId: 'ses_new' });
  for (let i = 0; i < 50 && !told; i++) await new Promise((r) => setTimeout(r, 5));
  const info = source.accountInfo({ sessionId: 'ses_new' });
  assert.deepEqual(info.rows.map((r) => [r.label, r.value]), [['Provider', 'Amazon Bedrock'], ['Model', 'x.grok'], ['Today, all conversations', '$3.50']]);
  assert.equal(info.conversation, undefined, 'no figures of its own until OpenCode has a record of it');
});

test('with nothing else to show, OpenCode\'s part of Account & usage keeps one row with the reason', async () => {
  const read = async (source) => {
    source.accountInfo({ sessionId: '' });
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
    return (source.accountInfo({ sessionId: '' }).rows || []).map((r) => [r.label, r.value]);
  };
  const listError = { current: Object.assign(new Error('OpenCode was not found.'), { code: 'notFound' }) };
  const lost = setup({ listError, statsError: new Error('no OpenCode'), modelsState: { listed: true, count: 0 } }).source;
  let told = 0;
  lost.onDidChangeAccountInfo(() => { told++; });
  await lost.listSessions({ folders: ['/w'] });
  assert.deepEqual(await read(lost), [['OpenCode', 'Not found']], 'OpenCode not found comes first');
  listError.current = null;
  await lost.listSessions({ folders: ['/w'] });
  assert.deepEqual(await read(lost), [['Provider', 'No provider configured']], 'once OpenCode is found, an empty model list means no provider is configured');
  assert.ok(told >= 2, 'the core is told each time the row changes');
  assert.deepEqual(await read(setup({ statsError: new Error('broken'), modelsState: { listed: true, count: 3 } }).source), [['Usage', 'Not available']],
    'with providers but no statistics, the row says Not available');
  assert.deepEqual(await read(setup({ statsError: new Error('broken') }).source), [['Usage', 'Not available']], 'before the model list is read, the row says nothing about providers');
  assert.deepEqual(await read(setup({ modelsState: { listed: true, count: 0 } }).source), [['Today, all conversations', '$3.50']],
    'with today\'s cost, the part shows it as before');
});

test("today's statistics that could not be read are tried again only after a minute", async () => {
  const clock = { at: Date.UTC(2026, 10, 26, 8, 30) };
  const { source, calls } = setup({ records: [rec('ses_a')], statsError: new Error('broken'), clock });
  const read = async () => { source.accountInfo({ sessionId: 'ses_a' }); for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 2)); };
  const tries = () => calls.filter((c) => c[0] === 'stats').length;
  await read();
  assert.equal(tries(), 1);
  clock.at += 6000;
  await read();
  assert.equal(tries(), 1, 'the conversation is read again, the statistics are not');
  clock.at += 60000;
  await read();
  assert.equal(tries(), 2);
  assert.deepEqual(source.accountInfo({ sessionId: 'ses_a' }).conversation.rows.map((r) => r.label), ['Cost', 'Tokens']);
});

test("today's statistics are read again only once OpenCode's database has changed, at most once a minute, and on a new day", async () => {
  const clock = { at: Date.UTC(2026, 10, 26, 8, 30) };
  const db = { stamp: 's1', holding: 0 };
  const { source, calls } = setup({ records: [rec('ses_a')], clock, db });
  const read = async () => { source.accountInfo({ sessionId: 'ses_a' }); for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 2)); };
  const tries = () => calls.filter((c) => c[0] === 'stats').length;
  await read();
  assert.equal(tries(), 1);
  clock.at += 120000;
  await read();
  assert.equal(tries(), 1, 'nothing written since: the figures stand');
  db.stamp = 's2';
  db.holding = 20000;
  clock.at += 6000;
  await read();
  assert.equal(tries(), 1, 'a write waits while the database is held');
  db.holding = 0;
  clock.at += 6000;
  await read();
  assert.equal(tries(), 2, 'and is read once it is not');
  db.stamp = 's3';
  clock.at += 6000;
  await read();
  assert.equal(tries(), 2, 'at most once a minute');
  db.stamp = 's2';
  clock.at = Date.UTC(2026, 10, 27, 8, 1);
  await read();
  assert.equal(tries(), 3, 'on a new day the figures are read again, whatever the stamp');
});

test('today starts at midnight in the user\'s time zone', () => {
  const t = Date.UTC(2026, 10, 26, 8, 30);
  assert.equal(startOfDay(t, 'America/Los_Angeles'), Date.UTC(2026, 10, 26, 8, 0), 'midnight in Los Angeles is 08:00 UTC in November');
  assert.equal(startOfDay(t, 'UTC'), Date.UTC(2026, 10, 26, 0, 0));
});

test('no OpenCode: no rows and a short note with a download button; another failure: the error and the logs; a good reading clears it', async () => {
  const listError = { current: Object.assign(new Error('OpenCode was not found. Install it with npm.'), { code: 'notFound' }) };
  const { source } = setup({ records: [rec('ses_a')], listError });
  let told = 0;
  source.onDidChangeSessionsNotice(() => told++);
  assert.equal(source.sessionsNotice(), null);
  assert.deepEqual(await source.listSessions({ folders: ['/w/p'] }), { sessions: [], cursor: null }, 'nothing to list is not a failed list');
  assert.deepEqual(source.sessionsNotice(), { text: 'OpenCode was not found. Download it with the button here, or set the path of the one you have in agentTower.chat.opencode.path.',
    actions: [{ label: 'Download OpenCode', command: 'x.downloadOpenCode', arguments: [] }, { label: 'Show logs', command: 'x.showLogs', arguments: [] }] });
  assert.equal(told, 1);
  listError.current = new Error('session.list was not JSON');
  await assert.rejects(source.listSessions({ folders: ['/w/p'] }), /not JSON/, 'a failed list still rejects, so the core reports it');
  assert.deepEqual(source.sessionsNotice(), { text: "Couldn't list OpenCode's conversations: session.list was not JSON", actions: [{ label: 'Show logs', command: 'x.showLogs', arguments: [] }] });
  listError.current = null;
  assert.equal((await source.listSessions({ folders: ['/w/p'] })).sessions.length, 1);
  assert.equal(source.sessionsNotice(), null);
  assert.equal(told, 3);
  const nowhere = setup({ listError: { current: Object.assign(new Error('OpenCode was not found.'), { code: 'notFound' }) }, canDownload: false }).source;
  await nowhere.listSessions({ folders: ['/w/p'] });
  assert.deepEqual(nowhere.sessionsNotice().actions, [{ label: 'Install OpenCode', command: 'x.installAgent', arguments: ['opencode'] }, { label: 'Show logs', command: 'x.showLogs', arguments: [] }],
    'no download for a platform without a build: Install OpenCode, Install an Agent for OpenCode, which says how to install it');
  assert.equal(nowhere.sessionsNotice().text, 'OpenCode was not found. Install it with the button here, or set the path of the one you have in agentTower.chat.opencode.path.');
  assert.ok(nowhere.sessionsNotice().text.length <= 300, 'the note fits the 300 characters the list gives it');
});

test('an OpenCode too old to read from lists nothing, its note says how to update it, Account & usage shows Too old, and its statistics are not read', async () => {
  const msg = 'OpenCode 1.2.27 is too old: Agent Tower needs 1.19.6 or later. Update it with npm install -g opencode-ai@latest.';
  const listError = { current: Object.assign(new Error(msg), { code: 'tooOld' }) };
  const { source, calls } = setup({ records: [rec('ses_a')], listError });
  const rows = async () => {
    source.accountInfo({ sessionId: '' });
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
    return (source.accountInfo({ sessionId: '' }).rows || []).map((r) => [r.label, r.value]);
  };
  assert.deepEqual(await source.listSessions({ folders: ['/w/p'] }), { sessions: [], cursor: null }, 'nothing to list is not a failed list');
  assert.deepEqual(source.sessionsNotice(), { text: `${msg} Or download it with the button here.`, actions: [{ label: 'Download OpenCode', command: 'x.downloadOpenCode', arguments: [] },
    { label: 'Show logs', command: 'x.showLogs', arguments: [] }] }, 'where a download is published, the note offers it');
  assert.ok(source.sessionsNotice().text.length <= 300, 'the note fits the 300 characters the list gives it');
  assert.deepEqual(await rows(), [['OpenCode', 'Too old']]);
  assert.equal(calls.filter((c) => c[0] === 'stats').length, 0, 'no statistics are read from an OpenCode that is too old');
  listError.current = null;
  assert.equal((await source.listSessions({ folders: ['/w/p'] })).sessions.length, 1);
  assert.equal(source.sessionsNotice(), null, 'once it is updated, a successful listing clears the note');
  assert.deepEqual(await rows(), [['Today, all conversations', '$3.50']], 'the statistics are read again');
  listError.current = Object.assign(new Error(msg), { code: 'tooOld' });
  await source.listSessions({ folders: ['/w/p'] });
  assert.deepEqual(source.accountInfo({ sessionId: '' }).rows.map((r) => [r.label, r.value]), [['OpenCode', 'Too old']],
    'once OpenCode is too old, the figures read before are not shown as current');
  const named = setup({ records: [rec('ses_a')], listError: { current: Object.assign(new Error(msg), { code: 'tooOld' }) }, configured: true }).source;
  await named.listSessions({ folders: ['/w/p'] });
  assert.deepEqual(named.sessionsNotice(), { text: msg, actions: [{ label: 'Show logs', command: 'x.showLogs', arguments: [] }] },
    'for the OpenCode the path setting names, the note offers no download, which would not be used in its place');
});

test('with no background service, polling the database starts no more private servers', async (t) => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { createSessionIndex } = require('../../src/opencode/session-index');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-poll-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const db = path.join(root, 'opencode.db');
  fs.writeFileSync(db, 'x');
  let runs = 0;
  /* 2.4.1's private server writes the database as it starts. */
  const execFile = (file, args, opts, cb) => {
    runs++;
    fs.writeFileSync(db, 'x'.repeat(2 + (runs % 7)));
    setImmediate(() => cb(null, JSON.stringify(args[1] === 'session.list'
      ? { data: [{ id: 'ses_a', title: 'T', location: { directory: '/w/p' }, time: { created: 1, busy: 2, idle: 3 } }], cursor: { next: null } }
      : { data: { cost: 0 } }), ''));
  };
  const index = createSessionIndex({ found: () => ({ path: '/fake/opencode', version: { major: 2 } }), paths: async () => ({ state: path.join(root, 'state'), db }),
    execFile, platform: 'linux', readsFile: path.join(root, 'reads.json') });
  let clock = Date.UTC(2026, 10, 26, 8, 30);
  const timers = [];
  const source = createSessionSource({
    index, platform: 'linux', manager: { has: () => false, snapshot: () => null }, holder: () => null, stats: (a, b, z) => index.stats(a, b, z),
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    now: () => clock, setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearInterval: () => {},
  });
  t.after(() => source.dispose());
  /* As Agent Tower's list does: either event schedules one refresh, which reads the rows and then Account & usage. */
  const refresh = async () => { await source.listSessions({ folders: ['/w/p'] }); source.accountInfo({ sessionId: '' }); };
  let pending = null;
  const schedule = () => { if (!pending) pending = new Promise((r) => setTimeout(r, 1)).then(() => { pending = null; return refresh(); }); };
  source.onDidChangeSessions(schedule);
  source.onDidChangeAccountInfo(schedule);
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 2)); };
  await refresh();
  await settle();
  clock += 6000;
  await refresh();
  await settle();
  const poll = timers.find((x) => x.ms === 3000);
  const before = runs;
  for (let i = 0; i < 5; i++) {
    clock += 3000;
    await poll.fn();
    await settle();
  }
  assert.equal(runs, before, 'the polls find no change');
});

test('with no background service, changes made elsewhere are announced and read together once 30 seconds have passed, and a change this window made at once', async (t) => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { createSessionIndex, HOLD_MS } = require('../../src/opencode/session-index');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-hold-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const db = path.join(root, 'opencode.db');
  fs.writeFileSync(db, 'x');
  let lists = 0;
  let version = 0;
  const execFile = (file, args, opts, cb) => {
    if (args[1] === 'session.list') lists++;
    fs.writeFileSync(db, 'x'.repeat(2 + (lists % 7)));
    setImmediate(() => cb(null, JSON.stringify(args[1] === 'session.list'
      ? { data: [{ id: 'ses_a', title: `T${version}`, location: { directory: '/w/p' }, time: { created: 1, busy: 2, idle: 3 } }], cursor: { next: null } }
      : { data: { cost: 0 } }), ''));
  };
  let clock = Date.UTC(2026, 10, 26, 8, 30);
  const index = createSessionIndex({ found: () => ({ path: '/fake/opencode', version: { major: 2 } }), paths: async () => ({ state: path.join(root, 'state'), db }),
    execFile, platform: 'linux', readsFile: path.join(root, 'reads.json'), now: () => clock });
  const timers = [];
  const source = createSessionSource({
    index, platform: 'linux', manager: { has: () => false, snapshot: () => null }, holder: () => null, stats: (a, b, z) => index.stats(a, b, z),
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    now: () => clock, setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearInterval: () => {},
  });
  t.after(() => source.dispose());
  let shown = '';
  const refresh = async () => { shown = (await source.listSessions({ folders: ['/w/p'] })).sessions[0].title; source.accountInfo({ sessionId: '' }); };
  let pending = null;
  let announced = 0;
  const schedule = () => { if (!pending) pending = new Promise((r) => setTimeout(r, 1)).then(() => { pending = null; return refresh(); }); };
  source.onDidChangeSessions(() => { announced++; schedule(); });
  source.onDidChangeAccountInfo(schedule);
  const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 2)); };
  await refresh();
  await settle();
  const poll = timers.find((x) => x.ms === 3000);
  const tick = async () => { clock += 3000; await poll.fn(); await settle(); };
  const [before, heard] = [lists, announced];
  for (let i = 1; i <= 3; i++) { version = i; fs.writeFileSync(`${db}-wal`, `turn ${i}`); await tick(); }
  await refresh();
  await settle();
  for (let i = 4; i < HOLD_MS / 3000; i++) await tick();
  assert.equal(lists, before, 'nothing is read before the wait is over, a refresh for something else included');
  assert.equal(announced, heard, 'nor announced');
  assert.equal(shown, 'T0');
  await tick();
  assert.equal(lists, before + 1, 'the three changes are read once');
  assert.equal(shown, 'T3', 'the last change included');
  version = 4;
  fs.writeFileSync(`${db}-wal`, 'renamed here');
  source.changed();
  await settle();
  assert.equal(lists, before + 2);
  assert.equal(shown, 'T4');
});

/* A real session index with no background service running: each private server it starts writes the database, as
   2.4.1's does. `lists` counts its session.list runs. */
function privateIndex(t, clock = () => Date.UTC(2026, 10, 26, 8, 30)) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { createSessionIndex } = require('../../src/opencode/session-index');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-chat-private-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const db = path.join(root, 'opencode.db');
  fs.writeFileSync(db, 'x');
  const ctl = { lists: 0, version: 0, write: (what) => fs.writeFileSync(`${db}-wal`, what) };
  const execFile = (file, args, opts, cb) => {
    if (args[1] === 'session.list') ctl.lists++;
    fs.writeFileSync(db, 'x'.repeat(2 + (ctl.lists % 7)));
    setImmediate(() => cb(null, JSON.stringify(args[1] === 'session.list'
      ? { data: [{ id: 'ses_a', title: `T${ctl.version}`, location: { directory: '/w/p' }, time: { created: 1, busy: 2, idle: 3 } }], cursor: { next: null } }
      : { data: { cost: 0 } }), ''));
  };
  ctl.index = createSessionIndex({ found: () => ({ path: '/fake/opencode', version: { major: 2 } }), paths: async () => ({ state: path.join(root, 'state'), db }),
    execFile, platform: 'linux', readsFile: path.join(root, 'reads.json'), now: clock });
  return ctl;
}

function privateSource(t, ctl, extra = {}) {
  const calls = [];
  const source = createSessionSource({
    index: ctl.index, platform: 'linux', manager: { has: () => false, snapshot: () => null }, holder: () => null, stats: (a, b, z) => ctl.index.stats(a, b, z),
    canRename: () => true, rename: async () => {}, open: async (id) => { calls.push(['open', id]); return true; }, remove: async (id) => calls.push(['remove', id]),
    elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
    now: () => Date.UTC(2026, 10, 26, 8, 30), setInterval: () => 0, clearInterval: () => {}, ...extra,
  });
  t.after(() => source.dispose());
  return { source, calls };
}

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 2)); };

test('news of a conversation found in the last reading waits for the database like a change made elsewhere; news of a session not found there, and a rename from the list, are read at once', async (t) => {
  const ctl = privateIndex(t);
  const { source } = privateSource(t, ctl);
  let shown = '';
  const refresh = async () => { shown = (await source.listSessions({ folders: ['/w/p'] })).sessions[0].title; source.accountInfo({ sessionId: '' }); };
  let pending = null;
  const schedule = () => { if (!pending) pending = new Promise((r) => setTimeout(r, 1)).then(() => { pending = null; return refresh(); }); };
  source.onDidChangeSessions(schedule);
  source.onDidChangeAccountInfo(schedule);
  await refresh();
  await settle();
  const before = ctl.lists;
  ctl.version = 1;
  ctl.write('a turn ended');
  source.touched('ses_a');
  await settle();
  assert.equal(ctl.lists, before, 'a turn of a listed conversation is not read at once');
  assert.equal(shown, 'T0');
  source.touched('ses_new');
  await settle();
  assert.equal(ctl.lists, before + 1, 'news of a session not in the last reading is read at once');
  assert.equal(shown, 'T1');
  ctl.version = 2;
  ctl.write('renamed');
  assert.equal((await source.runSessionAction('rename', ['ses_a'], { title: 'T2' })).results[0].outcome, 'done');
  await settle();
  assert.equal(ctl.lists, before + 2, 'a rename from the list is read at once');
  assert.equal(shown, 'T2');
});

test('opening or describing a conversation found in the last reading starts no private server; one not found there is read at once', async (t) => {
  const ctl = privateIndex(t);
  const { source, calls } = privateSource(t, ctl);
  await source.listSessions({ folders: ['/w/p'] });
  assert.equal(ctl.lists, 1);
  ctl.write('a turn ran elsewhere');
  assert.equal((await source.runSessionAction('open', ['ses_a'], {})).results[0].outcome, 'done');
  assert.match((await source.describeDeletion(['ses_a']))[0].what, /^The conversation, from/);
  assert.equal(ctl.lists, 1, 'the rows read last are used, with no new listing');
  assert.deepEqual(calls, [['open', 'ses_a']]);
  assert.equal((await source.runSessionAction('open', ['ses_gone'], {})).results[0].outcome, 'done');
  assert.equal(ctl.lists, 2, 'a session not among them is looked for at once');
  await source.describeDeletion(['ses_other']);
  assert.equal(ctl.lists, 2, 'and the database has not changed since');
});

test('marking replies seen leaves the rows read in place', async () => {
  const { source, calls } = setup({ records: [rec('ses_a', { lastReplyAt: 300, viewedAt: 0 })] });
  await source.noteSeen(['ses_a'], true);
  assert.deepEqual(calls.filter((c) => c[0] === 'view' || c[0] === 'invalidate'), [['view', 'ses_a', 300]]);
});

test('an OpenCode conversation waiting in the conversation host at a question or a plan to approve, with no page here, is listed waiting for it, needing the user', async () => {
  const { needsYou, dialogOf } = require('../../../src/session-rules');
  const { source } = setup({
    records: [rec('ses_form'), rec('ses_plan')],
    hosted: async () => [{ id: 'ses_form', state: 'waiting', waitingFor: { kind: 'question', tool: 'question' } },
      { id: 'ses_plan', state: 'waiting', waitingFor: { kind: 'plan', tool: 'ExitPlanMode' } }],
  });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.deepEqual([by.ses_form.activity, by.ses_form.waitingFor.kind, needsYou(by.ses_form), dialogOf(by.ses_form)], ['waiting', 'question', true, true]);
  assert.deepEqual([by.ses_plan.activity, by.ses_plan.waitingFor.kind, needsYou(by.ses_plan), dialogOf(by.ses_plan)], ['waiting', 'plan', true, true]);
});

test('rows: OpenCode\'s record of a reply in a turn that ended with quiet replies only is not the last reply, open here or in the conversation host', async () => {
  const records = [rec('ses_here', { lastActiveAt: 2008, lastReplyAt: 2008 }), rec('ses_host', { lastActiveAt: 2008, lastReplyAt: 2008 }),
    rec('ses_loud', { lastActiveAt: 3008, lastReplyAt: 3008 }), rec('ses_after', { lastActiveAt: 2600, lastReplyAt: 2600 })];
  const { source } = setup({
    records,
    here: { ses_here: { sessionId: 'ses_here', title: 'Lead', activity: 'stopped', lastUserAt: 0, lastReplyAt: 1010, quietAt: 2015 },
      ses_loud: { sessionId: 'ses_loud', title: 'Lead', activity: 'stopped', lastUserAt: 0, lastReplyAt: 3010 } },
    hosted: async () => [{ id: 'ses_host', state: 'stopped', lastReplyAt: 1010, quietAt: 2015 }, { id: 'ses_after', state: 'stopped', lastReplyAt: 1010, quietAt: 2015 }],
  });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((s) => [s.sessionId, s]));
  assert.deepEqual([by.ses_here.lastReplyAt, by.ses_here.quietAt], [1010, 2015], 'open here');
  assert.deepEqual([by.ses_host.lastReplyAt, by.ses_host.quietAt], [1010, 2015], 'in the conversation host with no page here');
  assert.equal(by.ses_after.lastReplyAt, 2600, 'a reply OpenCode records after the quiet turn counts');
  assert.deepEqual([by.ses_loud.lastReplyAt, 'quietAt' in by.ses_loud], [3010, false], 'a turn that said something is a reply as before');
});

test('a conversation with no message yet that this window shows is listed as a new one, titled New conversation; one that no window here shows stays empty', async () => {
  const records = [rec('ses_shown', { title: '', lastReplyAt: 0, lastActiveAt: 100 }), rec('ses_gone', { title: '', lastReplyAt: 0, lastActiveAt: 100 })];
  const here = { ses_shown: { sessionId: 'ses_shown', title: 'New conversation', named: false, cwd: '/w/p', activity: 'stopped', lastUserAt: 0, lastActiveAt: 100 } };
  const { source } = setup({ records, here });
  const by = Object.fromEntries((await source.listSessions({ folders: ['/w/p'] })).sessions.map((x) => [x.sessionId, x]));
  assert.deepEqual([by.ses_shown.kind, by.ses_shown.blank, by.ses_shown.title], ['user', true, 'New conversation'],
    'open in this window with no message yet, it is a new conversation of the user\'s, which the list shows');
  assert.deepEqual([by.ses_gone.kind, by.ses_gone.blank], ['empty', undefined], 'one that no page here shows stays empty, and the list leaves it out');
});

test('delete with keepScratch leaves the scratch folder, and describeDeletion names those of the conversation and its subagents', async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-scratch-'));
  for (const id of ['ses_a', 'ses_kid']) fs.mkdirSync(path.join(home, 'scratch', id), { recursive: true });
  const records = [rec('ses_a'), rec('ses_kid', { parentId: 'ses_a' }), rec('ses_b')];
  const { source, calls } = setup({ records, scratchOf: (id) => path.join(home, 'scratch', id) });
  const said = await source.describeDeletion(['ses_a', 'ses_b']);
  assert.deepEqual(said.map((x) => [x.sessionId, x.scratch]), [['ses_a', [path.join(home, 'scratch', 'ses_a'), path.join(home, 'scratch', 'ses_kid')]], ['ses_b', []]],
    'the scratch folders that exist, of it and of its subagents');
  await source.runSessionAction('delete', ['ses_b'], { keepScratch: true });
  await source.runSessionAction('delete', ['ses_a'], {});
  assert.deepEqual(calls.filter((c) => c[0] === 'remove'), [['remove', 'ses_b', { keepScratch: true }], ['remove', 'ses_a']],
    'keepScratch goes to remove(), which leaves the folder to Agent Tower; without it the delete is as before');
  fs.rmSync(home, { recursive: true, force: true });
});

test('a reading of the rows that takes SLOW_ROWS_MS or more is logged with how long each part of it took', async () => {
  const clock = { at: 1000 };
  const lines = [];
  let slowHost = true;
  const index = { list: async () => { clock.at += 7000; return [rec('ses_a')]; }, all: async () => [], stamp: async () => 's1' };
  const elsewhere = { scan: async () => { clock.at += 500; return { at: 1, procs: [], tabs: new Map(), active: new Set() }; },
    placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) };
  const source = createSessionSource({ index, elsewhere, manager: { has: () => false, snapshot: () => null }, ours: () => false, holder: () => null,
    otherWindows: async () => [], hosted: async () => { if (slowHost) clock.at += 3000; return []; }, canRename: () => false, canFork: () => false,
    commands: {}, platform: 'linux', now: () => clock.at, setInterval: () => 0, clearInterval: () => {}, log: (l) => lines.push(l) });
  const { sessions } = await source.listSessions({ folders: ['/w/p'] });
  assert.deepEqual(sessions.map((s) => s.sessionId), ['ses_a']);
  assert.deepEqual(lines.filter((l) => l.startsWith('reading the rows')), ["reading the rows took 10500 ms: looking for OpenCode elsewhere 500 ms, the worktrees 0 ms, "
    + "OpenCode's records 7000 ms, the other windows 0 ms, the conversation host 3000 ms (1 record)"]);
  lines.length = 0;
  slowHost = false;
  index.list = async () => { clock.at += 1500; return [rec('ses_a')]; };
  await source.listSessions({ folders: ['/w/p'] });
  assert.deepEqual(lines.filter((l) => l.startsWith('reading the rows')), [], 'a reading under SLOW_ROWS_MS is not logged');
});

test("a supervisor's create passes its first message and the supervisor on to the window, and only a well-formed one", async () => {
  const { source, calls } = setup();
  const first = { text: 'Fix the parser.', supervisor: { sourceId: 'codex', sessionId: '019a0000-0000-7000-8000-000000000001' } };
  await source.runSessionAction('create', [], { where: 'tab', unshown: true, first });
  await source.runSessionAction('create', [], { where: 'tab', first: { text: '  ' } });
  await source.runSessionAction('create', [], { where: 'tab', first: { text: 'Go.', supervisor: { sourceId: 7 } } });
  assert.deepEqual(calls.creates, [{ unshown: true, first }, {}, { first: { text: 'Go.', supervisor: null } }]);
});
