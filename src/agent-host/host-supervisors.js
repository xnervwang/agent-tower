// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in the conversation host: the supervisors service (src/supervisors/service.js) with what the host has: its session table (moduleApi sessions(), with when each conversation's turn last ended from its events, src/supervisors/turn-ends.js), its conversations for what a request does, and
 * checks.js for whether a conversation made the request. The windows keep only the Supervisor panel and what only a
 * window can do, which the host asks of them (window actions): closing a tab, showing a conversation in a window, a
 * draft on a plan row, archiving, a temporary conversation.
 *
 * It acts for every supervisor whose agent runs in the host, whether or not a window shows it, so that a supervisor a
 * timer wakes with every window closed still moves the others on. What a request does here:
 *
 *   send, notices      the host's deliver(): not while the conversation waits for an approval or an answer
 *   rename             the engine renames it
 *   close              a busy conversation only when confirmed; the tab that shows it is closed, and the conversation goes
 *                      on in the host, its turn and background work too, until the host lets go of it as of any
 *                      conversation no window shows (host.js review)
 *   resume             the host opens it, unless it has it open already with no window showing it, and hands it the
 *                      message; a window whose first folder is its folder shows it
 *   open               a new conversation of the supervisor's agent in `folder`, started in the host and shown the same way
 *   model              a window that shows the conversation changes it as its chat tab does, and tells the user there;
 *                      with none, the host changes the conversation's own model and effort
 *   draft, archive     a window does them; with none open they are not received
 *
 * start() begins the passes (PASS_MS) and the relay folder's watch; stop() ends them, waits for what it carries out to
 * finish, and hands back what it took and had not started (src/supervisors/relay.js release()). The windows' panel
 * changes come as the module request 'supervisors.panel' { op, args }.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const keys = require('../supervisors/keys');
const service = require('../supervisors/service');
const { createTurnEnds } = require('../supervisors/turn-ends');
const { sharedHome } = require('../files');

const PASS_MS = 3000;
const SETTLE_MS = 30000;
const PANEL_OPS = Object.freeze(['tick', 'setSwitch', 'selectAll', 'clear', 'untickClosed', 'leadFromHere']);

const no = (reason) => ({ outcome: 'notReceived', reason });

/*
 * api: the host's moduleApi(); checks: checks.js; engines: the engines running in the host; shared (the shared folder,
 * whose supervisors/ holds the table); passMs, now(), log(line).
 */
function createHostSupervisors(api, deps) {
  const say = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* not logged */ } };
  const now = () => (deps.now ? deps.now() : Date.now());
  const engines = deps.engines || ['opencode'];
  const dir = path.join(deps.shared || sharedHome(), 'supervisors');
  let svc = null, running = false, passTimer = 0, watcher = null, disposed = false;
  /* When each conversation's turn last ended, which tells the notices of a turn that ran between two passes. */
  const ends = createTurnEnds({ onEvent: api.onEvent, now });

  const parse = (k) => keys.parse(k);
  const hostKey = (k) => { const p = parse(k); return p ? api.hostKeyOf(p.sourceId, p.sessionId) : ''; };
  const ours = (k) => { const p = parse(k); return !!p && engines.includes(api.engineOfSource(p.sourceId)); };
  const rowOf = (k) => (svc ? svc.sessions().find((c) => c.key === k) : null) || null;

  /* Shows a conversation in a window whose first folder is `folder`; none is needed. */
  const show = (sourceId, sessionId, folder) => api.windowAction('openHere', { sourceId, sessionId, folder }, {}).catch(() => null);

  async function close(k, confirmed) {
    const hk = hostKey(k), p = parse(k);
    const r = api.record(hk);
    if (!r) return { outcome: 'notShown', reason: 'it is not running in the conversation host' };
    if (!confirmed && (r.state === 'working' || r.state === 'waiting' || r.state === 'background')) {
      return { outcome: 'busy', reason: r.state === 'waiting' ? 'it is waiting for the user' : r.state === 'background' ? 'its background work still runs' : 'it is at work' };
    }
    await api.windowAction('close', { sourceId: p.sourceId, sessionId: p.sessionId, confirmed: true }, { key: hk }).catch(() => null);
    return { outcome: 'closed', reason: '' };
  }

  async function resume(k, text) {
    const hk = hostKey(k), p = parse(k);
    const had = api.record(hk);
    if (had && had.attached) return { outcome: 'alreadyOpen', reason: '', opened: false };
    let rec = had;
    if (!rec) {
      try { rec = await api.open(p.sessionId); } catch (e) { return { outcome: 'notOpened', reason: String((e && e.message) || e).slice(0, 200), opened: false }; }
    }
    const body = String(text || '');
    if (body) {
      const d = await api.deliver(rec.key, body);
      if (d.outcome !== 'submitted') return { outcome: 'notOpened', reason: `it opened, but the message was not received: ${d.reason || d.outcome}`, opened: true };
    }
    const row = rowOf(k);
    show(p.sourceId, p.sessionId, (row && row.cwd) || (api.record(rec.key) || {}).cwd || '');
    return { outcome: 'opened', reason: '', opened: true };
  }

  async function open(asker, folder, text, { temp = false } = {}) {
    const p = parse(asker);
    const engine = p ? api.engineOfSource(p.sourceId) : '';
    if (!engine || !engines.includes(engine)) return no(`${keys.labelOf(asker) || 'its agent'} does not run in the conversation host`);
    let isDir = false;
    try { isDir = fs.statSync(folder).isDirectory(); } catch (_) { isDir = false; }
    if (!isDir) return { outcome: 'refused', reason: `${folder} is not a folder on this machine` };
    let made;
    try { made = await api.create(folder, { engine }); } catch (e) { return no(`the new conversation was not started: ${String((e && e.message) || e).slice(0, 200)}`); }
    const sourceId = api.sourceIdOf(made.engine || engine);
    const d = await api.deliver(made.key, String(text || ''));
    const out = { outcome: d.outcome, reason: d.reason || '', sessionId: made.id, sessionKey: keys.keyOf(sourceId, made.id) };
    show(sourceId, made.id, folder);
    if (temp) {
      const t = await api.windowAction('temporary', { sourceId, sessionId: made.id }, { key: made.key }).catch(() => null);
      out.temporary = !!(t && t.ok === true);
      if (!out.temporary) out.temporaryReason = (t && t.outcome === 'noWindow') ? 'no VS Code window is open to keep it in its session list' : (t && t.reason) || 'Agent Tower did not say why';
    }
    return out;
  }

  async function draft(k, row, text, from) {
    const p = parse(k);
    const r = await api.windowAction('draft', { sourceId: p.sourceId, sessionId: p.sessionId, row, text, from }, { key: hostKey(k) });
    return r.outcome === 'noWindow' ? no('no VS Code window is open to show the draft') : r;
  }

  /* A window showing the conversation answers as src/set-model.js does; none does it when no window shows it. */
  async function setModel(k, a = {}) {
    const p = parse(k);
    const args = { sourceId: p.sourceId, sessionId: p.sessionId, model: String(a.model || ''), effort: String(a.effort || ''), by: a.by || {} };
    const r = await api.windowAction('setModel', args, { key: hostKey(k) }).catch(() => null);
    if (r && typeof r.outcome === 'string' && r.outcome !== 'noWindow' && r.outcome !== 'notHere') return r;
    return api.setModel(hostKey(k), a);
  }

  async function archive(asker, list) {
    const bySource = new Map();
    for (const k of list) { const p = parse(k); if (p) (bySource.get(p.sourceId) || bySource.set(p.sourceId, []).get(p.sourceId)).push(p.sessionId); }
    const out = [];
    for (const [sourceId, ids] of bySource) {
      const got = await api.windowAction('archive', { sourceId, sessionIds: ids }, {});
      const rows = Array.isArray(got) ? got : got && Array.isArray(got.results) ? got.results : null;
      if (!rows) { for (const id of ids) out.push({ sessionId: keys.keyOf(sourceId, id) || id, outcome: 'refused', reason: got && got.outcome === 'noWindow' ? 'no VS Code window is open to archive it' : (got && got.reason) || 'it was not archived' }); continue; }
      for (const r of rows) out.push({ sessionId: keys.keyOf(sourceId, r.sessionId) || r.sessionId, outcome: r.outcome, reason: r.reason || '' });
    }
    return out;
  }

  function make() {
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    return service.create({
      dir, pid: process.pid, now: deps.now, log: say,
      sessions: () => ends.annotate(api.sessions(), (r) => api.hostKeyOf(r.sourceId, r.sessionId)),
      actsFor: (k) => running && ours(k),
      deliver: (k, text) => (ours(k) ? api.deliver(hostKey(k), text) : Promise.resolve(no('its agent does not run in the conversation host'))),
      rename: (k, title, by) => api.rename(hostKey(k), title, by || {}),
      close, resume, open, draft, archive, setModel,
      confirm: (...a) => deps.checks.confirm(...a),
    });
  }

  const pass = async () => {
    if (!svc || !running) return;
    try { await svc.pass(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
    try { deps.checks.forget(); } catch (_) { /* next pass */ }
  };

  /* Starts the service while the host runs; resolves to whether it runs. */
  const step = async () => {
    if (disposed) return false;
    if (running && !svc) {
      svc = make();
      try { watcher = fs.watch(path.join(dir, 'relay'), () => { if (svc && running) svc.take().catch(() => {}); }); watcher.on('error', () => { watcher = null; }); } catch (_) { watcher = null; }
      say(`supervisors: the conversation host keeps them, in ${dir}`);
      pass();
    }
    return !!svc;
  };

  const panel = api.handle('supervisors.panel', async (args) => {
    const op = String((args && args.op) || '');
    if (!PANEL_OPS.includes(op)) { const e = new Error(`no panel action ${op.slice(0, 40)}`); e.code = 'unsupported'; throw e; }
    if (!svc || !running) { const e = new Error('the conversation host does not keep the supervisors now'); e.code = 'notKept'; throw e; }
    const r = await svc.panel[op](...(Array.isArray(args.args) ? args.args : []));
    pass();
    return r === undefined ? null : r;
  });

  return {
    dir,
    service: () => svc,
    /* For tests: what a supervisor's close and resume requests do here. */
    requests: { close, resume },
    step,
    pass,
    running: () => running,
    async start() {
      if (running || disposed) return;
      running = true;
      passTimer = setInterval(pass, deps.passMs > 0 ? deps.passMs : PASS_MS);
      if (typeof passTimer.unref === 'function') passTimer.unref();
      await step();
    },
    async stop() {
      if (!running) return;
      running = false;
      clearInterval(passTimer);
      if (watcher) { try { watcher.close(); } catch (_) { /* closed */ } watcher = null; }
      if (!svc) return;
      const s = svc;
      svc = null;
      await Promise.race([s.settled(), new Promise((r) => { const t = setTimeout(r, SETTLE_MS); if (typeof t.unref === 'function') t.unref(); })]).catch(() => {});
      s.dispose();
      say('supervisors: the conversation host handed them back to the windows');
    },
    dispose() {
      disposed = true;
      running = false;
      clearInterval(passTimer);
      if (watcher) { try { watcher.close(); } catch (_) { /* closed */ } }
      if (svc) svc.dispose();
      svc = null;
      ends.dispose();
      panel.dispose();
    },
  };
}

module.exports = { createHostSupervisors, PASS_MS, PANEL_OPS };
