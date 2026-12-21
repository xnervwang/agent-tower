// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation whose agent goes on in the conversation host after its tab closed counts as open
 * (src/agent-host/alive.js, src/host.js openAnywhere): the host's state file names it; a link to it opens its tab
 * again here at once, for each of the three agents; its supervisor is open in stewardsOf(); and the chat pages' Claude
 * Code and Codex sources open one this window never listed. With agentTower.chat.runInBackground off, or once the host
 * has let go of it, it is not open, and a link goes the way it went before.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');
const { fakePid } = require('../lib/fake-pids');

const CC = 'c1a0d000-1111-4222-8333-4444aaaa0001';
const CX = '01a20000-0000-7000-8000-0000aaaa0002';
const OC = 'ses_0000aaaa0003AliveQ';

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createAlive } = require(path.join(root, 'src', 'agent-host', 'alive.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));

  /* A state.json of a host instance under `instances`, as src/agent-host/state.js writes it. */
  const writeState = (instances, name, { pid, startedAt, conversations }) => {
    const d = path.join(instances, name);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'state.json'), JSON.stringify({ format: 1, instanceId: name, pid, version: '0', protocol: 1, startedAt, at: startedAt, conversations }));
  };
  const row = (engine, id, state = 'stopped', extra = {}) => ({ [`${engine}:${id}`]: { engine, id, state, title: `T ${id.slice(-4)}`, cwd: '/w', attached: 0, lastActiveAt: 5, ...extra } });

  /* ── The host's state file: the live instance's conversations, each agent's ── */
  {
    const instances = tmp('alive-instances');
    /* The newest instance's process is gone; the older one runs (this process stands in for it). */
    writeState(instances, 'gone', { pid: fakePid(1), startedAt: 200, conversations: row('claude', 'c1a0d000-1111-4222-8333-4444aaaa9999', 'working') });
    writeState(instances, 'live', { pid: process.pid, startedAt: 100, conversations: { ...row('claude', CC, 'working'), ...row('codex', CX, 'waiting', { waitingFor: { kind: 'permission', tool: 'Bash' } }), ...row('opencode', OC, 'background', { lastReplyAt: 9 }) } });
    let t = 1000;
    const a = createAlive({ instancesDir: instances, now: () => t });
    eq([a.has('claude-code', CC), a.has('codex', CX), a.has('opencode', OC), a.has('opencode-plus', OC), a.has('codex', CC), a.has('claude-code', 'c1a0d000-1111-4222-8333-4444aaaa9999')],
      [true, true, true, true, false, false],
      "the live instance's conversations are open, OpenCode's under either of its ids, each only under its own agent; a gone instance's are not");
    eq([a.engineOf(CC), a.engineOf(CX), a.engineOf(OC), a.engineOf('nobody')], ['claude', 'codex', 'opencode', ''], 'engineOf() names the engine the host has each one open in');
    eq(a.list().map((r) => [r.engine, r.state, r.title, r.waitingFor || null, r.lastReplyAt || 0]).sort(),
      [['claude', 'working', 'T 0001', null, 0], ['codex', 'waiting', 'T 0002', { kind: 'permission', tool: 'Bash' }, 0], ['opencode', 'background', 'T iveQ', null, 9]],
      'list() gives what each one does, its title and its wait');
    writeState(instances, 'live', { pid: process.pid, startedAt: 100, conversations: {} });
    eq(a.has('claude-code', CC), true, 'the file is read again only after everyMs');
    t += 5000;
    eq(a.has('claude-code', CC), false, 'and once the host lets go of a conversation, it is not open');
    writeState(instances, 'live', { pid: process.pid, startedAt: 100, conversations: row('claude', CC, 'working') });
    eq([a.has('claude-code', CC), a.has('claude-code', CC, true), a.has('claude-code', CC)], [false, true, true],
      'asked for a fresh reading, it reads the file now: a conversation the host began to hold since the last reading is open');
  }

  /* The core with a conversation host whose state file names `conversations`. */
  const withHost = (conversations, config = {}, more = {}) => {
    const base = tmp('alive-home');
    const was = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    writeState(dirs(base).instances, 'live', { pid: process.pid, startedAt: 100, conversations });
    const b = boot(root, tmp, { config, ...more });
    /* The conversations are in this window's folder, so that a link opens them here (src/views.js homeOf). */
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file('/w'), name: 'w', index: 0 }];
    return { b, close() { b.close(); if (was === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = was; } };
  };

  /* ── A supervisor whose agent goes on with no window showing it is open in stewardsOf() ── */
  for (const [engine, sourceId, id, name] of [['claude', 'claude-code', CC, 'Claude Code'], ['codex', 'codex', CX, 'Codex'], ['opencode', 'opencode', OC, 'OpenCode']]) {
    const h = withHost(row(engine, id, 'stopped'), {}, { views: false });
    h.b.api.registerSource({ protocol: 1, id: 'keeper', label: 'K', features: ['stewardList'],
      stewardsOf: () => [{ sourceId, sessionId: id, title: 'Lead', lead: true }], onDidChangeStewards: () => ({ dispose() {} }) });
    eq(h.b.api.stewardsOf('claude-code', 'c1a0d000-1111-4222-8333-4444aaaa7777').map((s) => [s.sessionId, s.open]), [[id, true]],
      `${name}: a supervisor that no window shows while its agent goes on in the host is open`);
    h.close();
  }
  {
    const h = withHost(row('claude', CC, 'stopped'), { 'agentTower.chat.runInBackground': false }, { views: false });
    h.b.api.registerSource({ protocol: 1, id: 'keeper', label: 'K', features: ['stewardList'],
      stewardsOf: () => [{ sourceId: 'claude-code', sessionId: CC, title: 'Lead', lead: true }], onDidChangeStewards: () => ({ dispose() {} }) });
    eq(h.b.api.stewardsOf('codex', CX).map((s) => s.open), [false],
      'with agentTower.chat.runInBackground off the host is not counted: closing a tab stops its agent then');
    h.close();
  }

  /* ── A link to one whose agent goes on with no window showing it opens its tab here at once ── */
  const viewOptions = { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 3000, attentionMs: 20 };
  for (const [engine, sourceId, id, name] of [['claude', 'claude-code', CC, 'Claude Code'], ['codex', 'codex', CX, 'Codex'], ['opencode', 'opencode', OC, 'OpenCode']]) {
    const h = withHost(row(engine, id, 'working'), {}, { viewOptions });
    const revealed = [], here = [];
    h.b.api.registerSource({ protocol: 1, id: sourceId, label: sourceId, features: ['openHere'], listConversations: async () => [],
      reveal: async (x) => { revealed.push(x); return false; }, openHere: async (x, r) => { here.push([x, r.title]); return true; } });
    await wait(60);
    const at = Date.now();
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId, sessionId: id, title: 'Alive', cwd: '/w' });
    const took = Date.now() - at;
    let asked = [];
    try { asked = fs.readdirSync(path.join(h.b.home, 'open')); } catch (_) { asked = []; }
    const nowhere = h.b.control.state.said.filter((m) => /not open in any/.test(m.message));
    eq([here, revealed, asked, nowhere.length, took < 1500], [[[id, 'Alive']], [], [], 0, true],
      `${name}: a link to a conversation whose agent goes on in the host opens it here at once, asking no other window and saying nothing`);
    /* So does a supervisor's label or badge for its lead (onlyOpen), which opens nothing here only for one that is open
       nowhere (46b-open-elsewhere.js). */
    here.length = 0;
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId, sessionId: id, title: 'Alive', cwd: '/w', onlyOpen: true });
    eq([here, h.b.control.state.said.filter((m) => /not open in any/.test(m.message)).length], [[[id, 'Alive']], 0],
      `${name}: a supervisor's label for a lead whose agent goes on in the host with no window opens it here at once`);
    h.close();
  }
  /* ── This window's own entry still listing the tab it closed a moment ago, or a stale reading of the entries, is no
     reason to ask the other windows first; another window that shows it is ── */
  {
    const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
    const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
    const h = withHost(row('opencode', OC, 'working'), {}, { viewOptions: { ...viewOptions, openWaitMs: 300 } });
    const planDir = tmp('alive-entries');
    const entry = (pid, sessions) => windowEntries.publisher(planDir, () => ({ name: 'w', sessions }), { pid, domain: ownDomain() })();
    const revealed = [], here = [];
    const asked = () => { try { return fs.readdirSync(path.join(h.b.home, 'open')); } catch (_) { return []; } };
    /* This window's entry lists the conversation while its tab is open, and the core reads the entries then. */
    entry(process.pid, [OC]);
    h.b.api.registerSource({ protocol: 1, id: 'opencode', label: 'OpenCode', features: ['openHere'], planDir: () => planDir, listConversations: async () => [],
      reveal: async (x) => { revealed.push(x); return false; }, openHere: async (x) => { here.push(x); return true; } });
    await wait(60);
    /* Its tab closes, and the entry says so at once. */
    entry(process.pid, []);
    let at = Date.now();
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId: 'opencode', sessionId: OC, title: 'Alive', cwd: '/w' });
    eq([here, asked(), Date.now() - at < 250], [[OC], [], true],
      'a link right after this window closed its tab opens it here at once, though the entries the core read a moment before still list that tab');
    entry(process.pid, [OC]);
    here.length = 0;
    at = Date.now();
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId: 'opencode', sessionId: OC, title: 'Alive', cwd: '/w' });
    eq([here, asked(), Date.now() - at < 250], [[OC], [], true], "and this window's own entry listing it does not count: its tabs are looked at as they are now");
    entry(process.ppid, [OC]);
    here.length = 0;
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId: 'opencode', sessionId: OC, title: 'Alive', cwd: '/w' });
    for (let i = 0; i < 50 && !here.length; i++) await wait(20);
    eq(asked().length > 0, true, 'one another window shows is asked of that window first');
    /* The log says why a link went the slow way, for a window that took seconds to open one. */
    const why = (id) => h.b.control.state.log.filter((l) => l.includes(`open opencode/${id}: not opened here at once, as `)).map((l) => l.replace(/^.*, as /, ''));
    eq(why(OC), ['another VS Code window shows it'], 'and the log says that is why it did not open here at once');
    here.length = 0;
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId: 'opencode', sessionId: 'ses_0000aaaa0004NotHeld', title: 'Gone', cwd: '/w' });
    for (let i = 0; i < 50 && !here.length; i++) await wait(20);
    eq(why('ses_0000aaaa0004NotHeld'), ['the conversation host does not hold it'], 'for one the host does not hold, the log says so');
    eq(why(OC).length, 1, 'a link that opens its conversation here at once logs nothing of the kind');
    h.close();
  }
  /* ── A supervisor's model change to one whose agent goes on in the host goes to this window's source at once ── */
  for (const [engine, sourceId, id, name] of [['claude', 'claude-code', CC, 'Claude Code'], ['codex', 'codex', CX, 'Codex'], ['opencode', 'opencode', OC, 'OpenCode']]) {
    const h = withHost(row(engine, id, 'stopped'), {}, { viewOptions });
    const asked = [];
    h.b.api.registerSource({ protocol: 1, id: sourceId, label: name, features: ['setModel'], listConversations: async () => [],
      setModel: async (x, a) => { asked.push([x, a.model, a.shown]); return { outcome: 'set', reason: '', model: a.model, effort: '', label: a.model, from: { model: 'old', effort: '' } }; } });
    await wait(60);
    const at = Date.now();
    const r = await h.b.api.setModel({ sourceId, sessionId: id, model: 'new-model', by: { key: 'codex:lead', title: 'Lead' } });
    const took = Date.now() - at;
    let requests = [];
    try { requests = fs.readdirSync(path.join(h.b.home, 'open')); } catch (_) { requests = []; }
    eq([r.outcome, asked, requests, took < 1500], ['set', [[id, 'new-model', false]], [], true],
      `${name}: a supervisor's model change to a conversation whose agent goes on in the host with no window goes to this window's source at once, asking no other window`);
    h.close();
  }
  /* ── The same right after this window opened it without a page for a message and let go of it, its own entry still
     listing it: no reason to ask the other windows; another window that shows it is ── */
  {
    const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
    const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
    const h = withHost(row('opencode', OC, 'stopped'), {}, { viewOptions: { ...viewOptions, openWaitMs: 300, modelWaitMs: 300 } });
    const planDir = tmp('alive-model-entries');
    const entry = (pid, sessions) => windowEntries.publisher(planDir, () => ({ name: 'w', sessions }), { pid, domain: ownDomain() })();
    const asked = [];
    const requests = () => { try { return fs.readdirSync(path.join(h.b.home, 'open')); } catch (_) { return []; } };
    const change = () => h.b.api.setModel({ sourceId: 'opencode', sessionId: OC, model: 'new-model', by: { key: 'codex:lead', title: 'Lead' } });
    entry(process.pid, [OC]);
    h.b.api.registerSource({ protocol: 1, id: 'opencode', label: 'OpenCode', features: ['setModel'], planDir: () => planDir, listConversations: async () => [],
      setModel: async (x, a) => { asked.push([x, a.model, a.shown]); return { outcome: 'set', reason: '', model: a.model, effort: '', label: a.model, from: { model: 'old', effort: '' } }; } });
    await wait(60);
    const at = Date.now();
    const r = await change();
    eq([r.outcome, asked, requests(), Date.now() - at < 250], ['set', [[OC, 'new-model', false]], [], true],
      "a model change while this window's own entry still lists the conversation the host runs goes to this window's source at once, asking no other window");
    entry(process.ppid, [OC]);
    asked.length = 0;
    const r2 = await change();
    eq([r2.outcome, requests().length > 0], ['set', true], 'one another window shows is asked of that window first');
    h.close();
  }
  /* ── A link right after the host began to hold a conversation, the core's reading of its state taken a moment before
     that, opens it here at once too ── */
  {
    const h = withHost({}, {}, { viewOptions: { ...viewOptions, openWaitMs: 300 } });
    const here = [];
    const asked = () => { try { return fs.readdirSync(path.join(h.b.home, 'open')).length; } catch (_) { return 0; } };
    h.b.api.registerSource({ protocol: 1, id: 'opencode', label: 'OpenCode', features: ['openHere'], listConversations: async () => [],
      reveal: async () => false, openHere: async (x) => { here.push(x); return true; } });
    await wait(60);
    /* A link to one the host does not hold reads its state, and goes the slow way. */
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId: 'opencode', sessionId: 'ses_0000aaaa0005Other', title: 'Other', cwd: '/w' });
    const before = asked();
    here.length = 0;
    writeState(dirs(process.env.AGENT_TOWER_HOST_HOME).instances, 'live', { pid: process.pid, startedAt: 100, conversations: row('opencode', OC, 'working') });
    const at = Date.now();
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId: 'opencode', sessionId: OC, title: 'Alive', cwd: '/w' });
    eq([before > 0, here, asked() - before, Date.now() - at < 250], [true, [OC], 0, true],
      'a link to a conversation the host began to hold after the core last read its state opens it here at once, asking no other window');
    h.close();
  }
  {
    /* Not in the host: the other windows are asked first, then it opens here, or, when it cannot, that is said. */
    const h = withHost({}, {}, { viewOptions: { ...viewOptions, openWaitMs: 300 } });
    const revealed = [], here = [];
    h.b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['openHere'], listConversations: async () => [],
      reveal: async (x) => { revealed.push(x); return false; }, openHere: async (x) => { here.push(x); return false; } });
    await wait(60);
    await h.b.control.state.handlers['agentTower.openConversation']({ sourceId: 'codex', sessionId: CX, title: 'Gone', cwd: '/w' });
    const said = () => h.b.control.state.said.filter((m) => /not open in any/.test(m.message)).map((m) => m.message);
    for (let i = 0; i < 100 && !said().length; i++) await wait(20);
    eq([revealed, here, said()], [[CX], [CX], ['"Gone" is not open in any VS Code window on this machine.']],
      'one the host does not have open goes as before: this window looks, asks the others, tries here, and says it is open nowhere');
    h.close();
  }

  /* ── The supervisors in a window list one whose agent goes on in the host, open, with what it does ── */
  {
    const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
    const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
    let views = null;
    const SUP = '01a20000-0000-7000-8000-0000aaaa0010';
    const h = withHost({ ...row('claude', CC, 'working'), ...row('opencode', OC, 'waiting', { waitingFor: { kind: 'question' } }) },
      { 'agentTower.notifications.enabled': false },
      { views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    h.b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [{ sessionId: SUP, title: 'Codex supervisor', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' }],
      shows: (x) => x === SUP, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = h.b.api.onDidChangeAllConversations(() => {});
    await until(() => views && views._parts.supervisors().service() && views._parts.supervisors().service().sessions().length === 3);
    const svc = views._parts.supervisors().service();
    const got = svc.sessions().filter((c) => c.sessionId !== SUP).map((c) => [c.key, c.open, c.activity, c.title]).sort();
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    eq(got, [[keys.keyOf('claude-code', CC), true, 'working', 'T 0001'], [keys.keyOf('opencode', OC), true, 'waiting', 'T iveQ']].sort(),
      "a window's session table has the conversations whose agents go on in the host with no window showing them, open, with what the host says they do");
    const m = viewModule.model(svc, { sourceId: 'codex', sessionId: SUP });
    eq(m.groups.map((g) => [g.name, g.rows.map((r) => r.title)]).sort(), [['Claude Code', ['T 0001']], ['OpenCode', ['T iveQ']]],
      'and the Supervisor panel lists them for the supervisor in front, though no window shows them');
    listen.dispose();
    h.close();
  }

  /* ── An idle conversation only the host keeps after its tab closed: open for the leads and the list's room, but not
     listed in the Supervisor panel, where a ticked one counts as not open; a conversation the host runs a turn in
     is listed ── */
  {
    const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
    const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    let views = null;
    const SUP = '01a20000-0000-7000-8000-0000aaaa0040';
    const IDLE = 'c1a0d000-1111-4222-8333-4444aaaa0041';
    const h = withHost({ ...row('claude', CC, 'working'), ...row('claude', IDLE, 'stopped') },
      { 'agentTower.notifications.enabled': false },
      { views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    h.b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [{ sessionId: SUP, title: 'Codex supervisor', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' }],
      shows: (x) => x === SUP, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = h.b.api.onDidChangeAllConversations(() => {});
    await until(() => views && views._parts.supervisors().service() && views._parts.supervisors().service().sessions().length === 3);
    const svc = views._parts.supervisors().service();
    const idleKey = keys.keyOf('claude-code', IDLE), busyKey = keys.keyOf('claude-code', CC);
    const of = (k) => svc.sessions().find((c) => c.key === k) || {};
    eq([[of(idleKey).open, of(idleKey).onPanel], [of(busyKey).open, of(busyKey).onPanel]], [[true, false], [true, true]],
      "a window's session table keeps an idle one that only the host holds, as open for the leads but not on the panel; one running in the host is on it");
    const m = viewModule.model(Object.assign(Object.create(svc), { state: () => ({ table: { [keys.keyOf('codex', SUP)]: { manages: [idleKey], names: {}, all: false, since: {} } }, leads: {} }) }),
      { sourceId: 'codex', sessionId: SUP });
    eq([m.groups.map((g) => [g.name, g.rows.map((r) => r.title)]), m.closed], [[['Claude Code', ['T 0001']]], 1],
      'the Supervisor panel lists the one running in the host but not the idle one, which counts as not open when ticked');
    listen.dispose();
    h.close();
  }

  /* ── One that has had no message yet (state.json `empty`): left out while no window shows it; while a window shows it,
     a new conversation grouped under the window its folder is open in; the same when this window's own source lists it,
     untitled ── */
  for (const listedHere of [false, true]) {
    const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
    const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    let views = null;
    const SUP = '01a20000-0000-7000-8000-0000aaaa0030';
    const UNSHOWN = 'c1a0d000-1111-4222-8333-4444aaaa0031', SHOWN = 'c1a0d000-1111-4222-8333-4444aaaa0032';
    const h = withHost({ ...row('claude', CC, 'working'), ...row('claude', UNSHOWN, 'stopped', { title: '', empty: true }),
      ...row('claude', SHOWN, 'stopped', { title: '', empty: true, attached: 1, cwd: '/proj' }) },
    { 'agentTower.notifications.enabled': false },
    { views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    h.b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [{ sessionId: SUP, title: 'Codex supervisor', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' }],
      shows: (x) => x === SUP, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    if (listedHere) {
      h.b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['shows'],
        listConversations: async () => [{ sessionId: SHOWN, title: 'New conversation', cwd: '/proj', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' }],
        shows: (x) => x === SHOWN });
    }
    const listen = h.b.api.onDidChangeAllConversations(() => {});
    await until(() => views && views._parts.supervisors().service() && views._parts.supervisors().service().sessions().length === 3);
    const svc = views._parts.supervisors().service();
    const got = svc.sessions().filter((c) => c.sessionId !== SUP).map((c) => [c.sessionId, c.empty === true]).sort();
    eq(got, [[CC, false], [SHOWN, true]].sort(),
      `${listedHere ? 'listed here: ' : ''}a window's session table leaves out a conversation that has had no message while no window shows it, and marks one that a window shows as empty`);
    const shownBy = { pid: 4242, name: 'proj', folders: ['/proj'], sessions: [] };
    const m = viewModule.model(svc, { sourceId: 'codex', sessionId: SUP }, { windows: [shownBy] });
    eq(m.groups.map((g) => [g.name, g.rows.map((r) => r.title)]).sort(), [['Claude Code', ['T 0001']], ['proj', ['New conversation']]],
      `${listedHere ? 'listed here: ' : ''}the Supervisor panel calls the one a window shows New conversation, not its session id`);
    const named = viewModule.model(svc, { sourceId: 'codex', sessionId: SUP }, { windows: [{ ...shownBy, name: 'other', folders: ['/elsewhere'], sessions: [keys.keyOf('claude-code', SHOWN)] }] });
    eq(named.groups.map((g) => [g.name, g.rows.map((r) => r.title)]).sort(), [['Claude Code', ['T 0001']], ['other', ['New conversation']]],
      `${listedHere ? 'listed here: ' : ''}a window whose entry lists it groups it instead, whatever its folder`);
    listen.dispose();
    h.close();
  }

  /* ── The one a chat sidebar made ahead for its empty view, which the user has not started: left out of a window's
     session table, and so of the Supervisor panel's rows, its group's count, its Supervisor box and Select all, as the
     session list leaves it out, whether this window's source says it made it (madeAhead) or another window's entry
     beside the table names it (`ahead`); once it has had its first message, listed as any other ── */
  {
    const until = async (fn, n = 150) => { for (let i = 0; i < n && !fn(); i++) await wait(20); };
    const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
    const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
    let views = null;
    const SUP = '01a20000-0000-7000-8000-0000aaaa0040';
    const AHEAD = 'c1a0d000-1111-4222-8333-4444aaaa0041', TAB = 'c1a0d000-1111-4222-8333-4444aaaa0042', AWAY = 'c1a0d000-1111-4222-8333-4444aaaa0043';
    /* A conversation a window shows: with no message yet, or, `spoke`, after its first one. */
    const shown = (id, spoke = false) => row('claude', id, 'stopped', { attached: 1, ...(spoke ? {} : { title: '', empty: true }) });
    const h = withHost({ ...row('claude', CC, 'working'), ...shown(AHEAD), ...shown(TAB), ...shown(AWAY) },
      { 'agentTower.notifications.enabled': false },
      { views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const instances = dirs(process.env.AGENT_TOWER_HOST_HOME).instances;
    h.b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [{ sessionId: SUP, title: 'Codex supervisor', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' }],
      shows: (x) => x === SUP, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    /* This window's sidebar holds AHEAD for its empty view; a tab holds TAB, which the source lists. */
    let ahead = AHEAD;
    h.b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['shows', 'madeAhead'],
      listConversations: async () => [{ sessionId: TAB, title: 'New conversation', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' }],
      shows: (x) => x === AHEAD || x === TAB, madeAhead: (x) => x === ahead });
    const listen = h.b.api.onDidChangeAllConversations(() => {});
    await until(() => views && views._parts.supervisors().service());
    const sup = views._parts.supervisors(), svc = sup.service();
    /* Another window's sidebar holds AWAY. */
    const kAway = keys.keyOf('claude-code', AWAY);
    windowEntries.publisher(sup.dir, () => ({ name: 'Other window', folders: ['/w'], sessions: [], ahead: [kAway] }), { pid: process.ppid, domain: ownDomain() })();
    const ids = () => svc.sessions().map((c) => c.sessionId).sort();
    await until(() => { svc.refresh(); return ids().includes(TAB) && ids().includes(SUP); });
    eq(ids(), [CC, SUP, TAB].sort(),
      "a window's session table leaves out the conversation its sidebar made ahead for its empty view and the one another window's entry names so, and keeps a new one a tab shows");
    const m = viewModule.model(svc, { sourceId: 'codex', sessionId: SUP }, { windows: [] });
    const rows = m.groups.flatMap((g) => g.rows);
    /* What Select all ticks: the rows drawn, less the supervisors (view.js act). */
    eq([m.groups.map((g) => [g.name, g.rows.length]), rows.map((r) => r.title).sort(), rows.filter((r) => !r.supervisor).map((r) => keys.parse(r.key).sessionId).sort(),
      (m.choose ? m.choose.list : []).some((o) => [AHEAD, AWAY].includes((keys.parse(o.key) || {}).sessionId))],
    [[['Claude Code', 2]], ['New conversation', 'T 0001'], [CC, TAB].sort(), false],
    'so the Supervisor panel neither draws a row of either nor counts it in its group, Select all ticks neither, and its Supervisor box offers neither');
    /* Their first messages: this window's sidebar no longer holds AHEAD, and the host has both as spoken to. */
    ahead = '';
    writeState(instances, 'live', { pid: process.pid, startedAt: 100, conversations: { ...row('claude', CC, 'working'), ...shown(AHEAD, true), ...shown(TAB), ...shown(AWAY, true) } });
    await until(() => { svc.refresh(); return ids().includes(AHEAD) && ids().includes(AWAY); }, 300);
    eq(ids(), [AHEAD, AWAY, CC, SUP, TAB].sort(),
      'once each has had its first message it is listed: the sidebar no longer holds it, and an entry that still names it counts only while it has had none');
    const after = viewModule.model(svc, { sourceId: 'codex', sessionId: SUP }, { windows: [] });
    eq(after.groups.flatMap((g) => g.rows).map((r) => keys.parse(r.key).sessionId).sort(), [AHEAD, AWAY, CC, TAB].sort(), 'and the Supervisor panel draws a row of each');
    listen.dispose();
    h.close();
  }

  /* ── A title a source lists in full: the window's session table, and so the Supervisor panel's row, keeps it whole
     rather than as the windows' attention files keep it, cut to their length with no ellipsis ── */
  {
    const until = async (fn, n = 150) => { for (let i = 0; i < n && !fn(); i++) await wait(20); };
    const attention = require(path.join(root, 'src', 'attention.js'));
    const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
    let views = null;
    const SUP = '01a20000-0000-7000-8000-0000aaaa0050', LONG = '01a20000-0000-7000-8000-0000aaaa0051';
    const TITLE = Array.from({ length: 12 }, (_, i) => `part ${i + 1} of the export and budget work`).join(', ');
    /* A window shows it, as the host counts the windows attached to it. */
    const h = withHost(row('codex', LONG, 'working', { attached: 1 }), { 'agentTower.notifications.enabled': false },
      { views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    h.b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [{ sessionId: SUP, title: 'Codex supervisor', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' },
        { sessionId: LONG, title: TITLE, cwd: '/w', lastActiveAt: 1000, running: true, state: 'working', activity: 'working' }],
      shows: (x) => x === SUP, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = h.b.api.onDidChangeAllConversations(() => {});
    await until(() => views && views._parts.supervisors().service());
    const sup = views._parts.supervisors(), svc = sup.service();
    const reported = () => { try { return attention.readAll(path.join(path.dirname(sup.dir), attention.ATTENTION_DIR), Date.now()).merged.has(attention.keyOf('codex', LONG)); } catch (_) { return false; } };
    await until(() => { svc.refresh(); return reported() && svc.sessions().some((c) => c.sessionId === LONG); }, 300);
    const listed = svc.sessions().find((c) => c.sessionId === LONG) || {};
    const drawn = viewModule.model(svc, { sourceId: 'codex', sessionId: SUP }, { windows: [] }).groups.flatMap((g) => g.rows).find((r) => r.title.startsWith('part 1 '));
    eq([reported(), TITLE.length > 120, listed.title === TITLE, !!drawn && drawn.title === TITLE], [true, true, true, true],
      "a title longer than the attention files keep stays whole in the window's session table and on the Supervisor panel's row, once this window's attention file reports the conversation too");
    listen.dispose();
    h.close();
  }

  /* ── A supervisor's message reaches a conversation whose agent goes on in the host with no window, opening no tab ── */
  {
    const crypto = require('crypto');
    const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
    let views = null;
    const SUP = '01a20000-0000-7000-8000-0000aaaa0020';
    const h = withHost(row('opencode', OC, 'stopped'), { 'agentTower.notifications.enabled': false },
      { views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const order = [];
    h.b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [{ sessionId: SUP, title: 'Codex supervisor', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' }],
      shows: (x) => x === SUP, canDeliver: () => false, deliverAnswer: async () => ({ outcome: 'notReceived' }), madeRequest: () => true });
    const planDir = tmp('alive-relay-entries');
    h.b.api.registerSource({ protocol: 1, id: 'opencode', label: 'OpenCode', features: ['openHere', 'messages'], planDir: () => planDir, listConversations: async () => [],
      openHere: async (x) => { order.push(['openHere', x]); return true; }, canDeliver: (x) => x === OC,
      deliverAnswer: async (x, text) => { order.push(['deliver', x, text.split('\n').pop()]); return { outcome: 'submitted' }; }, madeRequest: () => false });
    const listen = h.b.api.onDidChangeAllConversations(() => {});
    await until(() => views && views._parts.supervisors().service() && views._parts.supervisors().service().sessions().filter((c) => c.sessionId === OC || c.sessionId === SUP).length === 2);
    const sup = views._parts.supervisors();
    const svc = sup.service();
    const f = views._parts.focus;
    f.sourceId = 'codex'; f.sessionId = SUP;
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    const target = keys.keyOf('opencode', OC);
    await sup.view().act({ type: 'tick', key: target, on: true });
    const id = crypto.randomUUID();
    fs.writeFileSync(path.join(svc.dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action: 'send', to: target, text: 'Run the tests.', at: Date.now(), seq: 1,
      steward: `codex:${SUP}`, term: svc.state().leads[target].term, caller: `codex:${SUP}`, via: 'tool',
      call: { tool: 'supervise_relay', text: 'Run the tests.', to: target, action: 'send', asked: false } }));
    await svc.take();
    await until(() => fs.existsSync(path.join(svc.dir, 'relay', `${id}.result.json`)));
    const answer = JSON.parse(fs.readFileSync(path.join(svc.dir, 'relay', `${id}.result.json`), 'utf8'));
    eq([answer.outcome, order.map((o) => o.slice(0, 2))], ['submitted', [['deliver', OC]]],
      "a supervisor's message, carried out in a window, reaches a conversation whose agent goes on in the host with no window, and no tab of the conversation opens");
    listen.dispose();
    h.close();
  }

  /* ── The chat pages' Claude Code and Codex sources open one this window never listed, as the host has it ── */
  {
    const { createEngineSource, AGENTS } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const opened = [];
    const base = {
      vscode: { workspace: { isTrusted: true }, window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } }, extensions: { getExtension: () => undefined }, Uri: { file: (f) => ({ fsPath: f }) } },
      backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
      manager: { has: () => false, snapshot: () => null, list: () => [], panelOf: () => null, onDidChange: () => ({ dispose() {} }) },
      open: async (x) => { opened.push(x); return true; },
      isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {},
    };
    const hostOf = { [CC]: 'claude', [CX]: 'codex' };
    for (const [engine, id, name] of [['claude', CC, 'Claude Code'], ['codex', CX, 'Codex']]) {
      const agent = AGENTS.find((a) => a.engine === engine);
      const without = createEngineSource(agent, base);
      const withHostDep = createEngineSource(agent, { ...base, hostEngine: (x) => hostOf[x] || '' });
      const a = await without.source.openHere(id);
      const b2 = await withHostDep.source.openHere(id);
      const other = await withHostDep.source.openHere(engine === 'claude' ? CX : CC);
      eq([a, b2, other], [false, true, false],
        `${name}: the source opens a conversation this window never listed when the host has it open as one of its agent's, and not another agent's`);
      for (const s of [without, withHostDep]) { try { s.dispose(); } catch (_) { /* gone */ } }
    }
    eq(opened, [CC, CX], 'each opened through the window, as a click on its row would');
  }
};
