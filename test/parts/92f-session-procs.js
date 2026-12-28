// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that more than one process has open, from the Claude Code engine's row to what the user sees: the
 * chat pages' source hands on each process (`procs`) and, for Claude Code, where else it is open while this window has
 * it open (chat/src/host/backend.js normInfo, chat/src/host/engine-source.js toSession); the session list holds them
 * to the protocol (src/session-list.js sessionOf), works out where each runs from the windows' entries
 * (src/session-windows.js) and lists them in the row's hover; the Supervisor panel marks the row "N processes" with the
 * same lines in its hover (src/supervisors/view.js), from the session list's row (src/supervisors/window.js).
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const CC = 'c1a0d000-1111-4222-8333-444455556001';
const CC2 = 'c1a0d000-1111-4222-8333-444455556002';
const CX = '01a20000-0000-7000-8000-0000000d6001';
const T0 = Date.UTC(2026, 2, 1, 9, 12);

module.exports = async ({ eq, tmp, root, wait }) => {
  const { registerAll, toSession } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { createBackend, normInfo } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const W = require(path.join(root, 'src', 'session-windows.js'));
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const lines = require(path.join(root, 'src', 'process-lines.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const stamp = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

  const here = { pid: 4100, startedAt: T0, kind: 'here', label: 'Agent Tower', host: process.pid };
  const tmux = { pid: 4200, startedAt: T0 + 60000, kind: 'terminal', label: 'tmux session "work" in ~/p', host: 77 };
  const other = { pid: 4300, startedAt: 0, kind: 'vscode', label: 'another VS Code window', host: process.ppid };

  /* ── The chat pages' source ── */
  eq([normInfo({ id: CC, procs: [here, tmux] }).procs, 'procs' in normInfo({ id: CC, procs: [] }), 'procs' in normInfo({ id: CC, procs: 'x' })],
    [[here, tmux], false, false], 'the backend keeps the engine\'s processes of a row, and none when it gives none');
  const many = [here, { pid: -1, kind: 'here', label: 'x' }, { pid: 4400, kind: 'odd', label: 'L'.repeat(200), startedAt: 'soon', host: 9 }, tmux,
    ...Array.from({ length: 8 }, (_, i) => ({ pid: 5000 + i, kind: 'exec', label: 'a claude -p run' }))];
  const cut = toSession(normInfo({ id: CC, procs: many }), null).procs;
  eq([cut.length, cut[0], cut[1].kind, cut[1].label.length, cut[1].startedAt, 'host' in cut[1], cut[2], cut.every((p) => p.pid > 0)],
    [7, here, 'other', 80, 0, false, { pid: 4200, startedAt: T0 + 60000, kind: 'terminal', label: 'tmux session "work" in ~/p' }, true],
    'a row\'s processes are at most 8 of what the engine gave, those without a pid left out, each kind one of the list\'s, a label at most 80 characters, '
    + 'and the extension host only on this engine\'s own and another window\'s');
  const away = [{ kind: 'terminal', label: 'tmux session "work" in ~/p', detail: [], running: true }];
  const shownHere = { sessionId: CC, title: 'Parser', activity: 'stopped' };
  eq([toSession({ id: CC, elsewhere: away }, shownHere, { othersOnly: true }).elsewhere, 'elsewhere' in toSession({ id: CX, elsewhere: away }, shownHere),
    toSession({ id: CX, elsewhere: away }, null).elsewhere.length],
  [away, false, 1], 'while this window has it open, Claude Code\'s other places are handed on; Codex\'s are this window\'s own and are not');

  /* Through the sources the chat pages register, the Claude Code one says where else a conversation open here is open. */
  {
    const rows = [
      { id: CC, title: 'Parser', cwd: '/w', createdAt: 1, lastActiveAt: 900, status: 'idle', processes: 2, procs: [here, tmux], elsewhere: away },
      { id: CX, title: 'Codex', cwd: '/w', createdAt: 1, lastActiveAt: 700, status: 'idle', elsewhere: [{ kind: 'vscode', label: 'another VS Code window', detail: [] }] },
    ];
    const engines = { [CC]: 'claude', [CX]: 'codex' };
    const backend = createBackend({ load: () => ({ create: () => ({ listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }),
      engineOf: (id) => engines[id] || '', engine: () => null, renameSession: async () => {}, deleteSession: async () => {} }) }) });
    const registered = [];
    const core = { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } };
    const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
    const open = { [CC]: { sessionId: CC, title: 'Parser', cwd: '/w', activity: 'stopped' }, [CX]: { sessionId: CX, title: 'Codex', cwd: '/w', activity: 'stopped' } };
    const manager = { has: (id) => !!open[id], snapshot: (id) => open[id] || null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
    const all = registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
      folders: () => ['/w'], log: () => {}, env: {}, home: tmp('procs-source-home') });
    const by = (id) => async () => (await registered.find((s) => s.id === id).listSessions({ folders: ['/w'] })).sessions[0];
    const cc = await by('claude-code')(), cx = await by('codex')();
    eq([cc.elsewhere.map((e) => e.label), cc.procs.map((p) => [p.pid, p.kind]), cc.processes, 'elsewhere' in cx],
      [['tmux session "work" in ~/p'], [[4100, 'here'], [4200, 'terminal']], 2, false],
      'a Claude Code conversation open here and in tmux keeps the tmux place, its two processes and their count; a Codex one open here has no other place');
    all.dispose();
  }

  /* ── The windows' entries name the window of an extension host ── */
  const plan = tmp('procs-plan');
  fs.mkdirSync(path.join(plan, W.WINDOWS_DIR), { recursive: true });
  const NOW = Date.now();
  const entry = (pid, o) => fs.writeFileSync(path.join(plan, W.WINDOWS_DIR, `${pid}.json`), JSON.stringify(Object.assign({ at: NOW, sessions: [] }, o)));
  entry(process.pid, { name: 'proj [SSH: dev]' });
  entry(process.ppid, { name: 'other-proj', sessions: [CC2] });
  entry(2147480000, { name: 'gone' });
  entry(1, { name: 'stale', at: NOW - W.STALE_MS - 1000 });
  const seen = W.elsewhere([{ sourceId: 'claude-code', planDir: plan }], { now: NOW });
  eq([seen.names.get(process.pid), seen.names.get(process.ppid), seen.names.has(2147480000), [...seen.names.values()].includes('stale'),
    [...seen.keys()], seen.get(JSON.stringify(['claude-code', CC2]))],
  ['proj [SSH: dev]', 'other-proj', false, false, [JSON.stringify(['claude-code', CC2])], [{ pid: process.ppid, name: 'other-proj' }]],
  'every current entry names its window, this one\'s among them, while only the other windows count as showing a conversation');

  /* ── The session list ── */
  const s = L.sessionOf({ sessionId: CC, title: 'T', procs: [here, { pid: 0, kind: 'here' }, { pid: 4500, kind: 'odd', label: 'L'.repeat(300), host: 3 }, tmux] });
  eq(s.procs, [here, { pid: 4500, startedAt: 0, kind: 'other', label: 'L'.repeat(80), host: 0 }, Object.assign({}, tmux, { host: 0 })],
    'a session\'s processes are held to the protocol: a pid, a known kind, a label of at most 80 characters, and a host only on the agent\'s own and a VS Code window\'s');
  {
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
    const shownIds = new Set([CC]);
    const conv = (id, o) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', createdAt: NOW - 3600e3, lastActiveAt: NOW - 60000 }, o);
    const src = { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'shows'], planDir: () => plan,
      listSessions: async () => ({ sessions: [conv(CC, { title: 'Parser', processes: 3, procs: [here, tmux, other] }),
        conv(CC2, { title: 'Lexer', processes: 2, procs: [Object.assign({}, here, { host: 999999 }), Object.assign({}, other, { startedAt: T0 })] }),
        conv('c1a0d000-1111-4222-8333-444455556003', { title: 'Docs', procs: [tmux] }), conv('c1a0d000-1111-4222-8333-444455556004', { title: 'Old', processes: 2 }),
        conv('c1a0d000-1111-4222-8333-444455556005', { title: 'Held', processes: 2, procs: [{ pid: 4600, startedAt: T0, kind: 'terminal', label: 'terminal pts/30 in /w' },
          { pid: 4700, startedAt: T0, kind: 'terminal', label: 'terminal pts/29 in /w' }],
        elsewhere: [{ kind: 'terminal', label: 'terminal pts/30 in /w', detail: ['process 4600, started 09:12', 'command codex app-server'] },
          { kind: 'terminal', label: 'terminal pts/29 in /w', detail: ['process 4700, started 09:12', 'command codex app-server'] },
          { kind: 'terminal', label: 'tmux session "logs" in /w', detail: ['process 4800, started 09:20', 'command tail -f log'] }] })], cursor: null }),
      onDidChangeSessions: () => ({ dispose() {} }), sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
      runSessionAction: async () => ({ results: [] }), shows: (x) => shownIds.has(x) };
    const entries = [{ id: 'claude-code', source: src }];
    const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
    const shared = tmp('procs-shared');
    const list = L.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(shared, n), asksOf: () => false, open: async () => 'sent', settings: () => ({}) }, { now: () => NOW, since: NOW - 400 * 24 * 3600e3 });
    await list.refresh();
    const rows = list.model().sections.flatMap((x) => x.rows);
    const hover = (title) => rows.find((r) => r.title === title).hover.split('\n');
    const after = (title) => { const h = hover(title); const i = h.findIndex((l) => /processes at once/.test(l)); return i < 0 ? [] : h.slice(i); };
    eq(after('Parser'), ['Claude Code runs this conversation in 3 processes at once, and what is sent to it can reach any of them:',
      `pid 4100, started ${stamp(T0)}, in Agent Tower, in this window`, `pid 4200, started ${stamp(T0 + 60000)}, in tmux session "work" in ~/p`,
      'pid 4300, started at an unknown time, in the VS Code window "other-proj"'],
    'the hover of a row open in three processes says so and names each: its pid, its start, and where it runs, with the window that shows it or whose extension host drives it');
    eq(after('Lexer'), ['Claude Code runs this conversation in 2 processes at once, and what is sent to it can reach any of them:',
      `pid 4100, started ${stamp(T0)}, in Agent Tower, in the VS Code window "other-proj"`, `pid 4300, started ${stamp(T0)}, in the VS Code window "other-proj"`],
    'one this window does not show runs in Agent Tower in the window that shows it');
    eq([after('Docs'), after('Old')], [[], ['Open in 2 processes at once']], 'one process says nothing; a count without the processes says how many');
    const held = hover('Held');
    const at = held.findIndex((l) => /processes at once/.test(l));
    eq([held.slice(held.indexOf('Open in terminal pts/30 in /w'), at), held.slice(at + 1)],
      [['Open in terminal pts/30 in /w', 'Open in terminal pts/29 in /w', 'Open in tmux session "logs" in /w', '  process 4800, started 09:20', '  command tail -f log'],
        [`pid 4600, started ${stamp(T0)}, in terminal pts/30 in /w`, `pid 4700, started ${stamp(T0)}, in terminal pts/29 in /w`]],
      'a place whose process the lines of its processes name has its own line alone, its process, start and command said once there; another place keeps its lines');
    eq(list.row('claude-code', CC).procs.map((p) => p.where), ['Agent Tower, in this window', 'tmux session "work" in ~/p', 'the VS Code window "other-proj"'],
      'the row keeps where each process runs, for the Supervisor panel');
    list.dispose();
  }

  /* ── The Supervisor panel ── */
  {
    const placed = [Object.assign({}, here, { where: 'Agent Tower, in this window' }), Object.assign({}, tmux, { where: tmux.label })];
    const SUP = 'c1a0d000-1111-4222-8333-444455556101', A1 = 'c1a0d000-1111-4222-8333-444455556102', A2 = 'c1a0d000-1111-4222-8333-444455556103';
    /* A Claude Code conversation's key is its session id (src/supervisors/keys.js). */
    const conv = (id, title, extra = {}) => ({ key: id, sourceId: 'claude-code', sessionId: id, label: 'Claude Code', title, open: true,
      activity: 'stopped', lastActiveAt: NOW - 60000, supervises: true, ...extra });
    const listed = [conv(SUP, 'Lead desk'), conv(A1, 'Parser', { procs: placed }), conv(A2, 'Docs', { procs: placed.slice(0, 1) })];
    const svc = { sessions: () => listed, titleOf: (k) => (listed.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
      state: () => ({ table: { [SUP]: { manages: [], names: {}, all: false } }, leads: {} }), now: () => NOW };
    const m = view.model(svc, { sourceId: 'claude-code', sessionId: SUP });
    const row = (t) => m.groups[0].rows.find((r) => r.title === t);
    const text = lines.processLines('Claude Code', placed, stamp).join('\n');
    eq([row('Parser').processes, row('Parser').processesText, row('Docs').processes, row('Docs').processesText], [2, text, 0, ''],
      'a row open in two processes counts them, with a line for each in its hover; one open in one has neither');
    const html = view.body(m);
    eq([/Parser<\/a><span class="twice" title="Claude Code runs this conversation in 2 processes at once, and what is sent to it can reach any of them:\npid 4100, started [^"]+, in Agent Tower, in this window\npid 4200, started [^"]+, in tmux session &quot;work&quot; in ~\/p">2 processes<\/span>/.test(html),
      (html.match(/class="twice"/g) || []).length], [true, 1], 'the panel marks it "2 processes" after its title, with the processes in its hover');
  }

  /* ── The window hands the session list's processes to the panel ── */
  {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const conv = (sessionId, title, extra = {}) => ({ sessionId, title, cwd: '/w', lastActiveAt: NOW, running: true, state: 'idle', activity: 'stopped', ...extra });
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'sessions', 'shows'],
      listConversations: async () => [conv('Sup0001', 'Supervisor'), conv('Conv0002', 'Parser')],
      listSessions: async () => ({ sessions: [conv('Sup0001', 'Supervisor'), conv('Conv0002', 'Parser', { processes: 2, procs: [here, tmux] })], cursor: null }),
      onDidChangeSessions: () => ({ dispose() {} }), sessionActions: { open: ['tab'] }, runSessionAction: async () => ({ results: [] }), shows: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const sup = () => views && views._parts.supervisors();
    const procsNow = () => { const svc = sup() && sup().service(); const c = svc && svc.sessions().find((x) => x.sessionId === 'Conv0002'); return c ? c.procs || [] : []; };
    for (let i = 0; i < 150 && procsNow().length < 2; i++) {
      if (views && views.sessionList) { try { await views.sessionList.refresh(); } catch (_) { /* read again next round */ } }
      if (sup() && sup().service()) sup().service().refresh();
      await wait(20);
    }
    eq(procsNow().map((p) => [p.pid, p.where]), [[4100, 'Agent Tower, in this window'], [4200, 'tmux session "work" in ~/p']],
      'the supervisors\' table has each process of a conversation, with where it runs, from the session list');
    listen.dispose();
    b.close();
  }
};
