// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of a session list row whose conversation the conversation host still runs in a window that runs its
 * conversations itself (agentTower.chat.runInBackground off, after a reload): a tab of this window waits for the host
 * to let go of it (chat/src/host/host-let-go.js), and the row's dot says what it does there, as before the reload. The
 * chat pages read the host's state file whatever the setting says (chat/index.js hostStates and the host watch). From
 * that file to a row of src/session-list.js, through the chat pages' Claude Code source (chat/src/host/engine-source.js)
 * and the OpenCode source (chat/src/host/session-source.js): a green ring for background work, a green dot for a turn,
 * red for a wait, for one with its tab here and for one with no tab; once the host has let go of it, the row has no dot
 * until it runs here. Against stand-ins for VS Code, Agent Tower and the engine module; this process stands in for the
 * host's.
 */
const fs = require('fs');
const path = require('path');

const BG = 'c1a0d000-1111-4222-8333-44445555bb01';
const RUN = 'c1a0d000-1111-4222-8333-44445555bb02';
const ASK = 'c1a0d000-1111-4222-8333-44445555bb03';
const AWAY = 'c1a0d000-1111-4222-8333-44445555bb04';
const OC = 'ses_0000bbbb0005HeldDot';
const PLACE = 'the Agent Tower background process';

module.exports = async ({ eq, root, tmp, wait }) => {
  /* ── chat/index.js reads the host's state file with the setting off too ── */
  {
    const glue = fs.readFileSync(path.join(root, 'chat', 'index.js'), 'utf8');
    const hosted = [...glue.matchAll(/^\s*hosted: async \([^)]*\) =>[^\n]*$/gm)].map((m) => m[0].trim());
    const watchAt = glue.indexOf("require('./src/host/host-states').watchHost(");
    const before = watchAt > 0 ? glue.slice(glue.lastIndexOf('\n', glue.lastIndexOf('\n', watchAt) - 1), watchAt) : '';
    eq([hosted.length, hosted.filter((l) => /\binHost\b/.test(l)), /\bif \(inHost\)/.test(before), watchAt > 0], [2, [], false, true],
      "the chat pages' sources read what the conversation host says of its conversations, and watch it, whether or not agentTower.chat.runInBackground is on");
  }

  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { createBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
  const { createSessionSource } = require(path.join(root, 'chat', 'src', 'host', 'session-source.js'));
  const { hostConversations } = require(path.join(root, 'chat', 'src', 'host', 'host-states.js'));
  const { readStates } = require(path.join(root, 'src', 'agent-host', 'state.js'));
  const rules = require(path.join(root, 'src', 'session-rules.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(50); } };

  /* The host's state file, as src/agent-host/state.js writes it, its process this one. */
  const instances = tmp('held-dot-instances');
  const writeState = (conversations) => {
    const d = path.join(instances, 'live');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'state.json'), JSON.stringify({ format: 1, instanceId: 'live', pid: process.pid, version: '0', protocol: 1, startedAt: 1, at: 1, conversations }));
  };
  const conv = (engine, id, state, extra = {}) => ({ [`${engine}:${id}`]: { engine, id, state, title: `T ${id.slice(-4)}`, cwd: '/w', attached: 0, lastActiveAt: 5, ...extra } });
  let host = { ...conv('claude', BG, 'background'), ...conv('claude', RUN, 'working'),
    ...conv('claude', ASK, 'waiting', { waitingFor: { kind: 'permission', tool: 'Bash' } }), ...conv('claude', AWAY, 'background'), ...conv('opencode', OC, 'background') };
  writeState(host);
  /* As chat/index.js reads it for its sources (hostStates). */
  const hostStates = (engine) => hostConversations({ engine, instancesDir: instances, readStates });

  /* ── The Claude Code source and the session list ── */
  const { vscode, control } = fake.create({ trusted: true });
  const folder = tmp('held-dot-ws');
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
  /* The engine's rows: no turn runs in this window's engine, which names the background process as where each is open. */
  const rowOf = (id, title) => ({ id, title, cwd: folder, createdAt: 1, lastActiveAt: Date.now() - 60e3, status: 'idle',
    elsewhere: [{ kind: 'other', label: PLACE, detail: ['running for 39s'], running: false }] });
  const engineRows = [rowOf(BG, 'Background command'), rowOf(RUN, 'Turn running'), rowOf(ASK, 'Asks'), rowOf(AWAY, 'No tab')];
  const changes = new Set();
  const backend = createBackend({ load: () => ({
    create: () => ({
      listSessions: async () => engineRows.map((r) => Object.assign({}, r)),
      onDidChangeSessions: (fn) => { changes.add(fn); return { dispose: () => changes.delete(fn) }; },
      engineOf: (id) => (engineRows.some((r) => r.id === id) ? 'claude' : ''),
      engine: () => null,
    }),
  }) });
  const registered = [];
  const core = { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } };
  /* This window's engine has none of them open: each tab waits for the host to let go of its conversation. */
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  /* What the host watch tells the sources (chat/index.js hostChanged). */
  const hostChanged = new vscode.EventEmitter();
  const all = registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '', hosted: async (engine) => hostStates(engine),
    onDidChangeHost: hostChanged.event,
    isChatTab: (t) => !!(t && t.input && t.input.chat), sessionOfUri: (u) => (u && u.sid) || '', folders: () => [folder], log: () => {}, env: {}, home: tmp('held-dot-home') });
  const cc = registered.find((s) => s.id === 'claude-code');
  try {
    const entries = [{ id: 'claude-code', source: cc }];
    const shared = tmp('held-dot-shared');
    const h = { vscode, registry: { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null },
      trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), shared: (name) => path.join(shared, name), asksOf: () => 0, open: async () => 'sent', settings: () => ({}) };
    const list = L.createSessionList(h, { since: 1 });
    const rows = () => (list.model().sections.find((s) => s.key === 'ungrouped') || { rows: [] }).rows;
    const look = (id) => { const r = rows().find((x) => x.id === id) || {}; return [r.dot, r.stripe, /Background work is running|A turn is running|A dialog waits for you/.exec(r.hover || '') ? RegExp.lastMatch : '']; };
    control.setTabs(['Background command', 'Turn running', 'Asks'].map((label, i) => ({ label, input: { chat: true, uri: { sid: [BG, RUN, ASK][i] } } })), 0);
    await list.refresh();
    eq([look(BG), look(RUN), look(ASK)], [['greenRing', 'here', 'Background work is running'], ['green', 'here', 'A turn is running'], ['red', 'here', 'A dialog waits for you']],
      'a tab here waiting for the host: its row has the green ring while the host runs work in the background, the green dot while it runs a turn, red while it waits for an answer');
    eq(look(AWAY)[0], 'greenRing', 'and one the host runs with no tab of it has the dot of what it does there');

    /* The host lets go of the first: its row has no dot until it runs here. */
    delete host[`claude:${BG}`];
    writeState(host);
    hostChanged.fire();
    const gone = await until(() => look(BG)[0] === '');
    eq([gone, look(BG)], [true, ['', 'here', '']], 'once the host has let go of it and says so, its row has no dot of the host');
    list.dispose();
  } finally {
    all.dispose();
  }

  /* ── The OpenCode source ── */
  {
    const rec = (id) => ({ id, title: 'OpenCode held', cwd: '/w/p', parentId: '', createdAt: 100, lastActiveAt: 300, lastReplyAt: 300, viewedAt: 0,
      archivedAt: 0, busy: false, cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, model: '', outcome: '' });
    const source = createSessionSource({
      index: { list: async () => [rec(OC)], all: async () => [rec(OC)], stamp: async () => 's1' },
      elsewhere: { scan: async () => ({ at: 1, procs: [], tabs: new Map(), active: new Set() }), placesOf: () => [], kindOf: () => 'user', noteRuns: () => ({}) },
      manager: { has: () => false, snapshot: () => null },
      ours: () => false, holder: () => null, otherWindows: async () => [], hosted: async () => hostStates('opencode'),
      open: async () => true, create: async () => 'ses_new', canRename: () => true, rename: async () => {}, remove: async () => {},
      canFork: () => false, fork: async () => {}, markViewed: async () => {}, stats: async () => ({ cost: 0 }),
      commands: {}, now: () => 1000, setInterval: () => 0, clearInterval: () => {}, platform: 'linux',
    });
    const s = (await source.listSessions({ folders: ['/w/p'] })).sessions.find((x) => x.sessionId === OC) || {};
    eq([s.activity, rules.dotOf(s)], ['background', 'greenRing'], 'an OpenCode conversation the host runs work of in the background has the green ring too');
    source.dispose && source.dispose();
  }
};
