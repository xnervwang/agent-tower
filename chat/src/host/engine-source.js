// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Plus sources (docs/protocol.md) for the Claude Code and Codex conversations these chat pages run, registered
 * as 'claude-code' and 'codex' when no extension of that agent registers one itself (Claude Code Plus, Codex Plus):
 * two sources under one id would be refused, and that agent's own extension knows its conversations better.
 *
 *   conversations  the ones of this engine open in this window (deps.manager), as the OpenCode source gives its own
 *   session list   the engine's conversations (backend.listSessions(), rows whose `engine` is this one) in the
 *                  window's folders, with the state of those open here; open, create, rename and delete
 *   tabs           a chat tab's resource names its conversation (deps.sessionOfUri); a tab is this source's when the
 *                  backend says its conversation is this engine's
 *   focus          reported when the active tab becomes a chat tab of this engine's conversation
 *   plans          the work plan plugin's folder of that agent (Claude Code's configuration folder, Codex's
 *                  CODEX_HOME), under its present name or, while only that one exists, its earlier one
 *   answers        sent as a user message to a conversation open in this window, as the OpenCode source does; one
 *                  waiting for an approval or an answer to a form is refused
 *   messages       not offered: these pages give a Claude Code or Codex conversation no tools of their own to message
 *                  others, and only that agent's own extension can tell whether its conversation asked to
 *   logo           the agent's mark from its official extension (Claude Code's, Codex's), as Claude Code Plus and Codex
 *                  Plus give it; none while that extension is not installed, since Agent Plus ships neither
 *
 * When that agent's own extension is installed, its source is the one registered, and these pages offer it their part
 * instead (the core's offerChatPages(), chatPages() for that extension): the conversations shown in a chat tab of this
 * window, a message sent into one as the user's, bringing its tab to the front, and closing it. A message to a conversation waiting for an
 * approval or an answer is not sent, and says so with `waiting`; a tab whose conversation is working, waiting or running
 * background work is closed only when confirmed, and its refusal says which with `busy`.
 *
 * registerAll(deps) returns { dispose }. deps:
 *   vscode, core            VS Code's API and Agent Plus's agentPlus interface (registerSource and the rest)
 *   backend                 src/host/backend.js: listSessions(), onDidChangeSessions(fn),
 *                           engineOf(id), renameSession(id, title), deleteSession(id), canRename(id), engines()
 *   manager                 src/host/session-manager.js: has(id), snapshot(id), list(), panelOf(id), onDidChange
 *   open(id)                Promise<boolean>: opens the conversation in a chat tab of this window
 *   closeTabs(id)           Promise: closes the chat tabs of the conversation in this window
 *   create(engine)          Promise of the new conversation's id, or ''
 *   isChatTab(tab), sessionOfUri(uri)   src/host/agentplus-source.js
 *   folders()               the window's folders as paths
 *   installed(extensionId)  whether that extension is installed
 *   log(line)
 * For the checks also: env, home, exists(path).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROTOCOL = 1;
const EXTENSION_ID = 'xnervwang.agent-plus';
/* The agents these pages run besides OpenCode: the engine's id, the source id, the label, the extension whose source
   would take the id, the work plan plugin's data folder under its present and earlier names, and where the logo is in
   the agent's official extension. */
const AGENTS = Object.freeze([
  { engine: 'claude', id: 'claude-code', label: 'Claude Code', extension: 'xnervwang.claude-code-plus',
    planDirs: ['agent-work-plan-claude-code-plus', 'agent-work-plan-claude-code-extras'],
    home: (env, home) => env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
    logo: { extension: 'anthropic.claude-code', light: 'resources/claude-logo.svg', dark: 'resources/claude-logo.svg' } },
  { engine: 'codex', id: 'codex', label: 'Codex', extension: 'xnervwang.codex-plus',
    planDirs: ['agent-work-plan-codex-plus', 'agent-work-plan-codex-extras'],
    home: (env, home) => env.CODEX_HOME || path.join(home, '.codex'),
    logo: { extension: 'openai.chatgpt', light: 'resources/blossom-black.svg', dark: 'resources/blossom-white.svg' } },
]);
const ACTIONS = Object.freeze({ open: Object.freeze(['tab']), create: Object.freeze(['tab']), rename: true, delete: true, close: false, own: Object.freeze([]) });
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;

function emitter() {
  const listeners = new Set();
  return {
    event(listener, thisArgs, disposables) {
      const fn = (v) => listener.call(thisArgs, v);
      listeners.add(fn);
      const d = { dispose: () => { listeners.delete(fn); } };
      if (Array.isArray(disposables)) disposables.push(d);
      return d;
    },
    fire(v) { for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the others still run */ } } },
    dispose() { listeners.clear(); },
  };
}

/* Whether `dir` is `folder` or below it, with Windows paths compared without case. */
function within(dir, folder, platform = process.platform) {
  if (!dir || !folder) return false;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const norm = (p) => {
    let s = P.normalize(String(p)).replace(/[\\/]+$/, '');
    if (platform === 'win32') s = s.replace(/\//g, '\\').toLowerCase();
    return s;
  };
  const d = norm(dir), f = norm(folder), sep = platform === 'win32' ? '\\' : '/';
  return !!f && (d === f || d.startsWith(f + sep));
}

/* What Agent Plus reads of a conversation open here: `state` for its builds that read only that, `activity`, and a
   wait's reason. */
function toConversation(s) {
  const activity = ['working', 'waiting', 'background'].includes(s.activity) ? s.activity : 'stopped';
  const out = {
    sessionId: s.sessionId,
    title: String(s.title || 'New conversation').slice(0, 200),
    cwd: s.cwd || '',
    state: activity === 'waiting' ? 'prompt' : activity === 'working' ? 'working' : s.unseen ? 'unread' : 'idle',
    activity,
    unseen: !!s.unseen,
    running: s.running !== false,
    lastActiveAt: s.lastActiveAt || 0,
  };
  if (s.lastUserAt > 0) out.lastUserAt = s.lastUserAt;
  if (s.lastReplyAt > 0) out.lastReplyAt = s.lastReplyAt;
  if (s.lastTurnByUser === false) out.lastTurnByUser = false;
  if (activity === 'waiting') {
    const w = s.waitingFor || {};
    const tool = typeof w.tool === 'string' ? w.tool.slice(0, 80) : '';
    out.waitingFor = w.kind === 'question' || w.kind === 'heldMessage' ? { kind: w.kind } : tool ? { kind: 'permission', tool } : { kind: 'permission' };
  }
  return out;
}

/* Why a message cannot go to conversation `s` now, or ''. */
function busyReason(s) {
  if (!s || s.activity !== 'waiting') return '';
  const w = s.waitingFor || {};
  if (w.kind === 'heldMessage') return '';
  if (w.kind === 'question') return 'a question in its window is waiting for an answer';
  const tool = typeof w.tool === 'string' ? w.tool.slice(0, 80) : '';
  return tool ? `${tool} is waiting for approval in its window` : 'a tool is waiting for approval in its window';
}

/* A row of backend.listSessions() as a Session of the session list, with the state of the conversation open here. */
function toSession(row, here) {
  const out = {
    sessionId: String(row.id),
    title: String((here && here.named && here.title) || row.title || 'New conversation').slice(0, 500),
    cwd: String(row.cwd || ''),
    createdAt: Number(row.createdAt) || 0,
    lastActiveAt: Math.max(Number(row.lastActiveAt) || 0, (here && Number(here.lastActiveAt)) || 0),
    kind: 'user',
  };
  const lastUser = Math.max(Number(row.lastUserAt) || 0, (here && Number(here.lastUserAt)) || 0);
  const lastReply = Math.max(Number(row.lastReplyAt) || 0, (here && Number(here.lastReplyAt)) || 0);
  if (lastUser) out.lastUserAt = lastUser;
  if (lastReply) out.lastReplyAt = lastReply;
  if (here) {
    const c = toConversation(here);
    out.activity = c.activity;
    out.running = true;
    if (c.waitingFor) out.waitingFor = c.waitingFor;
    if (here.unseen) out.unseen = true;
  } else if (row.status === 'working' || row.status === 'waiting') {
    /* Another process runs it: the engine's list says so, and this window cannot drive it. */
    out.activity = row.status === 'waiting' ? 'waiting' : 'working';
    if (row.waitingFor && row.waitingFor.kind) out.waitingFor = { kind: row.waitingFor.kind === 'question' ? 'question' : 'permission' };
  } else {
    out.activity = 'stopped';
    out.running = false;
  }
  return out;
}

/* The source of one agent's conversations. */
/* The agent's logo as { light, dark } file Uris, or null when its extension or either file is missing. */
function logoOf(agent, vscode, exists) {
  try {
    const ext = vscode.extensions.getExtension(agent.logo.extension);
    const dir = ext && (ext.extensionPath || (ext.extensionUri && ext.extensionUri.fsPath));
    if (!dir) return null;
    const light = path.join(dir, ...agent.logo.light.split('/'));
    const dark = path.join(dir, ...agent.logo.dark.split('/'));
    return exists(light) && exists(dark) ? { light: vscode.Uri.file(light), dark: vscode.Uri.file(dark) } : null;
  } catch (_) { return null; }
}

function createEngineSource(agent, deps) {
  const log = (line) => { try { if (deps.log) deps.log(`${agent.label} source: ${line}`); } catch (_) { /* not logged */ } };
  const vscode = deps.vscode;
  const env = deps.env || process.env;
  const home = deps.home || os.homedir();
  const exists = deps.exists || ((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
  const focused = emitter(), conversationsChanged = emitter(), sessionsChanged = emitter();
  const subs = [];

  const mine = (id) => { try { return !!id && deps.backend.engineOf(id) === agent.engine; } catch (_) { return false; } };
  const snapshotOf = (id) => { try { return deps.manager.has(id) ? deps.manager.snapshot(id) : null; } catch (_) { return null; } };
  const trusted = () => { try { return !vscode || !vscode.workspace || vscode.workspace.isTrusted !== false; } catch (_) { return false; } };
  const activeTab = () => {
    try { const g = vscode.window.tabGroups.activeTabGroup; return g ? g.activeTab : undefined; } catch (_) { return undefined; }
  };
  const tabSession = (tab) => {
    try { return tab && deps.isChatTab(tab) ? deps.sessionOfUri(tab.input.uri) || '' : null; } catch (_) { return null; }
  };

  /* The plan folder: the present name when it exists, else the earlier one when only that exists, else the present
     one, which the core watches once it appears. */
  const planDir = () => {
    const root = path.join(agent.home(env, home), 'plugins', 'data');
    const found = agent.planDirs.map((n) => path.join(root, n)).find(exists);
    return found || path.join(root, agent.planDirs[0]);
  };

  const open = () => deps.manager.list().filter((s) => mine(s.sessionId));

  async function deliver(sessionId, text) {
    if (!trusted()) return { outcome: 'notReceived', reason: 'the workspace is not trusted' };
    if (!mine(sessionId) || !deps.manager.has(sessionId)) return { outcome: 'notReceived', reason: 'the conversation is not open in this window' };
    const busy = busyReason(snapshotOf(sessionId));
    if (busy) return { outcome: 'notReceived', reason: busy, waiting: true };
    try {
      deps.manager.send(sessionId, String(text));
      return { outcome: 'submitted' };
    } catch (e) {
      return { outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) };
    }
  }

  async function listSessions(args = {}) {
    const folders = Array.isArray(args.folders) && args.folders.length ? args.folders : (deps.folders ? deps.folders() : []);
    const rows = await deps.backend.listSessions();
    const sessions = (Array.isArray(rows) ? rows : [])
      /* A row's engine is the one the backend learned with the list; the rows it hands on may leave `engine` out. */
      .filter((r) => r && SESSION_ID.test(String(r.id || '')) && (r.engine || deps.backend.engineOf(r.id)) === agent.engine)
      .filter((r) => !folders.length || folders.some((f) => within(r.cwd, f)))
      .map((r) => toSession(r, snapshotOf(r.id)));
    /* A conversation open here that the engine's list does not have yet, such as a new one before its first message. */
    for (const s of open()) {
      if (sessions.some((x) => x.sessionId === s.sessionId)) continue;
      if (folders.length && !folders.some((f) => within(s.cwd, f))) continue;
      sessions.push(toSession({ id: s.sessionId, title: s.title, cwd: s.cwd, createdAt: s.lastActiveAt }, s));
    }
    return { sessions, cursor: null };
  }

  async function runOne(action, id, args) {
    try {
      if (action === 'open') {
        if (!mine(id)) return { sessionId: id, outcome: 'refused', reason: `this is not a ${agent.label} conversation` };
        return { sessionId: id, outcome: (await deps.open(id)) === true ? 'done' : 'failed', reason: '' };
      }
      if (action === 'rename') {
        const title = String((args && args.title) || '').replace(/\s+/g, ' ').trim();
        if (!title) return { sessionId: id, outcome: 'refused', reason: 'the title is empty' };
        await deps.backend.renameSession(id, title);
        return { sessionId: id, outcome: 'done', reason: '' };
      }
      if (action === 'delete') {
        if (deps.manager.has(id)) return { sessionId: id, outcome: 'refused', reason: 'it is open in this window' };
        const snap = await listSessions({ folders: [] }).then((r) => r.sessions.find((s) => s.sessionId === id), () => null);
        if (snap && (snap.activity === 'working' || snap.activity === 'waiting')) return { sessionId: id, outcome: 'refused', reason: 'it is running in another process' };
        await deps.backend.deleteSession(id);
        return { sessionId: id, outcome: 'done', reason: '' };
      }
      return { sessionId: id, outcome: 'refused', reason: `${action} is not an action of this source` };
    } catch (e) {
      return { sessionId: id, outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) };
    }
  }

  async function runSessionAction(action, sessionIds, args) {
    if (!trusted()) return { results: (sessionIds || []).map((id) => ({ sessionId: id, outcome: 'refused', reason: 'the workspace is not trusted' })) };
    if (action === 'create') {
      try {
        const id = await deps.create(agent.engine);
        return { results: [{ sessionId: typeof id === 'string' ? id : '', outcome: 'done', reason: '' }] };
      } catch (e) {
        return { results: [{ sessionId: '', outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) }] };
      }
    }
    const results = [];
    for (const id of Array.isArray(sessionIds) ? sessionIds : []) results.push(await runOne(action, String(id), args || {}));
    return { results };
  }

  /* Closes the chat tab of a conversation shown here; one that is working, waiting or running background work only when
     `confirmed`. */
  async function closeTab(sessionId, { confirmed = false } = {}) {
    if (!trusted()) return { outcome: 'notReceived', reason: 'the workspace is not trusted' };
    if (!source.shows(sessionId)) return { outcome: 'notReceived', reason: 'no chat tab in this window shows the conversation' };
    const s = snapshotOf(sessionId) || {};
    const busy = s.activity === 'background' ? 'running background work' : s.activity === 'waiting' ? 'waiting for an answer' : s.activity === 'working' ? 'working' : '';
    if (busy && !confirmed) return { outcome: 'refused', reason: `it is ${busy}`, busy };
    if (typeof deps.closeTabs !== 'function') return { outcome: 'notReceived', reason: 'this window cannot close a chat tab' };
    try { await deps.closeTabs(sessionId); } catch (e) { return { outcome: 'uncertain', reason: 'closing the tab failed: ' + String((e && e.message) || e).slice(0, 200) }; }
    return { outcome: 'submitted', reason: '' };
  }

  const source = {
    protocol: PROTOCOL,
    features: Object.freeze(['sessions', 'shows', 'openHere']),
    id: agent.id,
    label: agent.label,
    extensionId: EXTENSION_ID,
    get logo() { return logoOf(agent, vscode, exists); },
    planDir,
    planPath: (sessionId) => (typeof sessionId === 'string' && SESSION_ID.test(sessionId) ? path.join(planDir(), `${sessionId}.json`) : null),
    onDidFocus: focused.event,
    onDidChangeConversations: conversationsChanged.event,
    onDidChangeSessions: sessionsChanged.event,
    sessionActions: ACTIONS,

    /* This source's own conversations only: a chat tab of another engine's is another source's. */
    sessionForTab(tab) {
      const id = tabSession(tab);
      if (id === null) return null;
      return id && mine(id) ? id : null;
    },
    isFocused(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return false;
      return tabSession(activeTab()) === sessionId && mine(sessionId);
    },
    async listConversations() { return open().map(toConversation); },
    reveal(sessionId) {
      const p = mine(sessionId) && deps.manager.panelOf ? deps.manager.panelOf(sessionId) : null;
      if (!p) return Promise.resolve(false);
      try { p.reveal(p.viewColumn); return Promise.resolve(true); } catch (_) { return Promise.resolve(false); }
    },
    shows: (sessionId) => mine(sessionId) && !!(deps.manager.panelOf && deps.manager.panelOf(sessionId)),
    openHere(sessionId) {
      if (!trusted() || !mine(sessionId)) return Promise.resolve(false);
      return Promise.resolve().then(() => deps.open(sessionId)).then((r) => r === true, () => false);
    },
    canDeliver: (sessionId) => trusted() && mine(sessionId) && deps.manager.has(sessionId),
    deliverAnswer: (sessionId, text) => deliver(sessionId, text).then(({ waiting, ...r }) => r),
    listSessions: (args) => listSessions(args).catch((e) => { log(`listing failed: ${(e && e.message) || e}`); return { sessions: [], cursor: null }; }),
    runSessionAction: (action, ids, args) => runSessionAction(action, ids, args).catch((e) => ({ results: (ids || []).map((id) => ({ sessionId: id, outcome: 'failed', reason: String((e && e.message) || e) })) })),
  };

  /* Change events: the engine's list, and the conversations open here. */
  if (deps.backend && typeof deps.backend.onDidChangeSessions === 'function') {
    subs.push(deps.backend.onDidChangeSessions((e) => { if (!e || !e.sessionId || mine(e.sessionId)) sessionsChanged.fire(); }));
  }
  if (deps.manager && typeof deps.manager.onDidChange === 'function') {
    subs.push(deps.manager.onDidChange((e) => {
      if (e && e.sessionId && !mine(e.sessionId)) return;
      conversationsChanged.fire();
      sessionsChanged.fire();
    }));
  }
  /* Focus: the active tab becoming a chat tab of one of this source's conversations. */
  let front = '';
  const refocus = () => {
    const id = tabSession(activeTab());
    const next = id && mine(id) ? id : '';
    if (next && next !== front) focused.fire({ sessionId: next });
    front = next;
  };
  try {
    if (vscode && vscode.window && vscode.window.tabGroups) {
      if (typeof vscode.window.tabGroups.onDidChangeTabs === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabs(refocus));
      if (typeof vscode.window.tabGroups.onDidChangeTabGroups === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabGroups(refocus));
    }
  } catch (_) { /* no tab events: the core still asks isFocused() */ }

  /* What the core hands the agent's own extension when that extension keeps the source (chatPages()). */
  const chatPages = {
    sessions: () => open().map((s) => s.sessionId).filter((id) => source.shows(id)),
    shows: (sessionId) => trusted() && source.shows(sessionId),
    reveal: (sessionId) => source.reveal(sessionId),
    deliver: (sessionId, text) => deliver(sessionId, text),
    close: (sessionId, opts) => closeTab(sessionId, opts || {}),
    onDidChange: conversationsChanged.event,
  };

  return {
    source,
    chatPages,
    refocus,
    dispose() {
      for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } }
      focused.dispose(); conversationsChanged.dispose(); sessionsChanged.dispose();
    },
  };
}

/* Registers a source for each agent whose own extension is not installed. Never throws. */
function registerAll(deps) {
  const made = [];
  const log = (line) => { try { if (deps && deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const core = deps && deps.core;
  if (!core || typeof core.registerSource !== 'function') return { dispose() {} };
  for (const agent of AGENTS) {
    try {
      if (deps.installed && deps.installed(agent.extension)) {
        if (typeof core.offerChatPages !== 'function') { log(`${agent.label} source: left to ${agent.extension}`); continue; }
        const s = createEngineSource(agent, deps);
        let offered = null;
        try { offered = core.offerChatPages(agent.id, s.chatPages); } catch (e) { log(`${agent.label} chat tabs could not be offered: ${(e && e.message) || e}`); }
        if (offered) {
          log(`${agent.label} source: left to ${agent.extension}, which is offered the conversations of its chat tabs`);
          made.push({ s, registration: offered });
        } else s.dispose();
        continue;
      }
      const s = createEngineSource(agent, deps);
      let r;
      try { r = core.registerSource(s.source); } catch (e) { r = { accepted: false, code: 'failed', reason: String((e && e.message) || e) }; }
      if (r && r.accepted && r.registration) {
        log(`${agent.label} source: registered with Agent Plus as ${agent.id}`);
        made.push({ s, registration: r.registration });
      } else {
        log(`${agent.label} source: Agent Plus did not accept it (${(r && r.code) || 'failed'}): ${(r && r.reason) || ''}`);
        s.dispose();
      }
    } catch (e) {
      log(`${agent.label} source could not be made: ${(e && e.message) || e}`);
    }
  }
  return {
    dispose() {
      for (const m of made.splice(0)) {
        try { m.registration.dispose(); } catch (_) { /* gone */ }
        m.s.dispose();
      }
    },
  };
}

module.exports = { registerAll, createEngineSource, logoOf, toConversation, toSession, busyReason, within, AGENTS };
