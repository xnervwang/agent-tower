// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Codex source of the chat pages (chat/src/host/engine-source.js) makes of the fields the Codex engine puts on
 * its listed rows, through the backend's normalisation (chat/src/host/backend.js normInfo): a goal as a badge with
 * Pause, Resume and Clear Goal, and the rows on the screen passed to the engine for their goals, the places it is open
 * elsewhere, sub-agents and background runs, other worktrees, the agent's own unread mark; and what the source hands the engine back: read marks, the import of Codex's own list, what
 * a deletion removes, with the plan files it then deletes, and the goal commands of the command palette. Against stand-ins for VS Code, Agent Tower, the
 * engine module and the session manager.
 */
const fs = require('fs');
const path = require('path');

const ACTIVE = '01a20000-0000-7000-8000-0000000d0001';
const PAUSED = '01a20000-0000-7000-8000-0000000d0002';
const DONE = '01a20000-0000-7000-8000-0000000d0003';
const HELD = '01a20000-0000-7000-8000-0000000d0004';
const CHILD = '01a20000-0000-7000-8000-0000000d0005';
const EXEC = '01a20000-0000-7000-8000-0000000d0006';
const TREE = '01a20000-0000-7000-8000-0000000d0007';
const FRESH = '01a20000-0000-7000-8000-0000000d0008';
const OUTSIDE = '01a20000-0000-7000-8000-0000000d0009';
const CC = 'c1a0d000-1111-4222-8333-444455550001';

module.exports = async ({ eq, ok, bad, root, tmp }) => {
  const { registerAll, changeGoal } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { createBackend, normInfo } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
  const { EngineError } = require(path.join(root, 'src', 'engines', 'contract.js'));

  const goal = (status, extra = {}) => ({ status, objective: 'Ship the parser', tokensUsed: 1200, tokenBudget: 50000, timeUsedSeconds: 30,
    createdAt: 1, updatedAt: 2, actions: status === 'active' ? ['pause', 'clear'] : status === 'complete' ? ['clear'] : ['resume', 'clear'], ...extra });
  const place = { kind: 'terminal', label: 'terminal pts/9 in ~/proj', detail: ['process 4242', 'folder /w/app', 'command codex', 'in tmux'], running: false };
  /* Rows as the Codex engine lists them (src/engines/codex/session-list.js, goals.js, elsewhere.js). */
  const rows = [
    { id: ACTIVE, title: 'Parser', cwd: '/w/app', createdAt: 1, lastActiveAt: 900, status: 'idle', kind: 'user', branch: 'feature/parser', goal: goal('active') },
    { id: PAUSED, title: 'Docs', cwd: '/w', createdAt: 1, lastActiveAt: 800, status: 'idle', kind: 'user', goal: goal('paused', { tokenBudget: null, tokensUsed: 300 }) },
    { id: DONE, title: 'Done', cwd: '/w', createdAt: 1, lastActiveAt: 700, status: 'idle', kind: 'user', goal: goal('complete') },
    { id: HELD, title: 'In a terminal', cwd: '/w', createdAt: 1, lastActiveAt: 600, status: 'idle', kind: 'user', elsewhere: [place], unseen: true, lastReplyAt: 650, lastUserAt: 640 },
    { id: CHILD, title: 'Hubble', cwd: '/w', createdAt: 1, lastActiveAt: 500, status: 'idle', kind: 'subagent', parentId: ACTIVE },
    { id: EXEC, title: 'codex exec', cwd: '/w', createdAt: 1, lastActiveAt: 400, status: 'idle', kind: 'background', parentId: ACTIVE },
    { id: TREE, title: 'Other tree', cwd: '/elsewhere/app-fix', createdAt: 1, lastActiveAt: 300, status: 'idle', kind: 'user', worktree: 'app-fix' },
    { id: OUTSIDE, title: 'Not here', cwd: '/other', createdAt: 1, lastActiveAt: 200, status: 'idle', kind: 'user' },
    { id: CC, title: 'Claude', cwd: '/w', createdAt: 1, lastActiveAt: 100, status: 'idle' },
  ];
  const engines = Object.fromEntries(rows.map((r) => [r.id, r.id === CC ? 'claude' : 'codex']));
  engines[FRESH] = 'codex';

  /* ── the backend keeps the fields ── */
  {
    const n = normInfo({ ...rows[3], kind: 'subagent', parentId: ACTIVE, branch: 'main', worktree: 'app-fix', goal: goal('active') });
    eq([n.kind, n.parentId, n.branch, n.worktree, n.unseen, n.elsewhere, n.goal && n.goal.status],
      ['subagent', ACTIVE, 'main', 'app-fix', true, [place], 'active'], 'the backend keeps the kind, parent, branch, worktree, unread mark, places elsewhere and goal of a row');
    const plain = normInfo({ id: ACTIVE, kind: 'odd', goal: 'active', elsewhere: 'terminal', unseen: 'yes' });
    eq(['kind', 'goal', 'elsewhere', 'unseen', 'parentId'].filter((k) => k in plain), [], 'and drops them when they are not of their shapes');
  }

  /* An engine module with the Codex engine's methods this source calls. */
  const asked = [];
  const sessionsFired = [];
  let pauseError = null;
  const goals = new Map([[ACTIVE, goal('active')], [PAUSED, goal('paused')]]);
  const engine = {
    goalOf: async (id) => goals.get(id) || null,
    goalsOnScreen: async (ids, from) => { asked.push(['goalsOnScreen', ids, from]); return ids.length; },
    pauseGoal: async (id) => { asked.push(['pauseGoal', id]); if (pauseError) throw pauseError; return goal('paused'); },
    resumeGoal: async (id) => { asked.push(['resumeGoal', id]); return goal('active'); },
    clearGoal: async (id) => { asked.push(['clearGoal', id]); return goals.has(id); },
    markSeen: async (ids, seen) => { asked.push(['markSeen', ids, seen]); return ids.map((sessionId) => ({ sessionId, outcome: 'done', reason: '' })); },
    importSessions: async (args) => { asked.push(['importSessions', args]); return { archived: [{ sessionId: DONE, at: 0 }], groups: [], pinned: [], colors: {} }; },
    describeDeletion: async (ids, opts) => { asked.push(['describeDeletion', ids, opts]); return ids.map((sessionId) => ({ sessionId, what: 'Codex\'s record of it (1.5 KB)' })); },
  };
  let deleteError = null;
  let deleteResult;
  const module_ = {
    create: () => ({
      listSessions: async () => rows,
      onDidChangeSessions: (fn) => { sessionsFired.push(fn); return { dispose() {} }; },
      engineOf: (id) => engines[id] || '',
      engine: (id) => (id === 'codex' ? engine : null),
      renameSession: async () => {},
      deleteSession: async (id, o) => { asked.push(o ? ['deleteSession', id, o] : ['deleteSession', id]); if (deleteError) throw deleteError; return deleteResult; },
    }),
  };
  const backend = createBackend({ load: () => module_ });

  const registered = [];
  const core = {
    registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose: () => registered.splice(registered.indexOf(s), 1) } }; },
  };
  const vscode = {
    Uri: { file: (fsPath) => ({ fsPath }) },
    extensions: { getExtension: () => undefined },
    workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } },
  };
  /* Conversations open in this window, with the Codex conversation's goal() of the engine. */
  const snaps = new Map();
  const convGoals = new Map();
  const manager = {
    has: (id) => snaps.has(id),
    snapshot: (id) => (snaps.has(id) ? { ...snaps.get(id) } : null),
    get: (id) => (snaps.has(id) ? { conversation: { goal: () => convGoals.get(id) || null } } : null),
    list: () => [...snaps.values()].map((s) => ({ ...s })),
    panelOf: () => null,
    send: () => {},
    onDidChange: () => ({ dispose() {} }),
  };
  const home = tmp('codex-rows-home');
  /* Codex's plan folder, Agent Tower's plugin's. */
  const planDir = path.join(home, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower');
  const all = registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
    folders: () => ['/w'], log: () => {}, env: {}, home });
  const codex = registered.find((s) => s.id === 'codex');
  const claude = registered.find((s) => s.id === 'claude-code');

  eq(await codex.importSessions({ folders: ['/w'] }), null, 'before the engine runs, the import of Codex\'s own list answers null, so that the core asks again');

  /* ── goals: a badge and the row's menu ── */
  const listed = (await codex.listSessions({ folders: ['/w'] })).sessions;
  const row = (id) => listed.find((s) => s.sessionId === id) || {};
  eq([row(ACTIVE).badges, row(ACTIVE).actions], [[{ text: 'goal', tooltip: 'Goal (goal, 1,200 of 50,000 tokens): Ship the parser', dim: false }], ['goal.pause', 'goal.clear']],
    'an active goal is a badge saying goal, its hover what it has used of its budget and its objective, and the row offers Pause and Clear Goal');
  eq([row(PAUSED).badges, row(PAUSED).actions], [[{ text: 'goal paused', tooltip: 'Goal (goal paused, 300 tokens, no budget): Ship the parser', dim: true }], ['goal.resume', 'goal.clear']],
    'a paused goal without a budget is a dimmed badge, and the row offers Resume and Clear Goal');
  eq(['badges' in row(DONE), 'actions' in row(DONE), 'badges' in row(HELD)], [false, false, false], 'a goal that is done shows nothing and offers nothing, as a row without a goal');
  const words = ['blocked', 'usageLimited', 'budgetLimited'].map((status) => {
    const s = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js')).toSession(normInfo({ id: ACTIVE, goal: goal(status) }), null);
    return [s.badges[0].text, s.badges[0].dim, s.actions];
  });
  eq(words, [['goal blocked', true, ['goal.resume', 'goal.clear']], ['goal: usage limit', true, ['goal.resume', 'goal.clear']], ['goal: budget spent', true, ['goal.resume', 'goal.clear']]],
    'Codex stopping a goal shows why in the badge, dimmed, and the row offers Resume Goal');
  eq([codex.sessionActions.own, claude.sessionActions.own], [[{ id: 'goal.pause', title: 'Pause Goal' }, { id: 'goal.resume', title: 'Resume Goal' }, { id: 'goal.clear', title: 'Clear Goal' }], []],
    'the Codex source has Pause, Resume and Clear Goal as its own row actions, the Claude Code source none');
  {
    const from = asked.length;
    codex.sessionsInView([ACTIVE, CC, PAUSED, ACTIVE, 5]);
    await new Promise((r) => setImmediate(r));
    eq([asked.slice(from), typeof claude.sessionsInView], [[['goalsOnScreen', [ACTIVE, PAUSED], String(process.pid)]], 'undefined'],
      'the Codex engine is asked to read the goals of the session list\'s rows on screen: this source\'s own, each once, named by this window\'s extension host; the Claude Code source is told none');
    const again = asked.length;
    await codex.listSessions({ folders: ['/w'] });
    await new Promise((r) => setImmediate(r));
    eq(asked.slice(again).filter((a) => a[0] === 'goalsOnScreen'), [['goalsOnScreen', [ACTIVE, PAUSED], String(process.pid)]],
      'and are sent again after each listing, in case the engine has restarted since');
    codex.sessionsInView([]);
    await new Promise((r) => setImmediate(r));
    const none = asked.length;
    await codex.listSessions({ folders: ['/w'] });
    await new Promise((r) => setImmediate(r));
    eq(asked.slice(none - 1).filter((a) => a[0] === 'goalsOnScreen'), [['goalsOnScreen', [], String(process.pid)]],
      'once none are on the screen the engine is told so, and later listings send it nothing more');
  }

  /* ── what a row says still runs ── */
  {
    const { toSession: rowOf } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const long = 'A background command is still running: ' + 'x'.repeat(300);
    const lines = ['A sub-agent is still running: Mill', long, '', 7, 'A command it detached is still running: sleep 600', 'a', 'b', 'c', 'd'];
    const left = rowOf(normInfo({ id: HELD, hover: lines, leftRunning: { detached: 1, codexExec: 0 } }), null);
    eq([left.hover.length, left.hover[0], left.hover[1].length, left.hover[2], left.leftRunning, left.activity, left.running],
      [6, 'A sub-agent is still running: Mill', 200, 'A command it detached is still running: sleep 600', { detached: 1, codexExec: 0, workers: 0, sessions: 0 }, 'background', undefined],
      'the engine\'s hover lines reach the row, at most 6 of 200 characters, and one not open here that left a command running is drawn with the green ring');
    const none = rowOf(normInfo({ id: HELD, leftRunning: { detached: 0, codexExec: 0 } }), null);
    eq(['hover' in none, 'leftRunning' in none, none.activity, none.running], [false, false, 'stopped', false], 'a row that left nothing running is stopped, as before');
    const exec = rowOf(normInfo({ id: HELD, leftRunning: { codexExec: 2 } }), null);
    eq([exec.activity, exec.leftRunning], ['background', { detached: 0, codexExec: 2, workers: 0, sessions: 0 }], 'so is one whose codex exec still runs');
    const claudeLeft = rowOf(normInfo({ id: HELD, leftRunning: { detached: 0, workers: 1, sessions: 0 } }), null);
    const claudeBg = rowOf(normInfo({ id: HELD, leftRunning: { sessions: 2 } }), null);
    eq([claudeLeft.activity, claudeLeft.leftRunning, claudeBg.activity, claudeBg.leftRunning],
      ['background', { detached: 0, codexExec: 0, workers: 1, sessions: 0 }, 'background', { detached: 0, codexExec: 0, workers: 0, sessions: 2 }],
      'a Claude Code row whose claude -p worker or claude --bg session still runs keeps those counts and is drawn with the green ring');
  }

  /* ── elsewhere, sub-agents, background runs, worktrees, unread ── */
  eq([row(HELD).elsewhere, row(HELD).unseen, row(HELD).lastReplyAt, row(HELD).lastUserAt], [[place], true, 650, 640],
    'a conversation open in a terminal says where, and Codex\'s own unread mark and reply time come with it');
  eq([row(CHILD).kind, row(CHILD).parentId, row(CHILD).title, row(EXEC).kind, row(EXEC).parentId, row(ACTIVE).kind, row(ACTIVE).branch],
    ['subagent', ACTIVE, 'Hubble', 'background', ACTIVE, 'user', 'feature/parser'],
    'a sub-agent is listed by its nickname under the conversation that started it, a codex exec as a background run, each with its branch when known');
  eq([row(TREE).worktree, listed.some((s) => s.sessionId === OUTSIDE), listed.some((s) => s.sessionId === CC)], ['app-fix', false, false],
    'a conversation in another worktree of the folder\'s repository is listed with that worktree\'s name; one in an unrelated folder or of another agent is not');

  /* ── open here: this window's state, and the conversation's own goal ── */
  snaps.set(HELD, { sessionId: HELD, title: 'In a terminal', cwd: '/w', activity: 'stopped', lastActiveAt: 600, running: true });
  snaps.set(FRESH, { sessionId: FRESH, title: 'New conversation', named: false, cwd: '/w', activity: 'stopped', lastActiveAt: 950, running: true });
  convGoals.set(FRESH, goal('active', { objective: 'Write the tests' }));
  snaps.set(PAUSED, { sessionId: PAUSED, title: 'Docs', cwd: '/w', activity: 'working', lastActiveAt: 800, running: true });
  convGoals.set(PAUSED, goal('active'));
  const again = (await codex.listSessions({ folders: ['/w'] })).sessions;
  const now = (id) => again.find((s) => s.sessionId === id) || {};
  eq('elsewhere' in now(HELD), false, 'once it is open in this window, the row no longer names a place elsewhere');
  eq([now(FRESH).badges && now(FRESH).badges[0].tooltip, now(FRESH).actions], ['Goal (goal, 1,200 of 50,000 tokens): Write the tests', ['goal.pause', 'goal.clear']],
    'a new conversation the engine has not listed yet shows the goal its conversation knows');
  eq([now(PAUSED).badges[0].text, now(PAUSED).actions], ['goal', ['goal.pause', 'goal.clear']], 'and a listed one open here the goal its conversation knows now, before the list reads it again');
  const entry = (await codex.listConversations()).find((c) => c.sessionId === FRESH) || {};
  eq([now(FRESH).title, entry.title], ['', '(untitled)'],
    "a Codex conversation with no name yet has no title in its row, and shows as (untitled) in the list and in the Conversations view");
  snaps.clear();
  convGoals.clear();

  /* ── the goal actions of a row ── */
  asked.length = 0;
  eq((await codex.runSessionAction('goal.pause', [ACTIVE], {})).results, [{ sessionId: ACTIVE, outcome: 'done', reason: '' }], 'Pause Goal on a row pauses its goal');
  eq((await codex.runSessionAction('goal.resume', [PAUSED], {})).results[0].outcome, 'done', 'Resume Goal resumes one');
  eq((await codex.runSessionAction('goal.clear', [ACTIVE], {})).results[0].outcome, 'done', 'Clear Goal clears one');
  eq(asked, [['pauseGoal', ACTIVE], ['resumeGoal', PAUSED], ['clearGoal', ACTIVE]], 'each through the Codex engine\'s own method');
  pauseError = Object.assign(new EngineError('elsewhere', 'Not paused: it is open in the terminal interface on pts/9 in ~/proj. Change its goal there.'), { engine: 'codex' });
  eq((await codex.runSessionAction('goal.pause', [ACTIVE], {})).results[0],
    { sessionId: ACTIVE, outcome: 'refused', reason: 'Not paused: it is open in the terminal interface on pts/9 in ~/proj. Change its goal there.' },
    'one open in another process is refused with the engine\'s words for the user');
  pauseError = new EngineError('unsupported', 'This Codex has no conversation goals; a newer Codex has them');
  eq((await codex.runSessionAction('goal.pause', [ACTIVE], {})).results[0], { sessionId: ACTIVE, outcome: 'refused', reason: 'This Codex has no conversation goals; a newer Codex has them' },
    'and so is any goal action with a Codex that has no goals');
  pauseError = new Error('the app-server stopped');
  eq((await codex.runSessionAction('goal.pause', [ACTIVE], {})).results[0], { sessionId: ACTIVE, outcome: 'failed', reason: 'the app-server stopped' }, 'another error is a failure, with its message');
  pauseError = null;
  asked.length = 0;
  eq([(await codex.runSessionAction('goal.pause', [DONE], {})).results[0], (await codex.runSessionAction('goal.resume', [ACTIVE], {})).results[0], asked],
    [{ sessionId: DONE, outcome: 'refused', reason: 'Not paused: this conversation has no goal.' }, { sessionId: ACTIVE, outcome: 'refused', reason: 'Not resumed: its goal is in progress.' }, []],
    'a conversation without a goal, or whose goal is not in a state the action changes, is refused without asking Codex');
  eq((await claude.runSessionAction('goal.pause', [CC], {})).results[0].outcome, 'refused', 'the Claude Code source has no goal actions');

  /* ── the goal commands of the command palette ── */
  if (typeof changeGoal !== 'function') bad('changeGoal is not exported');
  else {
    asked.length = 0;
    eq([await changeGoal(backend, ACTIVE, 'pause'), await changeGoal(backend, PAUSED, 'resume'), await changeGoal(backend, ACTIVE, 'clear'), asked],
      [{ outcome: 'done', reason: '' }, { outcome: 'done', reason: '' }, { outcome: 'done', reason: '' }, [['pauseGoal', ACTIVE], ['resumeGoal', PAUSED], ['clearGoal', ACTIVE]]],
      'the commands pause, resume and clear the goal of the conversation they are given');
    eq([await changeGoal(backend, '', 'pause'), await changeGoal(backend, CC, 'clear'), await changeGoal(backend, ACTIVE, 'stop')],
      [{ outcome: 'refused', reason: 'There is no Codex conversation in front to change the goal of.' }, { outcome: 'refused', reason: 'Only Codex conversations have goals.' },
        { outcome: 'refused', reason: 'stop is not a goal action' }],
      'with no conversation, another agent\'s or an unknown action, they say so and change nothing');
    eq(await changeGoal(createBackend({ load: () => module_ }), ACTIVE, 'pause'), { outcome: 'refused', reason: 'Codex has not started in this window yet.' },
      'before the Codex engine runs in this window they say so');
  }

  /* ── what the source hands the engine back ── */
  eq([codex.features.includes('sessionSeen'), codex.features.includes('sessionImport'), claude.features.includes('sessionSeen')], [true, true, false],
    'the Codex source writes read marks back and imports Codex\'s own list; the Claude Code source does neither');
  asked.length = 0;
  codex.noteSeen([HELD, CC], true);
  codex.noteSeen([PAUSED], false);
  const imported = await codex.importSessions({ folders: ['/w'] });
  await new Promise((r) => setImmediate(r));
  eq([asked.filter((a) => a[0] === 'markSeen'), imported.archived], [[['markSeen', [HELD], true], ['markSeen', [PAUSED], false]], [{ sessionId: DONE, at: 0 }]],
    'read and unread marks go to Codex for its own conversations only, and the import is Codex\'s own');
  {
    /* With the window's seenInList, both sources pass the list's read and unread marks of their own conversations on to
       the tabs open here, and Codex's still to Codex. */
    const told = [];
    const regs = [];
    registerAll({ vscode, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
      seenInList: (ids, seen) => told.push([ids, seen]), open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
      folders: () => ['/w'], log: () => {}, env: {}, home });
    const cx = regs.find((s) => s.id === 'codex');
    const cc = regs.find((s) => s.id === 'claude-code');
    asked.length = 0;
    cx.noteSeen([HELD, CC], true);
    cc.noteSeen([CC, HELD], false);
    await new Promise((r) => setImmediate(r));
    eq([cc.features.includes('sessionSeen'), told, asked.filter((a) => a[0] === 'markSeen')], [true, [[[HELD], true], [[CC], false]], [['markSeen', [HELD], true]]],
      "the list's read marks reach this window's tabs of each source's own conversations, and Codex's own record as well");
  }
  const said = typeof codex.describeDeletion === 'function' ? await codex.describeDeletion([HELD, CC]) : null;
  eq([said, asked.filter((a) => a[0] === 'describeDeletion')], [[{ sessionId: HELD, what: 'Codex\'s record of it (1.5 KB)' }], [['describeDeletion', [HELD], { planDir }]]],
    'the delete confirmation says what Codex removes, asked with the plan folder the source reads, so that it lists the plan and wake-up there');

  /* ── deleting one another process holds ── */
  fs.mkdirSync(planDir, { recursive: true });
  /* The plan, the wake-up, and the files the window and the plugin keep beside them. */
  const sides = ['.json', '.wakeup', '.woke', '.model.json', '.title.json', '.reply.json', '.tz', '.skills', '.images-told', '.skill-search-told'];
  for (const id of [PAUSED, DONE, ACTIVE]) for (const s of sides) fs.writeFileSync(path.join(planDir, `${id}${s}`), '{}');
  deleteError = Object.assign(new EngineError('elsewhere', 'Not deleted: it is still held by Agent Tower in another window, which lets go within about a minute. Try again then.'),
    { engine: 'codex', retryable: true });
  eq((await codex.runSessionAction('delete', [PAUSED], {})).results[0],
    { sessionId: PAUSED, outcome: 'refused', reason: 'Not deleted: it is still held by Agent Tower in another window, which lets go within about a minute. Try again then.' },
    'a delete the engine refuses because another process holds the conversation is refused, not failed');
  eq(sides.filter((s) => !fs.existsSync(path.join(planDir, `${PAUSED}${s}`))), [], 'and its plan and wake-up stay');
  deleteError = null;

  /* ── deleting one removes its plan and wake-up ── */
  asked.length = 0;
  /* Codex deletes its sub-agent with it, and says so (its engine's deleteSession). */
  for (const s of sides) fs.writeFileSync(path.join(planDir, `${CHILD}${s}`), '{}');
  deleteResult = { children: [CHILD] };
  eq([(await codex.runSessionAction('delete', [DONE], {})).results[0], asked.filter((a) => a[0] === 'deleteSession')],
    [{ sessionId: DONE, outcome: 'done', reason: '', children: [CHILD] }, [['deleteSession', DONE]]], 'a delete goes to Codex, and names the sub-agents deleted with it');
  deleteResult = undefined;
  eq([sides.filter((s) => fs.existsSync(path.join(planDir, `${DONE}${s}`))), sides.filter((s) => fs.existsSync(path.join(planDir, `${CHILD}${s}`))),
    sides.filter((s) => !fs.existsSync(path.join(planDir, `${ACTIVE}${s}`)))], [[], [], []],
    'once Codex has deleted it, its plan, wake-up and the files beside them are deleted from the plan folder, its sub-agent\'s too, and another conversation\'s are left');
  eq((await claude.runSessionAction('delete', [CC], {})).results[0].outcome, 'done', 'a Claude Code conversation is deleted as before');
  asked.length = 0;
  await claude.runSessionAction('delete', [CC], { keepScratch: true });
  eq(asked.filter((a) => a[0] === 'deleteSession'), [['deleteSession', CC, { keepScratch: true }]],
    'keepScratch from Agent Tower goes on to the engine\'s deleteSession, which leaves the scratch folders to it');

  /* ── the engine's change notices ── */
  let fired = 0;
  const d = codex.onDidChangeSessions(() => fired++);
  for (const fn of sessionsFired) fn({ sessionId: HELD, released: true });
  eq(fired, 1, 'a conversation let go of elsewhere has the list read again, so that its row is no longer drawn as open there');
  d.dispose();

  /* ── the row above the list while Codex's program is not found ── */
  {
    let program = '';
    const plain = [{ name: 'Codex', program: '', args: [], env: {} }];
    let channels = plain;
    let engines = [{ id: 'codex', label: 'Codex', channels: () => channels, program: async () => program }, { id: 'claude', label: 'Claude Code', channels: () => [], program: async () => '' }];
    let used = false;
    const usedFns = new Set();
    const lists = [];
    const stub = { listSessions: async () => { lists.push(1); return []; }, onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '', engine: () => null,
      engines: () => engines };
    const regs = [];
    const found = [];
    const two = registerAll({ vscode, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend: stub, manager,
      open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {},
      programFound: (engine, ok) => found.push([engine, ok]),
      home: tmp('codex-notice-home'), missingNoted: (engine) => engine !== 'codex' || used,
      onDidChangeMissingNoted: (fn) => { usedFns.add(fn); return { dispose: () => usedFns.delete(fn) }; } });
    const cx = regs.find((s) => s.id === 'codex');
    const cc = regs.find((s) => s.id === 'claude-code');
    eq([cx.features.includes('sessionsNotice'), cc.features.includes('sessionsNotice'), typeof cc.sessionsNotice], [true, false, 'undefined'],
      'the Codex source has a row above the list for its program; the Claude Code source none');
    let told = 0;
    cx.onDidChangeSessionsNotice(() => told++);
    eq([cx.sessionsNotice(), lists.length], [null, 0], 'nothing is looked for before the list is read');
    await cx.listSessions({ folders: ['/w'] });
    eq([cx.sessionsNotice(), told], [null, 0], 'while no Codex conversation has been started or opened here, a missing Codex is not said');
    used = true;
    for (const fn of [...usedFns]) fn();
    await new Promise((r) => setImmediate(r));
    const want = {
      text: 'Codex was not found. Install OpenAI\'s Codex extension, or codex with npm install -g @openai/codex, or set the program to start in agentTower.chat.codex.channels.',
      actions: [{ label: 'Show Codex Extension', command: 'extension.open', arguments: ['openai.chatgpt'] },
        { label: 'Open Settings', command: 'workbench.action.openSettings', arguments: ['agentTower.chat.codex.channels'] }],
    };
    eq([cx.sessionsNotice(), told], [want, 1],
      'once one has been, the list says Codex was not found and how to install it, with buttons for Codex\'s extension and the channels setting');
    channels = [{ name: 'Work', program: '/opt/codex/bin/codex', args: [], env: {} }];
    await cx.listSessions({ folders: ['/w'] });
    eq([cx.sessionsNotice(), told], [null, 2], 'a channel that names a program has no such row');
    channels = plain;
    await cx.listSessions({ folders: ['/w'] });
    eq([cx.sessionsNotice() && cx.sessionsNotice().text, told], [want.text, 3], 'it comes back with the next list');
    program = '/usr/local/bin/codex';
    await cx.listSessions({ folders: ['/w'] });
    eq([cx.sessionsNotice(), told], [null, 4], 'and goes once Codex is found on PATH or in Codex\'s extension');
    /* The engines of a conversation host that does not answer (src/agent-host/remote.js): program() gives '' and
       askProgram() says no host answered. */
    const found2 = found.length;
    const asking = engines;
    const away = () => Promise.reject(Object.assign(new Error('the conversation host went away'), { code: 'disconnected' }));
    engines = [{ ...asking[0], program: async () => '', askProgram: away }, asking[1]];
    await cx.listSessions({ folders: ['/w'] });
    eq([cx.sessionsNotice(), told, found.length], [null, 4, found2],
      'while no conversation host answers, Codex found before is not said to be missing, and the window is told nothing of it');
    engines = asking;
    program = '';
    engines = [];
    await cx.listSessions({ folders: ['/w'] });
    eq([cx.sessionsNotice(), told], [null, 4], 'without the Codex engine nothing is known of its program, and nothing is said');
    eq([found.length > 0, found.every(([e]) => e === 'codex'), found.slice(-2).map(([, ok]) => ok)], [true, true, [false, true]],
      'each look for the program tells the window whether Codex was found (its title bar button), and nothing when the engine is not there to ask');
    two.dispose();
  }

  /* ── temporary conversations ── */
  {
    const TEMP = '01a20000-0000-7000-8000-0000000d0101', CHILD = '01a20000-0000-7000-8000-0000000d0102', PLAIN = '01a20000-0000-7000-8000-0000000d0103';
    const tempHome = tmp('codex-temp-home');
    const tempPlans = path.join(tempHome, '.codex', 'plugins', 'data', 'agent-work-plan-agent-tower');
    fs.mkdirSync(tempPlans, { recursive: true });
    for (const id of [TEMP, CHILD, PLAIN]) for (const x of ['.json', '.reply.json', '.tz']) fs.writeFileSync(path.join(tempPlans, `${id}${x}`), '{}');
    let supported = true;
    const answered = [], created = [], deleted = [], forgot = [];
    const records = { supported: () => supported, registered: (id) => id === TEMP, answered: (id) => answered.push(id) };
    const stub = { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'codex', engines: () => [],
      engine: () => ({ deleteTemporary: async (id, o) => { deleted.push(o ? [id, o] : id); return { sessionId: id, outcome: 'done', reason: '', children: [CHILD] }; } }) };
    const regs = [];
    registerAll({ vscode, core: { registerSource: (x) => { regs.push(x); return { accepted: true, registration: { dispose() {} } }; } }, backend: stub, manager,
      temporary: (engine) => (engine === 'codex' ? records : null), forget: (id) => forgot.push(id),
      open: async () => true, create: async (engine, where, opts) => { created.push([engine, where, opts || null]); return 'new-temp-id'; }, isChatTab: () => false, sessionOfUri: () => '',
      folders: () => ['/w'], log: () => {}, env: {}, home: tempHome });
    const cx = regs.find((x) => x.id === 'codex'), cc = regs.find((x) => x.id === 'claude-code');
    eq([cx.features.includes('temporary'), cc.features.includes('temporary')], [true, false],
      'the Codex source starts temporary conversations while this window keeps them; the Claude Code source, for which it keeps none here, does not');
    const made = (await cx.runSessionAction('create', [], { where: 'tab', temporary: true })).results[0];
    eq([made, created, answered], [{ sessionId: 'new-temp-id', outcome: 'done', reason: '' }, [['codex', 'tab', { temporary: true }]], ['new-temp-id']],
      'a temporary one starts as such and is registered once its id is known');
    const refusedPlain = (await cx.runSessionAction('delete', [PLAIN], { temporary: true })).results[0];
    const gone = (await cx.runSessionAction('delete', [TEMP], { temporary: true })).results[0];
    const left = (id) => ['.json', '.reply.json', '.tz'].filter((x) => fs.existsSync(path.join(tempPlans, `${id}${x}`)));
    eq([refusedPlain.outcome, gone, deleted, left(TEMP), left(CHILD), left(PLAIN), forgot], ['refused', { sessionId: TEMP, outcome: 'done', reason: '', children: [CHILD] }, [TEMP], [], [], ['.json', '.reply.json', '.tz'], [TEMP]],
      'deleting a temporary one is refused for one that is not, and otherwise left to Codex, then its plans and its subagents\' go, the answer names them, and this window forgets it');
    deleted.length = 0;
    await cx.runSessionAction('delete', [TEMP], { temporary: true, keepScratch: true });
    eq(deleted, [[TEMP, { keepScratch: true }]], 'and with keepScratch the engine is asked to leave the scratch folders');
    supported = false;
    eq([cx.features.includes('temporary'), (await cx.runSessionAction('create', [], { where: 'tab', temporary: true })).results[0].outcome], [false, 'refused'],
      'while this window keeps no temporary conversations, the source offers none');
  }

  /* ── Claude Code's temporary conversations, as Codex's ── */
  {
    const TEMP = 'c1a0d000-1111-4222-8333-444455557001', PLAIN = 'c1a0d000-1111-4222-8333-444455557002';
    const tempHome = tmp('claude-temp-home');
    const tempPlans = path.join(tempHome, '.claude', 'plugins', 'data', 'agent-work-plan-agent-tower');
    fs.mkdirSync(tempPlans, { recursive: true });
    fs.writeFileSync(path.join(tempPlans, `${TEMP}.json`), '{}');
    let up = false;
    const answered = [], created = [], deleted = [], forgot = [];
    const records = { supported: () => true, registered: (id) => id === TEMP, answered: (id) => answered.push(id) };
    const stub = { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'claude', engines: () => [],
      engine: (e) => (up && e === 'claude' ? { deleteTemporary: async (id) => { deleted.push(id); return { sessionId: id, outcome: 'done', reason: '', gone: false, children: [], removed: [`projects/-w/${id}.jsonl`] }; } } : null) };
    const regs = [];
    registerAll({ vscode, core: { registerSource: (x) => { regs.push(x); return { accepted: true, registration: { dispose() {} } }; } }, backend: stub, manager,
      temporary: (engine) => (engine === 'claude' ? records : null), forget: (id) => forgot.push(id),
      open: async () => true, create: async (engine, where, opts) => { created.push([engine, where, opts || null]); return 'c1a0d000-1111-4222-8333-444455557003'; },
      isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home: tempHome });
    const cc = regs.find((x) => x.id === 'claude-code');
    const { capsOf } = require(path.join(root, 'src', 'session-list.js'));
    eq([cc.features.includes('temporary'), capsOf(cc).temporary], [true, ['tab']],
      'the Claude Code source starts temporary conversations too, and the list shows their hourglass button for tabs only');
    const made = (await cc.runSessionAction('create', [], { where: 'sidebar', temporary: true })).results[0];
    eq([made.outcome, created, answered], ['done', [['claude', 'tab', { temporary: true }]], ['c1a0d000-1111-4222-8333-444455557003']],
      'one asked for the sidebar starts as temporary in a tab, and is registered once its id is known');
    const early = (await cc.runSessionAction('delete', [TEMP], { temporary: true })).results[0];
    eq([early.outcome, early.reason], ['refused', 'Not deleted: Claude Code has not started in this window yet.'], 'before its engine runs here, the refusal names Claude Code');
    up = true;
    const plain = (await cc.runSessionAction('delete', [PLAIN], { temporary: true })).results[0];
    const gone = (await cc.runSessionAction('delete', [TEMP], { temporary: true })).results[0];
    eq([plain.outcome, gone, deleted, forgot, fs.existsSync(path.join(tempPlans, `${TEMP}.json`))], ['refused', { sessionId: TEMP, outcome: 'done', reason: '' }, [TEMP], [TEMP], true],
      'deleting is refused for one that is not temporary, and otherwise left to the engine, which removes the plan files itself; this window forgets it');
  }

  /* ── the commands in the manifest ── */
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  {
    const button = pkg.contributes.menus['editor/title'].find((m) => m.command === 'agentTower.chat.newCodexConversation') || {};
    const cmd = pkg.contributes.commands.find((c) => c.command === 'agentTower.chat.newCodexConversation') || {};
    eq([button.when, /^navigation@/.test(button.group || ''), ['light', 'dark'].every((t) => cmd.icon && fs.existsSync(path.join(root, cmd.icon[t])))],
      ["isWorkspaceTrusted && agentTower.chat.codexFound && config.agentTower.chat.tabBarButton != 'off' && config.agentTower.chat.tabBarButton != 'sidebar' && agentTower.chat.newEngine != 'codex'", true, true],
      'the editor title bar has a button for a new Codex conversation, with Codex\'s mark in each theme, where Codex\'s program was found, unless the setting '
      + 'turns the bar\'s buttons off, opens the sidebar, or the New Conversation button beside it starts Codex too');
    const side = pkg.contributes.menus['editor/title'].find((m) => m.command === 'agentTower.chat.tabBarOpenCodexSidebar') || {};
    const sideCmd = pkg.contributes.commands.find((c) => c.command === 'agentTower.chat.tabBarOpenCodexSidebar') || {};
    eq([side.when, /^navigation@/.test(side.group || ''), sideCmd.title, ['light', 'dark'].every((t) => sideCmd.icon && fs.existsSync(path.join(root, sideCmd.icon[t])))],
      ["isWorkspaceTrusted && agentTower.chat.codexFound && config.agentTower.chat.tabBarButton == 'sidebar'", true, 'Agent Tower: Open Codex Sidebar', true],
      'with the setting on sidebar, the button with Codex\'s mark is Agent Tower: Open Codex Sidebar, named as Claude Code names its buttons, '
      + 'not as the Codex extension\'s own button beside it');
  }
  const cmds = ['pause', 'resume', 'clear'].map((a) => pkg.contributes.commands.find((c) => c.command === `agentTower.chat.${a}Goal`) || {});
  eq(cmds.map((c) => [c.title, c.category]), [['Pause Goal', 'Agent Tower'], ['Resume Goal', 'Agent Tower'], ['Clear Goal', 'Agent Tower']],
    'Pause Goal, Resume Goal and Clear Goal are commands of Agent Tower');
  eq(['pause', 'resume', 'clear'].map((a) => ((pkg.contributes.menus.commandPalette || []).find((m) => m.command === `agentTower.chat.${a}Goal`) || {}).when),
    Array(3).fill('activeCustomEditorId == agentTower.chat.chat && isWorkspaceTrusted'), 'shown in the command palette for a chat tab in front, in a trusted workspace');

  all.dispose();
  ok('the sources go with the registration');
};
