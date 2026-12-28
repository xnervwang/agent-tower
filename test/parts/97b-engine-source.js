// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Agent Tower sources of the chat pages' Claude Code and Codex conversations (chat/src/host/engine-source.js):
 * which register, what their session list and conversations hold, the tabs they claim, focus, the session actions and
 * answers, against stand-ins for VS Code, Agent Tower, the backend and the session manager.
 */
const fs = require('fs');
const path = require('path');

const CX = '01a20000-0000-7000-8000-00000000c0d1';
const CX_OTHER = '01a20000-0000-7000-8000-00000000c0d2';
const CC = 'c1a0d000-1111-4222-8333-444455556666';
const OC = 'ses_5f2cFake00Q';

module.exports = async ({ eq, ok, bad, root, tmp }) => {
  const { registerAll, createEngineSource, AGENTS } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));

  const tabListeners = [];
  const installedExt = new Map();
  const vscode = {
    Uri: { file: (fsPath) => ({ fsPath }) },
    extensions: { getExtension: (id) => (installedExt.has(id) ? { extensionPath: installedExt.get(id) } : undefined) },
    workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: (fn) => { tabListeners.push(fn); return { dispose() {} }; } } },
  };
  const chatTab = (id) => ({ kind: 'chat', input: { uri: { id } } });
  const registered = [];
  const core = {
    registerSource: (s) => {
      if (registered.some((x) => x.id === s.id)) return { accepted: false, code: 'duplicate', reason: 'taken' };
      registered.push(s);
      return { accepted: true, code: '', reason: '', registration: { dispose: () => { registered.splice(registered.indexOf(s), 1); } } };
    },
  };
  const engines = { [CX]: 'codex', [CX_OTHER]: 'codex', [CC]: 'claude', [OC]: 'opencode' };
  const calls = [];
  let rows = [
    { id: CX, engine: 'codex', title: 'Fix the parser', cwd: '/w/app', createdAt: 100, lastActiveAt: 500, status: 'idle', lastUserAt: 0, lastReplyAt: 0 },
    { id: CX_OTHER, engine: 'codex', title: 'Elsewhere', cwd: '/other', createdAt: 100, lastActiveAt: 400, status: 'idle' },
    { id: CC, engine: 'claude', title: 'Night desk', cwd: '/w', createdAt: 50, lastActiveAt: 300, status: 'working' },
    { id: OC, engine: 'opencode', title: 'Docs', cwd: '/w', createdAt: 10, lastActiveAt: 200, status: 'idle' },
  ];
  const sessionsFired = [];
  const backend = {
    listSessions: async () => rows,
    onDidChangeSessions: (fn) => { sessionsFired.push(fn); return { dispose() {} }; },
    engineOf: (id) => engines[id] || '',
    renameSession: async (id, title) => { calls.push(['rename', id, title]); },
    deleteSession: async (id) => { calls.push(['delete', id]); },
  };
  const panels = new Map();
  /* The conversation the chat pages' sidebar shows. */
  let inSidebar = '';
  const snaps = new Map();
  const managerFired = [];
  const hostFired = [];
  /* The conversation the sidebar shows while it is on the screen, and the listeners of its changes. */
  let sideFront = '';
  /* Whether the conversations go on with no page of them here, as in the conversation host. */
  let outliving = false;
  const sideFired = [];
  const manager = {
    has: (id) => snaps.has(id),
    snapshot: (id) => (snaps.has(id) ? { ...snaps.get(id) } : null),
    list: () => [...snaps.values()].map((s) => ({ ...s })),
    panelOf: (id) => panels.get(id) || null,
    send: (id, text) => calls.push(['send', id, text]),
    onDidChange: (fn) => { managerFired.push(fn); return { dispose() {} }; },
  };
  const deps = {
    vscode, core, backend, manager,
    open: async (id, where) => { calls.push(where === 'sidebar' ? ['open', id, where] : ['open', id]); return true; },
    create: async (engine, where) => { calls.push(where === 'sidebar' ? ['create', engine, where] : ['create', engine]); return engine === 'codex' ? CX : ''; },
    shownIn: (id) => (id === inSidebar ? 'sidebar' : 'tab'),
    isChatTab: (tab) => !!tab && tab.kind === 'chat',
    sessionOfUri: (uri) => (uri && uri.id) || '',
    folders: () => ['/w'],
    log: () => {},
    env: {},
    home: tmp('engine-source-home'),
    onDidChangeHost: (fn) => { hostFired.push(fn); return { dispose() {} }; },
    sidebarFront: () => sideFront,
    goesOn: () => outliving,
    onDidChangeSidebar: (fn) => { sideFired.push(fn); return { dispose() {} }; },
  };

  /* ── which sources register ── */
  {
    const plus = ['xnervwang.claude-code-plus', 'xnervwang.codex-plus'];
    for (const id of plus) installedExt.set(id, tmp(id));
    const both = registerAll(deps);
    eq(registered.map((s) => s.id), ['claude-code', 'codex', 'antigravity'], 'with Claude Code Plus and Codex Plus installed, the sources register all the same');
    both.dispose();
    for (const id of plus) installedExt.delete(id);
    eq(registered.length, 0, 'disposing takes the sources away again');
    eq(registerAll({ ...deps, core: null }) && registered.length, 0, 'without Agent Tower nothing registers and nothing throws');
  }

  /* ── the row above the plan ── */
  {
    const asked = [];
    let heard = 0;
    const listeners = new Set();
    const PY = { title: 'Python is needed', description: 'click to download it' };
    const one = registerAll({ ...deps, planNotice: (engine) => { asked.push(engine); return engine === 'codex' ? PY : null; },
      onDidChangePlanNotice: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; } });
    const cc = registered.find((x) => x.id === 'claude-code'), cx = registered.find((x) => x.id === 'codex');
    const sub = cx.onDidChangePlanNotice(() => heard++);
    for (const fn of listeners) fn();
    eq([cc.planNotice(), cx.planNotice(), asked, heard], [null, PY, ['claude', 'codex'], 1], 'each source asks for its own agent\'s row above the plan, and hears it change');
    sub.dispose();
    one.dispose();
    const bare = registerAll(deps);
    eq([registered[0].planNotice(), typeof registered[0].onDidChangePlanNotice(() => {}).dispose], [null, 'function'], 'without the dependency there is no row');
    bare.dispose();
  }

  /* ── the work plan off in Codex: no plan paths, no 'supervise' and no 'setModel' ── */
  {
    let plan = { on: true, full: true };
    const changed = new Set();
    const one = registerAll({ ...deps, supervise: { madeRequest: () => false }, setModel: async () => ({ outcome: 'set' }),
      planOn: (engine, full) => engine !== 'codex' || (full ? plan.full : plan.on),
      onDidChangePlanOn: (fn) => { changed.add(fn); return { dispose: () => changed.delete(fn) }; } });
    const cc = registered.find((x) => x.id === 'claude-code'), cx = registered.find((x) => x.id === 'codex');
    let heard = 0;
    const sub = cx.onDidChangeConversations(() => { heard += 1; });
    const of = () => [cx.features.includes('supervise'), cx.features.includes('setModel'), cx.planPath(CX) !== null];
    eq(of(), [true, true, true], 'with the work plan running in Codex, the Codex source supervises, changes models and gives plan paths');
    plan = { on: true, full: false };
    eq(of(), [false, true, true], 'without the plugin for Codex to load, or in Restricted Mode, it lists no \'supervise\'');
    plan = { on: false, full: false };
    for (const fn of changed) fn();
    eq([...of(), heard > 0, cc.features.includes('supervise'), cc.planPath(CC) !== null], [false, false, false, true, true, true],
      "with the work plan off it lists neither and gives no plan path, and tells the views to read it again; the Claude Code source is as before");
    sub.dispose();
    one.dispose();
  }

  /* ── a Claude Code conversation in a chat tab here, through its source ── */
  {
    const closed = [];
    const one = registerAll({ ...deps, closeTabs: async (id) => { closed.push(id); } });
    const cc = registered.find((x) => x.id === 'claude-code');
    snaps.set(CC, { sessionId: CC, title: 'Night desk', cwd: '/w', activity: 'working' });
    const revealed = [];
    panels.set(CC, { viewColumn: 1, reveal: (col) => revealed.push(col) });
    calls.length = 0;
    eq([cc.shows(CC), cc.shows(CX), await cc.deliverAnswer(CC, 'From the supervisor'), calls], [true, false, { outcome: 'submitted' }, [['send', CC, 'From the supervisor']]],
      'it shows the conversation of its chat tab, and a message to it goes in as the user\'s while it works');
    snaps.set(CC, { sessionId: CC, title: 'Night desk', cwd: '/w', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } });
    /* Another conversation's message: the user's own answer from the Answer view goes in even then. */
    const FROM_OTHER = `Message from "Lead" (codex:${CX}), not from the user:\nLater`;
    eq(await cc.deliverAnswer(CC, FROM_OTHER), { outcome: 'notReceived', reason: 'it is waiting in its window for the user to approve Bash' },
      'while it waits for an approval another conversation\'s message is not sent, and says what it waits for');
    snaps.set(CC, { sessionId: CC, title: 'Night desk', cwd: '/w', activity: 'waiting', waitingFor: { kind: 'question' } });
    eq(await cc.deliverAnswer(CC, FROM_OTHER), { outcome: 'notReceived', reason: 'it is waiting in its window for the user to answer its question' },
      'nor while it waits for an answer to its question');
    outliving = true;
    eq(((await cc.listConversations()).find((c) => c.sessionId === CC) || {}).outlivesPage, true, 'where it goes on without its tab, its conversation says it outlives its page');
    outliving = false;
    eq([await cc.reveal(CC), revealed], [true, [1]], 'its tab is brought to the front');
    vscode.window.tabGroups.activeTabGroup.activeTab = chatTab(CC);
    eq([cc.sessionForTab(chatTab(CC)), cc.sessionForTab(chatTab(CX)), cc.sessionForTab({ kind: 'file' })], [CC, null, null],
      'it claims a chat tab of its own conversation, not another engine\'s');
    eq([cc.isFocused(CC), cc.shownIn(CC), cc.canDeliver(CC)], [true, 'tab', true], 'its chat tab in front is its conversation in front');
    const fronts = [];
    vscode.window.tabGroups.activeTabGroup.activeTab = null;
    for (const fn of tabListeners) fn();
    const sub = cc.onDidFocus((e) => fronts.push(e.sessionId));
    vscode.window.tabGroups.activeTabGroup.activeTab = chatTab(CC);
    for (const fn of managerFired) fn({ sessionId: CC });
    eq(fronts, [CC], 'a change of the conversation with its chat tab in front reports it in front');
    sub.dispose();
    vscode.window.tabGroups.activeTabGroup.activeTab = null;
    eq([(await cc.runSessionAction('close', [CC], {})).results[0].outcome, closed], ['done', [CC]], 'close closes its chat tab');
    one.dispose();
    eq(registered.length, 0, 'disposing takes the sources back');
    snaps.delete(CC);
    panels.delete(CC);
  }

  /* ── a chat tab here with no page of its conversation, as one VS Code restored and has not shown since ── */
  {
    const restoredIds = new Set([CC, CX]);
    const one = registerAll({ ...deps, restored: (id) => restoredIds.has(id) });
    const cc = registered.find((x) => x.id === 'claude-code'), cx = registered.find((x) => x.id === 'codex');
    calls.length = 0;
    eq([await cc.reveal(CC), await cx.reveal(CX), await cx.reveal(CC), calls], [true, true, false, [['open', CC], ['open', CX]]],
      "a restored tab with no page is opened in a tab, which brings it to the front; the other agent's source leaves it alone");
    restoredIds.clear();
    snaps.set(CC, { sessionId: CC, title: 'Night desk', cwd: '/w', activity: 'idle' });
    vscode.window.tabGroups.all = [{ tabs: [{ kind: 'file' }, chatTab(CC)] }];
    calls.length = 0;
    eq([await cc.reveal(CC), calls], [true, [['open', CC]]],
      'so is a tab of a conversation open here with no page of it, as one given a message while its tab was not shown');
    vscode.window.tabGroups.all = [{ tabs: [] }];
    calls.length = 0;
    eq([await cc.reveal(CC), calls], [false, []], 'with neither a page nor a tab here it is not shown here, for the core to ask the other windows');
    const revealed = [];
    panels.set(CC, { viewColumn: 2, reveal: (col) => revealed.push(col) });
    eq([await cc.reveal(CC), revealed, calls], [true, [2], []], 'a conversation with its page here comes to the front in its group, opened no further');
    delete vscode.window.tabGroups.all;
    one.dispose();
    snaps.delete(CC);
    panels.delete(CC);
  }

  /* ── Codex's panel in this window, which Codex's list names only as a Codex process ── */
  {
    const one = registerAll({ ...deps, officialThreads: () => [CX] });
    const cx = registered.find((x) => x.id === 'codex');
    const HELD = { kind: 'other', label: 'Codex\'s panel in this window', detail: ['pid 6161'], running: false };
    rows[0].elsewhere = [HELD];
    rows[1].elsewhere = [HELD];
    const listed = (await cx.listSessions({ folders: ['/w', '/other'] })).sessions;
    const of = (id) => (listed.find((s) => s.sessionId === id) || {}).elsewhere;
    eq([of(CX), of(CX_OTHER)], [[{ ...HELD, official: 'codex', thisWindow: true }], [HELD]],
      'a conversation a tab of Codex\'s panel in this window holds has its place marked as that tab; another is left as Codex gives it');
    delete rows[0].elsewhere;
    eq((await cx.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CX).elsewhere,
      [{ kind: 'other', label: 'Codex\'s panel in this window', detail: [], running: false, official: 'codex', thisWindow: true }],
      'and one Codex names no place for gets that tab as its place');
    delete rows[0].elsewhere;
    delete rows[1].elsewhere;
    one.dispose();
  }

  /* ── one an official tab of this window holds, with no chat tab of it here ── */
  {
    const asked = [];
    const one = registerAll({ ...deps, official: async (id) => { asked.push(id); return id === CX; } });
    const cc = registered.find((x) => x.id === 'claude-code'), cx = registered.find((x) => x.id === 'codex');
    vscode.window.tabGroups.all = [{ tabs: [] }];
    calls.length = 0;
    eq([await cx.reveal(CX), await cc.reveal(CC), await cx.reveal(CC), asked, calls], [true, false, false, [CX, CC], []],
      "with neither a page nor a chat tab here, the official tab holding it is brought forward (deps.official), each source asking for its own agent's conversation alone");
    delete vscode.window.tabGroups.all;
    one.dispose();
  }

  /* ── messages, supervisor requests, prefill and close, with the chat page's checks given ── */
  {
    const asked = [];
    const drafted = [];
    const prefilled = [];
    const closed = [];
    const conv = { unasked: null, runsUnasked() { return this.unasked; } };
    const one = registerAll({ ...deps,
      manager: { ...manager, get: (id) => (snaps.has(id) ? { conversation: conv } : null) },
      closeTabs: async (id) => { closed.push(id); },
      messages: { madeRequest: async (...a) => { asked.push(['messages', ...a]); return true; }, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } },
      supervise: { madeRequest: async (...a) => { asked.push(['supervise', ...a]); return a[1] === 'relay'; } },
      prefill: async (id, text) => { prefilled.push([id, text]); return { outcome: 'drafted' }; } });
    const cc = registered.find((x) => x.id === 'claude-code');
    eq(['messages', 'supervise', 'prefill'].map((f) => cc.features.includes(f)).concat(cc.messaging.generic, cc.sessionActions.close), [true, true, true, true, true],
      'given the checks, the source offers messages, supervisor requests and prefill, sends on Agent Tower\'s channel, and closes tabs');
    const details = { to: `codex:${CX}`, at: 1, via: 'command' };
    eq([await cc.madeRequest(CC, 'send', 'hi', details), await cc.madeRequest(CC, 'relay', 'go', details), await cc.madeRequest(CC, 'manage', '', details),
      await cc.madeRequest(CX, 'send', 'hi', details), asked.map((a) => [a[0], a[2]])],
    [true, true, false, false, [['messages', 'send'], ['supervise', 'relay'], ['supervise', 'manage']]],
    'a send goes to the message check and the supervisor kinds to the supervisor check; another engine\'s conversation is refused');
    /* A Claude Code conversation the backend has neither listed nor opened, as a claude --bg session in another folder is. */
    const BG = 'f1bc76a3-0000-4000-8000-0000000000b9';
    const cxSource = registered.find((x) => x.id === 'codex');
    asked.length = 0;
    eq([await cc.madeRequest(BG, 'send', 'hi', details), await cc.madeRequest(BG, 'relay', 'go', details), await cxSource.madeRequest(BG, 'send', 'hi', { ...details, via: 'tool' }),
      asked.map((a) => [a[0], a[1], a[2], a[5]])],
    [true, false, false, [['messages', BG, 'send', { engine: 'claude' }]]],
    'a send from a Claude Code conversation the backend does not know goes to the message check named as Claude Code\'s, which reads its transcript; '
      + 'a supervisor kind from it is refused, and so is a send the Codex source is asked about');
    snaps.set(CC, { sessionId: CC, title: 'Night desk', cwd: '/w', activity: 'idle' });
    panels.set(CC, { viewColumn: 1, reveal: () => {} });
    calls.length = 0;
    const message = 'Message from "Release checks" (codex:' + CX + '), not from the user:\nRun the tests.';
    eq([await cc.deliverAnswer(CC, message), drafted.length, calls], [{ outcome: 'submitted' }, 0, [['send', CC, message]]],
      'while it is not known whether the conversation asks before running tools, another conversation\'s message is sent as it came, and nothing goes in its box');
    conv.unasked = true;
    eq([await cc.deliverAnswer(CC, message), drafted.length, calls.length], [{ outcome: 'submitted' }, 0, 2], 'and so while it runs tools unasked');
    conv.unasked = false;
    eq([await cc.deliverAnswer(CC, message), drafted.length, calls.length], [{ outcome: 'submitted' }, 0, 3], 'and while it asks first');
    eq([await cc.prefill(CC, 'Yes, go ahead.'), prefilled], [{ outcome: 'drafted' }, [[CC, 'Yes, go ahead.']]], 'a suggested answer is put in its box');
    eq([(await cc.runSessionAction('close', [CC], {})).results[0].outcome, closed], ['done', [CC]], 'close closes its chat tab');
    panels.delete(CC);
    eq((await cc.runSessionAction('close', [CC], {})).results[0].outcome, 'refused', 'and refuses one no chat tab here shows');
    snaps.delete(CC);
    one.dispose();
  }

  /* ── Account & usage, from the engine when it gives it ── */
  {
    let engineMade = null;
    let fire = null;
    const one = registerAll({ ...deps, backend: { ...backend, engine: (id) => (id === 'claude' ? engineMade : null) } });
    const cc = registered.find((x) => x.id === 'claude-code');
    const cx = registered.find((x) => x.id === 'codex');
    let changes = 0;
    cc.onDidChangeAccountInfo(() => changes++);
    eq([cc.features.includes('accountInfo'), cc.accountInfo({ sessionId: CC })], [true, null], 'before the engine is made there is nothing to show');
    const part = { rows: [{ label: 'Signed in', value: 'Bedrock' }], bars: [] };
    const askedFor = [];
    engineMade = { accountInfo: (id) => { askedFor.push(id); return part; }, onDidChangeAccountInfo: (fn) => { fire = fn; return { dispose() {} }; } };
    eq([cc.accountInfo({ sessionId: CC }), cc.accountInfo({ sessionId: CX }), askedFor, cx.accountInfo({ sessionId: CX })], [part, part, [CC, ''], null],
      'once it is, the engine\'s part is passed on, asked for its own conversation in front only; Codex\'s engine gives none');
    fire();
    eq(changes, 1, 'a change the engine reports reaches the core');
    one.dispose();
  }

  /* ── a row open here takes the time its page was last shown in front of a focused window as when it was viewed ── */
  {
    const one = registerAll(deps);
    const cx = registered.find((x) => x.id === 'codex');
    snaps.set(CX, { sessionId: CX, title: 'Fix the parser', named: false, cwd: '/w/app', activity: 'stopped', running: true, lastReplyAt: 450, viewedAt: 470 });
    const row = (await cx.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CX);
    snaps.set(CX, { sessionId: CX, title: 'Fix the parser', named: false, cwd: '/w/app', activity: 'stopped', running: true });
    const plain = (await cx.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CX);
    eq([row && row.viewedAt, plain && 'viewedAt' in plain], [470, false], 'the session list counts a reply shown on the chat page as seen; with no such time the row has none');
    snaps.delete(CX);
    one.dispose();
  }

  /* ── the conversation of a chat tab VS Code restored and has not shown since is listed, stopped, as the Supervisor panel
     and the Conversations view take the conversations open here ── */
  {
    const restoredIds = new Set([CC, CX]);
    const one = registerAll({ ...deps, restored: (id) => restoredIds.has(id) });
    const cc = registered.find((x) => x.id === 'claude-code'), cx = registered.find((x) => x.id === 'codex');
    rows.find((r) => r.id === CC).status = 'idle';
    await cc.listSessions({ folders: ['/w'] });
    await cx.listSessions({ folders: ['/w'] });
    const listed = async (s) => (await s.listConversations()).map((c) => [c.sessionId, c.title, c.cwd, c.state, c.activity, c.running]);
    eq([await listed(cc), await listed(cx)], [[[CC, 'Night desk', '/w', 'idle', 'stopped', false]], [[CX, 'Fix the parser', '/w/app', 'idle', 'stopped', false]]],
      'a restored tab\'s conversation with no page is listed by its own agent\'s source alone, stopped, with the title and folder of the last listing');
    restoredIds.clear();
    eq([await listed(cc), await listed(cx)], [[], []], 'and not once no tab of it is left');
    rows.find((r) => r.id === CC).status = 'working';
    one.dispose();
  }

  const all = registerAll(deps);
  const codex = registered.find((s) => s.id === 'codex');
  const claude = registered.find((s) => s.id === 'claude-code');
  eq([!!codex, !!claude, codex && codex.label, claude && claude.label, codex && codex.features.includes('sessions')], [true, true, 'Codex', 'Claude Code', true],
    'both register, as Codex and Claude Code, with a session list');

  /* ── logos: the agents' official logos packed with Agent Tower, whether or not their extensions are installed ── */
  {
    const fs = require('fs');
    eq([codex.logo, claude.logo], [null, null], 'with no logo given (deps.logo) neither source has one');
    const given = [];
    deps.logo = (engine) => { given.push(engine); return { light: { fsPath: `/packed/${engine}-light.svg` }, dark: { fsPath: `/packed/${engine}-dark.svg` } }; };
    const packed = (e) => ({ light: { fsPath: `/packed/${e}-light.svg` }, dark: { fsPath: `/packed/${e}-dark.svg` } });
    eq([codex.logo, claude.logo], [packed('codex'), packed('claude')], 'each source has the logo given for its engine');
    const cxDir = tmp('engine-source-openai'), ccDir = tmp('engine-source-anthropic');
    fs.mkdirSync(path.join(cxDir, 'resources'), { recursive: true });
    fs.mkdirSync(path.join(ccDir, 'resources'), { recursive: true });
    for (const f of ['blossom-black.svg', 'blossom-white.svg']) fs.writeFileSync(path.join(cxDir, 'resources', f), '<svg/>');
    fs.writeFileSync(path.join(ccDir, 'resources', 'claude-logo.svg'), '<svg/>');
    installedExt.set('openai.chatgpt', cxDir).set('anthropic.claude-code', ccDir);
    const asked = [];
    const getExtension = vscode.extensions.getExtension;
    vscode.extensions.getExtension = (id) => { asked.push(id); return getExtension(id); };
    eq([codex.logo, claude.logo, asked], [packed('codex'), packed('claude'), []], 'the same with both official extensions installed, which no source asks VS Code for');
    vscode.extensions.getExtension = getExtension;
    eq(given, ['codex', 'claude', 'codex', 'claude'], 'asked for by engine');
    delete deps.logo;
    installedExt.clear();
  }

  /* ── the session list ── */
  {
    const listed = await codex.listSessions({ folders: ['/w'], cursor: null, limit: 500 });
    eq([listed.cursor, listed.sessions.map((s) => [s.sessionId, s.title, s.activity, s.running])], [null, [[CX, 'Fix the parser', 'stopped', false]]],
      'Codex\'s list holds only its own conversations in the window\'s folders, all in one page');
    const cc = await claude.listSessions({ folders: ['/w'] });
    eq(cc.sessions.map((s) => [s.sessionId, s.activity]), [[CC, 'working']], 'Claude Code\'s list has its own conversations, and one running in another process is working');
    const bare = rows.map(({ engine, ...rest }) => rest);
    const saved = rows;
    rows = bare;
    eq((await codex.listSessions({ folders: ['/w'] })).sessions.map((s) => s.sessionId), [CX], 'rows without their engine are told apart by the engine the backend learned for each id');
    rows = saved;
    rows[0].elsewhere = [{ kind: 'terminal', label: 'terminal pts/3', detail: ['pid 4242', 'in ~/w/app'], running: true }];
    eq((await codex.listSessions({ folders: ['/w'] })).sessions[0].elsewhere, [{ kind: 'terminal', label: 'terminal pts/3', detail: ['pid 4242', 'in ~/w/app'], running: true }],
      'where another program has the conversation open reaches the core with the row');
    delete rows[0].elsewhere;
    /* Claude Code's panel of this window, as the Claude Code engine marks it for the window that asks (hostPid). */
    const askedWith = [];
    const listing = backend.listSessions;
    backend.listSessions = async (o) => { askedWith.push(o); return rows; };
    const PANEL = { kind: 'other', label: 'Claude Code\'s panel in this window', detail: ['pid 5151'], running: false, official: 'claude', thisWindow: true, pid: 5151 };
    rows[2].elsewhere = [{ ...PANEL, more: 'left out' }, { kind: 'other', label: 'Claude Code\'s panel', official: 'elsewhere', thisWindow: 'yes', pid: -1 }];
    eq([(await claude.listSessions({ folders: ['/w'] })).sessions[0].elsewhere, askedWith.map((o) => [o.folders, o.hostPid])],
      [[PANEL, { kind: 'other', label: 'Claude Code\'s panel', detail: [], running: false }], [[['/w'], process.pid]]],
      "an official panel's marks (which one, this window's, its pid) reach the core as they are, others left out, and the listing names this window's extension host");
    delete rows[2].elsewhere;
    backend.listSessions = listing;
    snaps.set(CX, { sessionId: CX, title: 'Fix the parser', named: false, cwd: '/w/app', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'shell' }, unseen: false, lastActiveAt: 900, lastUserAt: 800, lastReplyAt: 850, running: true });
    const here = (await codex.listSessions({ folders: ['/w'] })).sessions[0];
    eq([here.activity, here.waitingFor, here.lastActiveAt, here.lastUserAt, here.running], ['waiting', { kind: 'permission', tool: 'shell' }, 900, 800, true],
      'a conversation open here carries this window\'s state: waiting for approval of a tool, with its times');
    snaps.set('01a20000-0000-7000-8000-00000000c0d3', { sessionId: '01a20000-0000-7000-8000-00000000c0d3', title: 'New conversation', named: false, cwd: '/w', activity: 'stopped', lastActiveAt: 950, running: true });
    engines['01a20000-0000-7000-8000-00000000c0d3'] = 'codex';
    eq((await codex.listSessions({ folders: ['/w'] })).sessions.map((s) => s.sessionId).sort(), [CX, '01a20000-0000-7000-8000-00000000c0d3'].sort(),
      'a new conversation open here is listed before the engine\'s own list has it');
    snaps.delete('01a20000-0000-7000-8000-00000000c0d3');
    let fired = 0;
    const d = codex.onDidChangeSessions(() => fired++);
    for (const fn of sessionsFired) fn({ sessionId: CX });
    for (const fn of sessionsFired) fn({ sessionId: OC });
    eq(fired, 1, 'the list changes when one of its conversations does, not for another engine\'s');
    for (const fn of hostFired) fn();
    eq(fired, 2, 'and when the conversation host\'s conversations change, as when a turn ends in a tab that was closed');
    d.dispose();
    /* The conversation host runs them with no page here: its state file says what each does. */
    const asked = [];
    deps.hosted = async (engine) => {
      asked.push(engine);
      return engine === 'claude' ? [{ id: CC, state: 'background', lastReplyAt: 990 }]
        : [{ id: CX, state: 'waiting', waitingFor: { kind: 'question', tool: '' } }, { id: CX_OTHER, state: 'working' }];
    };
    rows[2].status = 'idle';
    const cxHere = snaps.get(CX);
    const ccHosted = (await claude.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CC);
    eq([ccHosted.activity, ccHosted.lastReplyAt, ccHosted.running], ['background', 990, undefined],
      'a Claude Code conversation the host runs only background work for, with no page here, has the ring the host\'s state gives it, and the time of its last reply');
    snaps.delete(CX);
    const cxHosted = (await codex.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CX);
    eq([cxHosted.activity, cxHosted.waitingFor], ['waiting', { kind: 'question' }], 'a Codex one waiting in the host for an answer to its question shows that');
    snaps.set(CX, { sessionId: CX, title: 'Fix the parser', named: false, cwd: '/w/app', activity: 'stopped', running: true });
    eq((await codex.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CX).activity, 'stopped', 'one with a page here has that page\'s state, whatever the host\'s file says');
    /* A copy that has had no message, its tab closed, while the host keeps its program running: the engine lists it
       with no time. */
    const EMPTY = 'cc000000-0000-4000-8000-0000000000e1';
    engines[EMPTY] = 'claude';
    rows.push({ id: EMPTY, engine: 'claude', title: '', cwd: '/w', createdAt: 0, lastActiveAt: 0, status: 'idle' });
    const gone = (await claude.listSessions({ folders: ['/w'] })).sessions.some((s) => s.sessionId === EMPTY);
    snaps.set(EMPTY, { sessionId: EMPTY, title: '', named: false, cwd: '/w', activity: 'stopped', running: true });
    const shown = (await claude.listSessions({ folders: ['/w'] })).sessions.some((s) => s.sessionId === EMPTY);
    snaps.delete(EMPTY);
    rows.pop();
    eq([gone, shown], [false, true], 'a conversation that has had no message is listed only while it is open here');
    eq(asked.slice(0, 2), ['claude', 'codex'], 'each source asks for its own engine\'s conversations');
    snaps.set(CX, cxHere);
    rows[2].status = 'working';
    delete deps.hosted;
    const data = (agent, name) => path.join(deps.home, agent, 'plugins', 'data', name);
    eq([codex.planPath(CX), claude.planDir()], [path.join(data('.codex', 'agent-work-plan-agent-tower'), `${CX}.json`), data('.claude', 'agent-work-plan-agent-tower')],
      'plans are in Agent Tower\'s plugin folder in each agent\'s home, there or not');
  }

  /* ── logos: the packed official logos, read from the chat pages' own folder ── */
  {
    const { logoOf } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const { logoFiles, tabIcons } = require(path.join(root, 'chat', 'src', 'host', 'logo.js'));
    const uri = { file: (p) => ({ fsPath: p }) };
    const claudeAgent = AGENTS.find((a) => a.engine === 'claude');
    const store = tmp('tab-icons');
    /* The chat pages' extension folder is chat/ (extension.js startChat), where their images are. */
    const chatRoot = path.join(root, 'chat');
    const logo = (engine) => { const f = logoFiles(chatRoot, engine); return f ? { light: uri.file(f.light), dark: uri.file(f.dark) } : null; };
    const drawn = logoOf(claudeAgent, logo);
    eq(drawn && [path.relative(chatRoot, drawn.light.fsPath), path.relative(chatRoot, drawn.dark.fsPath)].map((p) => p.split(path.sep).join('/')),
      ['images/logos/claude.svg', 'images/logos/claude.svg'], 'Claude Code\'s logo is its official one packed in the chat pages\' images, for both themes');
    eq([logoOf(claudeAgent, undefined), logoOf(claudeAgent, () => { throw new Error('no file'); })], [null, null], 'none without a logo to give');
    const tabs = ['opencode', 'claude', 'codex'].map((e) => tabIcons(chatRoot, store, e));
    eq([tabs.every(Boolean), new Set(tabs.map((t) => fs.readFileSync(t.working.light, 'utf8'))).size], [true, 3],
      'each agent\'s chat tabs get icons of their own colour, drawn from Agent Tower\'s icon beside the chat pages\' own folder');
  }

  /* ── a stopped conversation with a plan is listed for the Conversations view ── */
  {
    const dir = claude.planDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${CC}.json`), '{"nodes":[]}');
    rows.find((r) => r.id === CC).status = 'idle';
    await claude.listSessions({ folders: ['/w'] });
    const listed = await claude.listConversations();
    eq(listed.map((c) => [c.sessionId, c.running, c.activity]), [[CC, false, 'stopped']],
      'a stopped Claude Code conversation of the last listing that has a plan file is listed, not running');
    fs.unlinkSync(path.join(dir, `${CC}.json`));
    eq((await claude.listConversations()).length, 0, 'and not once it has none');
    rows.find((r) => r.id === CC).status = 'working';
  }

  /* ── conversations, tabs and focus ── */
  {
    eq((await codex.listConversations()).map((c) => [c.sessionId, c.state, c.activity, c.waitingFor]), [[CX, 'prompt', 'waiting', { kind: 'permission', tool: 'shell' }]],
      'the Conversations view gets the Codex conversation open here, waiting');
    eq(await claude.listConversations(), [], 'and Claude Code\'s source has none open');
    eq([codex.sessionForTab(chatTab(CX)), codex.sessionForTab(chatTab(CC)), claude.sessionForTab(chatTab(CC)), codex.sessionForTab(chatTab(OC)), codex.sessionForTab({ kind: 'text' })],
      [CX, null, CC, null, null], 'each source claims the chat tabs of its own conversations only');
    const seen = [];
    codex.onDidFocus((e) => seen.push(e.sessionId));
    let screened = 0;
    codex.onDidChangeScreen(() => { screened += 1; });
    vscode.window.tabGroups.activeTabGroup.activeTab = chatTab(CX);
    for (const fn of tabListeners) fn();
    for (const fn of tabListeners) fn();
    eq([seen, codex.isFocused(CX), claude.isFocused(CX)], [[CX], true, false], 'bringing its tab to the front reports the conversation once and makes it the focused one');
    vscode.window.tabGroups.activeTabGroup.activeTab = { kind: 'text' };
    for (const fn of tabListeners) fn();
    eq(codex.isFocused(CX), false, 'another tab in front puts it behind');
    sideFront = CX;
    for (const fn of sideFired) fn();
    eq([codex.isFocused(CX), seen], [false, [CX]], 'the sidebar showing it while another tab is in front leaves it behind');
    eq([codex.features.includes('onScreen'), codex.onScreen(CX), claude.onScreen(CX), codex.onScreen(CX_OTHER), screened],
      [true, true, false, false, 1], 'but has it on the screen, for the session list to count it seen, and the source says that changed');
    vscode.window.tabGroups.activeTabGroup.activeTab = null;
    for (const fn of sideFired) fn();
    eq([codex.isFocused(CX), claude.isFocused(CX), seen], [true, false, [CX, CX]], 'with no tab in front the conversation the sidebar shows is the one in front, and that is reported');
    sideFront = '';
    for (const fn of sideFired) fn();
    eq([codex.isFocused(CX), codex.onScreen(CX), screened], [false, false, 3], 'and a hidden sidebar shows none, on the screen or in front');
    panels.set(CX, { viewColumn: 1, reveal: () => calls.push(['reveal', CX]) });
    eq([await codex.reveal(CX), codex.shows(CX), await codex.reveal(CX_OTHER)], [true, true, false], 'reveal brings up a conversation shown in this window');
    eq([codex.features.includes('shownIn'), codex.shownIn(CX), codex.shownIn(CX_OTHER)], [true, 'tab', ''], 'shownIn says a tab for a conversation shown here, nothing for one that is not');
    inSidebar = CX;
    eq(codex.shownIn(CX), 'sidebar', 'and the sidebar for the one the sidebar shows');
    inSidebar = '';
  }

  /* ── actions and answers ── */
  {
    calls.length = 0;
    const r = await codex.runSessionAction('open', [CX_OTHER], { where: 'tab' });
    eq([r.results, calls], [[{ sessionId: CX_OTHER, outcome: 'done', reason: '' }], [['open', CX_OTHER]]], 'the open action shows it in a chat tab in this window');
    eq((await codex.runSessionAction('create', [], { where: 'tab' })).results, [{ sessionId: CX, outcome: 'done', reason: '' }], 'create starts a Codex conversation and answers with its id');
    eq((await claude.runSessionAction('create', [], { where: 'tab' })).results[0], { sessionId: '', outcome: 'done', reason: '' }, 'Claude Code\'s create answers done with an empty id when the new id is not known yet');
    eq([codex.sessionActions.open, codex.sessionActions.create, claude.sessionActions.open, claude.sessionActions.create], [['tab', 'sidebar'], ['tab', 'sidebar'], ['tab', 'sidebar'], ['tab', 'sidebar']],
      'both open and start conversations in a tab or in the sidebar');
    calls.length = 0;
    await codex.runSessionAction('open', [CX_OTHER], { where: 'sidebar' });
    await claude.runSessionAction('create', [], { where: 'sidebar' });
    eq(calls, [['open', CX_OTHER, 'sidebar'], ['create', 'claude', 'sidebar']], 'with where sidebar the conversation opens or starts in the sidebar');
    await codex.runSessionAction('rename', [CX], { title: '  Parser   fix ', by: 'user' });
    eq(calls.filter((c) => c[0] === 'rename'), [['rename', CX, 'Parser fix']], 'rename gives the backend the title with its spaces tidied');
    {
      /* With the title records: who set the title is written beside the plan first, and a supervisor's rename meets
         their rules. */
      const { createTitleRecords } = require(path.join(root, 'chat', 'src', 'host', 'title-record.js'));
      const dir = tmp('engine-source-titles');
      const records = createTitleRecords({ dir: () => dir });
      const made = createEngineSource(AGENTS.find((a) => a.engine === 'claude'), { ...deps, records });
      const rec = made.source;
      calls.length = 0;
      const read = () => { const r = records.read(CC); return r && [r.title, r.by, r.steward]; };
      const r1 = await rec.runSessionAction('rename', [CC], { title: 'Night desk notes', by: 'user' });
      const was1 = read();
      const r2 = await rec.runSessionAction('rename', [CC], { title: 'Docs pass', by: 'supervisor', steward: CX });
      records.write(CC, { title: 'Night desk notes', by: 'supervisor', at: Date.now() - 25 * 3600000, steward: CX });
      const r3 = await rec.runSessionAction('rename', [CC], { title: 'Docs pass', by: 'supervisor', steward: CX });
      const r4 = await rec.runSessionAction('rename', [CC], { title: 'Release checks', by: 'supervisor', steward: CX });
      eq([r1.results[0].outcome, was1, r2.results[0].outcome, /the user named this conversation/.test(r2.results[0].reason), r3.results[0].outcome, read(),
        r4.results[0].outcome, /a supervisor renamed it/.test(r4.results[0].reason), calls.filter((c) => c[0] === 'rename').map((c) => c[2])],
      ['done', ['Night desk notes', 'user', ''], 'refused', true, 'done', ['Docs pass', 'supervisor', CX], 'refused', true, ['Night desk notes', 'Docs pass']],
      'a rename records who set the title; a supervisor\'s does not replace the user\'s title, nor come within a day of the last');
      made.dispose();
    }
    const del = await codex.runSessionAction('delete', [CX, CX_OTHER], {});
    eq([del.results.map((x) => x.outcome), calls.filter((c) => c[0] === 'delete')], [['refused', 'done'], [['delete', CX_OTHER]]],
      'delete refuses a conversation open here and deletes one that is not');
    eq((await codex.runSessionAction('open', [CC], {})).results[0].outcome, 'refused', 'a conversation of another engine is not opened through this source');
    eq(await codex.deliverAnswer(CX, 'Go on', {}), { outcome: 'notReceived', reason: 'it is waiting for its user to approve a tool or answer a question' }, 'an answer to a conversation waiting for an approval is refused');
    snaps.set(CX, { ...snaps.get(CX), activity: 'stopped', waitingFor: undefined });
    eq([await codex.deliverAnswer(CX, 'Go on', {}), calls.filter((c) => c[0] === 'send').pop(), codex.canDeliver(CX), codex.canDeliver(CX_OTHER)],
      [{ outcome: 'submitted' }, ['send', CX, 'Go on'], true, false], 'and once it stops waiting the answer is sent as a message; one not open here cannot take one');
    vscode.workspace.isTrusted = false;
    eq((await codex.runSessionAction('open', [CX], {})).results[0].outcome, 'refused', 'in Restricted Mode no action runs');
    vscode.workspace.isTrusted = true;
  }

  all.dispose();
  eq(registered.length, 0, 'disposing registerAll\'s result removes both sources');
  eq(AGENTS.every((a) => a.planDir === 'agent-work-plan-agent-tower'), true, 'each agent names Agent Tower\'s plugin folder');
  if (typeof createEngineSource !== 'function') bad('createEngineSource is not exported');

  /* ── a conversation in a restored tab not shown yet takes a message once its tab is brought forward ── */
  {
    const R = '01a20000-0000-7000-8000-00000000beef';
    engines[R] = 'codex';
    const tabbed = new Set([R]);
    const loads = [];
    const all = registerAll({ ...deps, restored: (id) => tabbed.has(id) && !snaps.has(id),
      load: async (id) => { loads.push(id); snaps.set(id, { sessionId: id, title: 'Behind', cwd: '/w', activity: 'stopped' }); return true; } });
    const codex = registered.find((x) => x.id === 'codex');
    calls.length = 0;
    eq([codex.canDeliver(R), codex.canDeliver('01a20000-0000-7000-8000-00000000f00d')], [true, false], 'a restored tab can take a message; a conversation in no tab cannot');
    eq([await codex.deliverAnswer(R, 'From the lead', {}), loads, calls.filter((c) => c[0] === 'send')], [{ outcome: 'submitted' }, [R], [['send', R, 'From the lead']]],
      'the tab is loaded first, then the message goes in');
    snaps.delete(R);
    tabbed.clear();
    eq(await codex.deliverAnswer(R, 'Again', {}), { outcome: 'notReceived', reason: 'the conversation is not open in this window' }, 'without the tab it is not open here');
    all.dispose();
    let asked = 0;
    const failing = registerAll({ ...deps, restored: () => true, load: async () => { asked++; return false; } });
    eq([(await registered.find((x) => x.id === 'codex').deliverAnswer(R, 'x', {})).outcome, asked], ['notReceived', 1], 'a tab that does not load takes nothing');
    failing.dispose();
    delete engines[R];
  }

  /* ── each list read hands the agent's rows to noted(), for the titles of the tabs ── */
  {
    const seen = [];
    const all = registerAll({ ...deps, noted: (list) => seen.push(list.map((r) => [r.id, r.title])) });
    await registered.find((x) => x.id === 'codex').listSessions({ folders: [] });
    await registered.find((x) => x.id === 'claude-code').listSessions({ folders: [] });
    eq(seen, [[[CX, 'Fix the parser'], [CX_OTHER, 'Elsewhere']], [[CC, 'Night desk']]], 'each source hands over its own agent\'s rows only');
    all.dispose();
  }
};
