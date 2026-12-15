// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex conversations that are not open in this window, in the Conversations view (chat/src/host/engine-source.js
 * listConversations) and in the conversation host's session table, which the list of conversations to message reads
 * (src/agent-host/module-api.js sessions()): one another process runs, one that left something running and one active in
 * the last fifteen minutes count as running (chat/src/host/codex-listed.js), whether or not they keep a work plan; an
 * older one is listed only while it has a plan file, and a sub-agent's not at all. Claude Code's are listed as before.
 * And the line the Codex source writes for each conversation it deletes. Against stand-ins for VS Code, Agent Tower, the
 * engine module, the session manager and the host's records.
 */
const fs = require('fs');
const path = require('path');

const RECENT = '01a20000-0000-7000-8000-0000000e0001';
const OLD = '01a20000-0000-7000-8000-0000000e0002';
const PLANNED = '01a20000-0000-7000-8000-0000000e0003';
const ELSEWHERE = '01a20000-0000-7000-8000-0000000e0004';
const ASKING = '01a20000-0000-7000-8000-0000000e0005';
const LEFT = '01a20000-0000-7000-8000-0000000e0006';
const CHILD = '01a20000-0000-7000-8000-0000000e0007';
const HERE = '01a20000-0000-7000-8000-0000000e0008';
const TEMP = '01a20000-0000-7000-8000-0000000e0009';
const CC = 'c1a0d000-1111-4222-8333-4444555500e1';
const CC_PLANNED = 'c1a0d000-1111-4222-8333-4444555500e2';

module.exports = async ({ eq, root, tmp }) => {
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { createBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));

  const t0 = Date.now();
  const MIN = 60e3;
  /* Rows as the Codex engine lists them; Claude Code's as its engine does. */
  const rows = [
    { id: RECENT, title: 'Ran in a terminal', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 2 * MIN, status: 'idle', kind: 'user' },
    { id: OLD, title: 'Long ago', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 60 * MIN, status: 'idle', kind: 'user' },
    { id: PLANNED, title: 'Long ago, with a plan', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 60 * MIN, status: 'idle', kind: 'user' },
    { id: ELSEWHERE, title: 'codex exec in it', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 30 * MIN, status: 'working', kind: 'user' },
    { id: ASKING, title: 'Waits in a terminal', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 30 * MIN, status: 'waiting', kind: 'user', waitingFor: { kind: 'permission', tool: 'Bash' } },
    { id: LEFT, title: 'Left a command', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 30 * MIN, status: 'idle', kind: 'user', leftRunning: { detached: 1, codexExec: 0 } },
    { id: CHILD, title: 'Hubble', cwd: '/w', createdAt: 1, lastActiveAt: t0 - MIN, status: 'idle', kind: 'subagent', parentId: RECENT },
    { id: HERE, title: 'Open here', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 60 * MIN, status: 'idle', kind: 'user' },
    { id: TEMP, title: 'A temporary one', cwd: '/w', createdAt: 1, lastActiveAt: t0 - MIN, status: 'idle', kind: 'user' },
    { id: CC, title: 'Claude, recent', cwd: '/w', createdAt: 1, lastActiveAt: t0 - MIN, status: 'idle' },
    { id: CC_PLANNED, title: 'Claude, with a plan', cwd: '/w', createdAt: 1, lastActiveAt: t0 - 60 * MIN, status: 'idle' },
  ];
  const engines = Object.fromEntries(rows.map((r) => [r.id, r.id === CC || r.id === CC_PLANNED ? 'claude' : 'codex']));
  const listedRows = rows.slice();
  const engine = {
    deleteTemporary: async (id) => ({ sessionId: id, outcome: 'done', reason: '', children: [] }),
    describeDeletion: async (ids) => ids.map((sessionId) => ({ sessionId, what: '' })),
  };
  const module_ = {
    create: () => ({
      listSessions: async () => listedRows,
      onDidChangeSessions: () => ({ dispose() {} }),
      engineOf: (id) => engines[id] || '',
      engine: (id) => (id === 'codex' ? engine : null),
      renameSession: async () => {},
      deleteSession: async () => {},
    }),
  };
  const backend = createBackend({ load: () => module_ });
  const registered = [];
  const core = { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } };
  const vscode = {
    Uri: { file: (fsPath) => ({ fsPath }) },
    extensions: { getExtension: () => undefined },
    workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  const snaps = new Map([[HERE, { sessionId: HERE, title: 'Open here', cwd: '/w', activity: 'stopped', lastActiveAt: t0 - 60 * MIN }]]);
  const manager = {
    has: (id) => snaps.has(id),
    snapshot: (id) => (snaps.has(id) ? { ...snaps.get(id) } : null),
    get: () => null,
    list: () => [...snaps.values()].map((s) => ({ ...s })),
    panelOf: () => null,
    send: () => {},
    onDidChange: () => ({ dispose() {} }),
  };
  const home = tmp('codex-listed-home');
  const planOf = (dir, id) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${id}.json`), '{"nodes":[]}'); };
  planOf(path.join(home, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower'), PLANNED);
  planOf(path.join(home, '.claude', 'plugins', 'data', 'agent-work-plan-agent-tower'), CC_PLANNED);
  const logged = [];
  const temporary = { supported: () => true, registered: (id) => id === TEMP, answered() {} };
  registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
    folders: () => ['/w'], log: (l) => logged.push(l), env: {}, home, temporary: () => temporary,
    /* The conversation host runs RECENT with no page here, and its last turn a message from another conversation started. */
    hosted: async (e) => (e === 'codex' ? [{ id: RECENT, state: 'stopped', lastReplyAt: t0 - MIN, lastTurnByUser: false }] : []) });
  const codex = registered.find((s) => s.id === 'codex');
  const claude = registered.find((s) => s.id === 'claude-code');
  let changes = 0;
  codex.onDidChangeConversations(() => { changes += 1; });

  /* ── the Conversations view ── */
  await codex.listSessions({ folders: ['/w'] });
  await claude.listSessions({ folders: ['/w'] });
  eq(changes > 0, true, 'reading the list tells the Conversations view that the Codex conversations it lists changed');
  const before = changes;
  await codex.listSessions({ folders: ['/w'] });
  eq(changes, before, 'and reading the same list again tells it nothing');
  const listed = await codex.listConversations();
  const by = new Map(listed.map((c) => [c.sessionId, c]));
  const shape = (id) => { const c = by.get(id); return c ? [c.running, c.activity] : null; };
  eq([shape(HERE), shape(RECENT), shape(ELSEWHERE), shape(ASKING), shape(LEFT)],
    [[true, 'stopped'], [true, 'stopped'], [true, 'working'], [true, 'waiting'], [true, 'background']],
    'besides the ones open here, a Codex conversation active in the last fifteen minutes, one another process runs or that waits there, and one that left something running are listed as running');
  eq([by.get(ASKING) && by.get(ASKING).waitingFor, by.get(ASKING) && by.get(ASKING).state, by.get(ELSEWHERE) && by.get(ELSEWHERE).state],
    [{ kind: 'permission', tool: 'Bash' }, 'prompt', 'working'], 'with what it waits for, the tool an approval is for, and the state that goes with it');
  eq([shape(PLANNED), by.has(OLD), by.has(CHILD)], [[false, 'stopped'], false, false],
    'an older one is listed stopped only while it keeps a plan file, and a sub-agent is not listed');
  eq(by.get(RECENT) && [by.get(RECENT).title, by.get(RECENT).cwd], ['Ran in a terminal', '/w'], 'a listed one carries its title and folder');
  eq([by.get(RECENT) && by.get(RECENT).lastTurnByUser, by.get(RECENT) && by.get(RECENT).lastReplyAt, by.get(ELSEWHERE) && by.get(ELSEWHERE).lastTurnByUser],
    [false, t0 - MIN, undefined], "one the conversation host runs carries its last reply and that its last turn was not the user's, so that its reply is not announced as the user's");
  const cc = new Map((await claude.listConversations()).map((c) => [c.sessionId, c]));
  eq([cc.has(CC), cc.get(CC_PLANNED) && cc.get(CC_PLANNED).running], [false, false], "Claude Code's are listed as before: a stopped one only with a plan file");

  /* ── the conversations the host lists to message ── */
  {
    let now = t0;
    const inner = {
      records: new Map(), log: () => {}, now: () => now, stateOf: () => 'stopped', recordOut: (r) => r,
      backend: () => ({ listSessions: async () => listedRows.map((r) => ({ ...r, engine: engines[r.id] })), isChild: (id) => id === CHILD, engineOf: (id) => engines[id] || '' }),
    };
    const { api } = createModuleApi(inner);
    await api.relist();
    const table = new Map(api.sessions().map((r) => [r.sessionId, r]));
    const of = (id) => { const r = table.get(id); return r ? [r.open, r.running, r.activity] : null; };
    eq([of(RECENT), of(ELSEWHERE), of(ASKING), of(LEFT), of(OLD), of(CC)],
      [[false, true, 'stopped'], [false, true, 'working'], [false, true, 'waiting'], [false, true, 'background'], [false, false, 'stopped'], [false, false, 'stopped']],
      'in the host, a Codex conversation not open there is running by the same rule, so the list to message names it as not seen open; an older one and a Claude Code one stay stopped');
    eq(table.get(ASKING) && table.get(ASKING).waitingFor, { kind: 'permission', tool: 'Bash' }, 'and says what one waits for, with its tool');
    now = t0 + 20 * MIN;
    eq(api.sessions().find((r) => r.sessionId === RECENT).running, false, 'fifteen minutes after its last activity it is stopped again');
  }

  /* ── what a delete writes ── */
  logged.length = 0;
  eq((await codex.runSessionAction('delete', [OLD], {})).results[0].outcome, 'done', 'a Codex conversation is deleted');
  eq((await codex.runSessionAction('delete', [TEMP], { temporary: true })).results[0].outcome, 'done', 'and a temporary one');
  eq((await claude.runSessionAction('delete', [CC], {})).results[0].outcome, 'done', 'and a Claude Code one');
  eq(logged.filter((l) => /from the session list$/.test(l)),
    [`Deleted "Long ago" (${OLD}) from the session list`, `Deleted "A temporary one" (${TEMP}) from the session list`],
    'the Codex source writes a line for each conversation it deleted, naming its title and id, as Codex\'s own list does; the Claude Code source writes none');
};
