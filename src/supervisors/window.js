// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in this window while Agent Plus keeps them. The window steps the move of the table on
 * (src/supervisors/migrate.js) as the machine's switch record allows, and once the supervisors part is no longer legacy
 * it runs the supervisors service (src/supervisors/service.js) with what only a window has: the session table it
 * builds from the core's list of every conversation (allConversations()) and the attention files of every window, and
 * the core's own calls for what a request does (deliver(), rename(), closeConversation(), resumeConversation(),
 * setModel(), answerDraft(), archive(), confirmRequest(), and a new conversation through its source's session actions).
 * It acts for the supervisors it shows: their requests, notices and switches. It also writes its window entry beside
 * the table (<dir>/windows/<pid>.json: its name, folders and the conversations it shows, by key), which the shared
 * Python reads to find the windows, and shows the Supervisor panel (src/supervisors/view.js).
 *
 * The conversation host will run the service itself (docs/protocol.md, "Supervisors in any agent"); then this window
 * keeps only the panel and the window's own calls.
 */
const fs = require('fs');
const path = require('path');
const sources = require('../sources');
const attention = require('../attention');
const { sharedHome } = require('../files');
const keys = require('./keys');
const migrate = require('./migrate');
const takeOver = require('../take-over');
const claudeData = require('../../chat/src/host/claude-data');
const service = require('./service');
const windowEntries = require('../../chat/src/shared/window-entries');

const CONTEXT = 'agentPlus.supervisorsKept';
const CLAUDE_CODE_PLUS = 'xnervwang.claude-code-plus';
const STEP_MS = 30000;
const PASS_MS = 3000;
const READY_MS = 60000;
const ACTION_MS = 60000;

const realPath = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };
const foldCase = process.platform === 'win32' || process.platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/*
 * deps: vscode, host (src/host.js: api(), registry, say, trusted(), closing()), showsHere(sourceId, sessionId),
 * front() -> { sourceId, sessionId } of the conversation in front, home (the shared folder), record (the switch record,
 * src/switch-record.js by default), view (true to show the panel), now().
 */
function create(deps) {
  const { vscode, host } = deps;
  const say = (l) => { try { host.say(l); } catch (_) { /* not logged */ } };
  const now = () => (deps.now ? deps.now() : Date.now());
  let record = deps.record;
  if (record === undefined) { try { record = require('../switch-record'); } catch (_) { record = null; } }
  const shared = deps.home || sharedHome();
  const mover = migrate.create({ record, shared, log: say, now: deps.now });
  const api = () => host.api || null;
  const subs = [];
  let svc = null, timer = 0, stepTimer = 0, watcher = null, publish = null, view = null, listening = null, closed = false;

  const parse = (key) => keys.parse(key);
  const showsKey = (key) => { const p = parse(key); return !!p && deps.showsHere(p.sourceId, p.sessionId) === true; };
  const folders = () => ((vscode.workspace.workspaceFolders || []).map((f) => f.uri && f.uri.fsPath).filter(Boolean));

  /* The session table: every conversation the core knows of, with what the windows report it doing. */
  const sessionsNow = () => {
    const out = new Map();
    let all = [];
    try { all = (api() && api().allConversations()) || []; } catch (_) { all = []; }
    let merged = new Map();
    try { merged = attention.readAll(path.join(shared, attention.ATTENTION_DIR), now()).merged; } catch (_) { merged = new Map(); }
    const add = (sourceId, sessionId, c, it) => {
      const key = keys.keyOf(sourceId, sessionId);
      if (!key) return;
      const had = out.get(key) || {};
      let plan = had.plan || '';
      if (!plan) { try { plan = (api() && api().planPathOf(sourceId, sessionId)) || ''; } catch (_) { plan = ''; } }
      const here = deps.showsHere(sourceId, sessionId) === true;
      const shownElsewhere = (() => { try { return typeof host.shownAnywhere === 'function' && host.shownAnywhere(sourceId, sessionId); } catch (_) { return false; } })();
      out.set(key, Object.assign(had, {
        key, sourceId, sessionId, label: (c && c.label) || (it && it.source) || had.label || keys.labelOf(key),
        title: (c && c.title) || (it && it.title) || had.title || '', cwd: (c && c.cwd) || (it && it.cwd) || had.cwd || '',
        activity: it ? it.activity : had.activity || 'stopped', running: true, waitingFor: it ? it.waitingFor : had.waitingFor || null,
        lastUserAt: Math.max(Number(had.lastUserAt) || 0, Number(it && it.lastUserAt) || 0),
        lastActiveAt: Math.max(Number(had.lastActiveAt) || 0, Number(c && (typeof c.lastActiveAt === 'number' ? c.lastActiveAt : Date.parse(c.lastActiveAt || ''))) || 0, Number(it && it.lastActiveAt) || 0),
        plan, open: here || shownElsewhere || !!(it && it.here) || had.open === true, here: here || had.here === true,
        supervises: (c && c.supervises === true) || had.supervises === true,
      }));
    };
    for (const c of all) if (c && typeof c.sourceId === 'string' && typeof c.sessionId === 'string') add(c.sourceId, c.sessionId, c, merged.get(attention.keyOf(c.sourceId, c.sessionId)));
    for (const it of merged.values()) add(it.sourceId, it.sessionId, null, it);
    return [...out.values()];
  };

  const target = (key) => { const p = parse(key); return p ? { sourceId: p.sourceId, sessionId: p.sessionId } : null; };
  const call = (name, arg, none) => {
    const a = api();
    if (!a || typeof a[name] !== 'function') return Promise.resolve(none);
    return Promise.resolve(a[name](arg)).catch((e) => Object.assign({}, none, { reason: String((e && e.message) || e).slice(0, 200) }));
  };
  const no = (reason) => ({ outcome: 'notReceived', reason });

  /* A new conversation of supervisor `asker`'s own agent, in this window, when its first folder is `folder`. */
  const open = async (asker, folder, text, { temp = false } = {}) => {
    const p = parse(asker);
    const first = folders()[0];
    if (!first || foldCase(realPath(first)) !== foldCase(realPath(folder))) {
      return { outcome: 'refused', reason: `the VS Code window that shows this supervisor does not have ${folder} as its first folder; open it there, or open that folder in this window first` };
    }
    const source = p ? host.registry.get(p.sourceId) : null;
    if (!source || !sources.supports(source, 'sessions')) return no(`${keys.labelOf(asker) || 'its agent'} cannot start a conversation in this window`);
    let r = null;
    try {
      r = await Promise.race([Promise.resolve(sources.call(source, 'runSessionAction', ['create', [], { where: 'tab' }], null)), sleep(ACTION_MS).then(() => null)]);
    } catch (_) { r = null; }
    const made = r && Array.isArray(r.results) ? r.results[0] : null;
    const sid = made && typeof made.sessionId === 'string' ? made.sessionId : '';
    if (!made || made.outcome !== 'done') return no((made && made.reason) || 'the new conversation was not started');
    if (!sid) return { outcome: 'uncertain', reason: 'a new conversation was started, but its id was not known' };
    const until = now() + READY_MS;
    while (now() < until && sources.call(source, 'canDeliver', [sid], false) !== true) await sleep(250);
    const d = await call('deliver', { sourceId: p.sourceId, sessionId: sid, text }, no('nothing in this window delivers it'));
    const out = { outcome: d.outcome, reason: d.reason || '', sessionId: sid, sessionKey: keys.keyOf(p.sourceId, sid) };
    if (temp) {
      let t = null;
      try { t = await api().addTemporary(p.sourceId, sid, { by: 'supervisor' }); } catch (e) { t = { ok: false, reason: String((e && e.message) || e) }; }
      out.temporary = !!(t && t.ok);
      if (!out.temporary) out.temporaryReason = (t && t.reason) || 'Agent Plus did not say why';
    }
    return out;
  };

  const archive = async (asker, list) => {
    const bySource = new Map();
    for (const k of list) { const p = parse(k); if (p) (bySource.get(p.sourceId) || bySource.set(p.sourceId, []).get(p.sourceId)).push(p.sessionId); }
    const out = [];
    for (const [sourceId, ids] of bySource) {
      const got = await call('archive', { sourceId, sessionIds: ids }, []);
      for (const r of Array.isArray(got) ? got : []) out.push({ sessionId: keys.keyOf(sourceId, r.sessionId) || r.sessionId, outcome: r.outcome, reason: r.reason || '' });
    }
    return out;
  };

  const start = () => {
    if (svc || closed) return;
    const dir = mover.dir;
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    svc = service.create({
      dir, pid: process.pid, now: deps.now, log: say, sessions: sessionsNow, actsFor: showsKey,
      deliver: (k, text) => call('deliver', Object.assign({}, target(k), { text }), no('nothing in this window delivers it')),
      rename: (k, title, by) => call('rename', Object.assign({}, target(k), { title, by: by.by, steward: by.steward }), { outcome: 'refused', reason: 'this window cannot rename it' }),
      close: (k, confirmed) => call('closeConversation', Object.assign({}, target(k), { confirmed }), { outcome: 'refused', reason: 'this window cannot close it' }),
      resume: (k, text) => {
        const c = svc.sessions().find((x) => x.key === k) || {};
        return call('resumeConversation', Object.assign({}, target(k), { text, title: c.title || '', cwd: c.cwd || '' }), { outcome: 'refused', reason: 'this window cannot open it', opened: false });
      },
      open, archive,
      setModel: (k, a) => call('setModel', Object.assign({}, target(k), a), { outcome: 'refused', reason: 'this window cannot change its model' }),
      draft: (k, row, text, from) => call('answerDraft', Object.assign({}, target(k), { row, text, from }), no('this window has no Answer view')),
      confirm: (...a) => { const x = api(); return x && typeof x.confirmRequest === 'function' ? x.confirmRequest(...a) : Promise.resolve(false); },
    });
    host.supervisors = { stewardsOf: (sourceId, sessionId) => svc.stewardsOf(keys.keyOf(sourceId, sessionId)),
      managedBy: (sourceId, sessionId) => svc.managedBy(keys.keyOf(sourceId, sessionId)), onDidChange: (fn) => svc.onDidChange(fn) };
    subs.push(svc.onDidChange(() => { if (typeof host.stewardsMoved === 'function') host.stewardsMoved(); if (view) view.paint(); }));
    try { listening = api() ? api().onDidChangeAllConversations(() => {}) : null; } catch (_) { listening = null; }
    publish = windowEntries.publisher(dir, () => ({ name: vscode.workspace.name || '', folders: folders(),
      sessions: (svc ? svc.sessions() : []).filter((c) => c.here).map((c) => c.key) }), { log: say });
    try { watcher = fs.watch(path.join(dir, 'relay'), () => { if (svc) svc.take().catch(() => {}); }); watcher.on('error', () => { watcher = null; }); } catch (_) { watcher = null; }
    const tick = async () => {
      if (!svc || closed) return;
      try { await svc.pass(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
      try { publish(); } catch (_) { /* written next pass */ }
      if (view) view.paint();
    };
    timer = setInterval(tick, PASS_MS);
    tick();
    Promise.resolve(vscode.commands.executeCommand('setContext', CONTEXT, true)).catch(() => {});
    say(`supervisors: Agent Plus keeps them, in ${dir}`);
  };

  /* Whether Claude Code Plus still has a part in the supervisors here: installed in this window, or its table on disk. */
  const oldKept = () => {
    try { if (vscode.extensions && vscode.extensions.getExtension(CLAUDE_CODE_PLUS)) return true; } catch (_) { return true; }
    try { const d = claudeData.folder(deps.env || process.env); return !!d && fs.existsSync(path.join(d, 'stewards.json')); } catch (_) { return true; }
  };
  const step = async () => {
    /* The table moves once the user turned the take-over on (src/take-over.js); where Claude Code Plus has no part in
       it, there is nothing to take over and the supervisors are Agent Plus's as the switch record allows. */
    if (closed || !host.trusted() || (!takeOver.allowed(vscode) && oldKept())) return;
    let state = 'legacy';
    try { state = await mover.step(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
    if (state !== 'legacy' && state !== 'migrating') start();
  };
  stepTimer = setInterval(step, STEP_MS);
  if (vscode.workspace && typeof vscode.workspace.onDidChangeConfiguration === 'function') {
    try { subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (takeOver.affects(e)) step(); })); } catch (_) { /* the timer steps */ }
  }
  step();
  if (record && typeof record.watch === 'function') { try { subs.push(record.watch(() => step())); } catch (_) { /* the timer steps */ } }
  if (deps.view !== false) {
    try {
      view = require('./view').create({ vscode, host, front: deps.front, service: () => svc, kept: () => !!svc, say });
      subs.push(view);
    } catch (e) { say(`supervisor panel: ${(e && e.message) || e}`); }
  }

  return {
    service: () => svc,
    mover,
    view: () => view,
    dispose() {
      closed = true;
      clearInterval(timer);
      clearInterval(stepTimer);
      if (watcher) { try { watcher.close(); } catch (_) { /* closed */ } }
      if (listening) { try { listening.dispose(); } catch (_) { /* gone */ } }
      if (svc) { svc.dispose(); try { windowEntries.withdraw(svc.dir); } catch (_) { /* gone */ } }
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      if (host.supervisors) host.supervisors = null;
    },
  };
}

module.exports = { create, CONTEXT };
